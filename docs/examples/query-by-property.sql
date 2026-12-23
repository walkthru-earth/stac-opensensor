-- One quantity across every board and every sensor, whatever the column is called.
-- PM2.5 is pm25_ug_m3 from the main sensor of each board. A second sensor has a prefix, such as sen6x_pm25_ug_m3.
-- All carry one opensensor:property. To read only the main sensors, pm25_ug_m3 alone is enough.
-- A board can measure one quantity with several sensors. The Waveshare SIM7670G has three for PM2.5. Each keeps its own
-- rows in the result, and procedure names the sensor. Never average them together.
-- The golden files hold synthetic values, not measurements. Do not compare the sensors by the means they give here.
-- 1. The opensensor footer of each file names its board template by SHA-256.
-- 2. The template says which column has the property, and the opensensor:valid_when gate of that column.
-- 3. Each row then gives the value of its own file's column, or null when the gate fails.
-- Run it with DuckDB 1.3.0 or newer from the root of this repository, duckdb -f docs/examples/query-by-property.sql
-- For a real store set data to 's3://<bucket>/<prefix>/thing=*/year=*/month=*/day=*/*.parquet', with the secret its
-- AGENTS.md gives. A row with no column_name means its template is not in the folder, or has no such column.
-- A board can run a newer or older template than this repository holds. Then set templates to the template.href of the
-- file's footer, or to a list, ['templates/*/*.json', 'https://...']. The digest check stays the same.
-- A file with no opensensor footer is not an OpenSensor data file, so it is left out.
SET TimeZone = 'UTC';
SET VARIABLE data = 'fixtures/golden/*/*.parquet';
SET VARIABLE templates = 'templates/*/*.json';
SET VARIABLE property = 'http://vocab.nerc.ac.uk/collection/P07/current/YUDG9DXK/';

WITH template_columns AS (
  -- The digest is over the exact template bytes, so a template that was reformatted never matches.
  SELECT sha256(content) AS template,
    unnest(json_extract(content, '$.item_assets.data."table:columns"[*]')) AS col
  -- The same template can sit in two places. It counts once.
  FROM (SELECT DISTINCT content FROM read_text(getvariable('templates')))
),
files AS (
  SELECT file_name AS filename, decode(value)::JSON AS footer
  FROM parquet_kv_metadata(getvariable('data'))
  WHERE decode(key) = 'opensensor'
),
mapped AS (
  SELECT filename,
    footer->>'$.thing.id' AS thing,
    footer->>'$.thing.board' AS board,
    col->>'$.name' AS name,
    col->>'$.unit' AS unit,
    col->>'$."opensensor:procedure"' AS procedure,
    col->'$."opensensor:valid_when"' AS gate
  FROM files
  -- A file whose template is not in the folder, or has no such column, stays in the result with no column_name.
  -- Keep the brackets around ->> in this join. DuckDB before 2.0 fails without them.
  LEFT JOIN template_columns ON template = (footer->>'$.template.sha256')
    AND (col->>'$."opensensor:property"') = getvariable('property')
),
rows AS (
  SELECT filename, event_time_utc_us, to_json(data) AS cells
  FROM (SELECT COLUMNS(lambda c: c <> 'geometry') FROM read_parquet(getvariable('data'), union_by_name = true, filename = true)) AS data
  JOIN files USING (filename)
  -- A row can be in two files, such as a copy under another name. The Thing, the boot id and the sequence number
  -- identify a row, so one stays. Never drop repeats by time, since a clock correction can give two rows the same time.
  QUALIFY sequence IS NULL OR row_number() OVER (
    PARTITION BY footer->>'$.thing.id', footer->>'$.firmware.boot_id', sequence ORDER BY filename DESC) = 1
),
samples AS (
  SELECT thing, board, name, procedure, unit, event_time_utc_us,
    -- A gate is an equal value or a finite one. A missing or null gate column fails it.
    CASE WHEN gate IS NULL
        OR json_extract_string(cells, gate->>'$.column') = (gate->>'$.equals')
        OR ((gate->>'$.finite')::BOOLEAN AND isfinite(TRY_CAST(json_extract_string(cells, gate->>'$.column') AS DOUBLE)))
      THEN TRY_CAST(json_extract_string(cells, name) AS DOUBLE) END AS sample
  FROM rows JOIN mapped USING (filename)
)
SELECT thing, board, procedure, name AS column_name, unit, date_trunc('hour', event_time_utc_us) AS hour,
  count(*) AS row_count,
  count(sample) FILTER (WHERE isfinite(sample)) AS valid_rows,
  round(avg(sample) FILTER (WHERE isfinite(sample)), 2) AS mean
FROM samples
GROUP BY ALL
ORDER BY thing, column_name, hour;
