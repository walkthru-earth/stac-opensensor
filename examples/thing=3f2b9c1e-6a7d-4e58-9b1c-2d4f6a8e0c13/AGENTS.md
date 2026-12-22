# Osu air sensor, guide for AI agents

This folder is one OpenSensor Thing, `3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13`. Its metadata is in
[collection.json](./collection.json).

## Access

- List and read the Parquet files with the glob
  `s3://walkthru-earth/opensensor-space/thing=3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13/year=*/month=*/day=*/*.parquet`,
  anonymous read.
- The store is Source Cooperative, described by `storage:schemes` in collection.json.
- One file over https is
  `https://data.source.coop/walkthru-earth/opensensor-space/thing=3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13/year=YYYY/month=MM/day=DD/<file>.parquet`.
- `<file>` is `data_HHMM`, the UTC start of its 15 minute window. More files of the window are `data_HHMM_02`,
  `data_HHMM_03` and so on.
- Without a listing, ask for each `.parquet` in turn and stop after two in a row are missing. This is a quick look.
  Numbers can be skipped, so it can miss a file. Only a listing finds every file.
- `updated` in collection.json counts only files with an Item, and a file can arrive weeks late. List the day folders
  again.
- Set `hive_types` so the zero padded keys read as integers, and `union_by_name = true`.
- GDAL opens one file at a time as
  `/vsis3/walkthru-earth/opensensor-space/thing=3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13/year=YYYY/month=MM/day=DD/<file>.parquet`
  with `AWS_S3_ENDPOINT=data.source.coop`, `AWS_VIRTUAL_HOSTING=FALSE`, `AWS_REGION=us-west-2` and
  `AWS_NO_SIGN_REQUEST=YES`.
- A file with a location has a STAC Item beside it, `<file>.json`, with row count, time range and column statistics.

## Schema

- `event_time_utc_us` is the sample time in UTC microseconds, `TIMESTAMP(MICROS, UTC)`.
- `geometry` is the centre of the H3 resolution 8 cell, never the device position.
- Measurement columns are `pm1_cf1_ug_m3`, `pm25_cf1_ug_m3`, `pm10_cf1_ug_m3`, `pm1_atmospheric_ug_m3`,
  `pm25_atmospheric_ug_m3`, `pm10_atmospheric_ug_m3`, `particles_gt03_per_01l`, `particles_gt05_per_01l`,
  `particles_gt10_per_01l`, `particles_gt25_per_01l`, `particles_gt50_per_01l`, `particles_gt100_per_01l`,
  `light_ch0_raw`, `light_ch1_raw`, `proximity_raw`, `ambient_temperature_c` and `relative_humidity_percent`.
- The main metric is `pm25_atmospheric_ug_m3`.
- Units are UCUM codes in `unit` of each column in collection.json. `opensensor:property` names the quantity.
- A null value means no valid reading. A missing reading is never written as zero.

## Quality

- A value counts only when it is not null and passes the `opensensor:valid_when` gate of its column.
- `opensensor:settle_s` is the warm-up after power on. It removes no row, so skip those seconds yourself when needed.
- `opensensor:plausible_range` flags suspect values. It does not mark them missing.
- `opensensor:aggregate` says how a column rolls up over time, such as mean or mode.
- One window can hold more than one file, after a reboot for example. Read them all.
- A repeated row has the same Thing, boot id and `sequence`. Drop repeats by those and never by time.

## Queries

```sql
CREATE SECRET (TYPE s3, ENDPOINT 'data.source.coop', URL_STYLE 'path', REGION 'us-west-2');
SELECT date_trunc('hour', event_time_utc_us) AS hour,
  avg(pm25_atmospheric_ug_m3) FILTER (WHERE pms_status = 4) AS mean_pm25_atmospheric_ug_m3
FROM read_parquet(
  's3://walkthru-earth/opensensor-space/thing=3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13/year=*/month=*/day=*/*.parquet',
  hive_partitioning = true,
  hive_types = {'year': 'INTEGER', 'month': 'INTEGER', 'day': 'INTEGER'},
  union_by_name = true)
GROUP BY hour ORDER BY hour;
```

## Related

- [README.md](./README.md) for people, with license and provenance.
- The [root catalog](../catalog.json) lists every Thing of this store.
- The [OpenSensor profile](https://github.com/walkthru-earth/stac-opensensor) defines every `opensensor:` field.
