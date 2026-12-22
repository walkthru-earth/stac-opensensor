# Ridge air and CO2 sensor, guide for AI agents

This folder is one OpenSensor Thing, `b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54`. Its metadata is in
[collection.json](./collection.json).

## Access

- List and read the Parquet files with the glob
  `az://opensensor/thing=b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54/year=*/month=*/day=*/*.parquet`, anonymous read.
- The store is Azure Blob Storage, described by `storage:schemes` in collection.json.
- One file over https is
  `https://ridgeairdata.blob.core.windows.net/opensensor/thing=b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54/year=YYYY/month=MM/day=DD/<file>.parquet`.
- `<file>` is `data_HHMM`, the UTC start of its 15 minute window. More files of the window are `data_HHMM_02`,
  `data_HHMM_03` and so on.
- Without a listing, ask for each `.parquet` in turn and stop after two in a row are missing. This is a quick look.
  Numbers can be skipped, so it can miss a file. Only a listing finds every file.
- `updated` in collection.json counts only files with an Item, and a file can arrive weeks late. List the day folders
  again.
- Set `hive_types` so the zero padded keys read as integers, and `union_by_name = true`.
- GDAL opens one file at a time as
  `/vsiaz/opensensor/thing=b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54/year=YYYY/month=MM/day=DD/<file>.parquet` with
  `AZURE_STORAGE_ACCOUNT=ridgeairdata` and `AZURE_NO_SIGN_REQUEST=YES`.
- A file with a location has a STAC Item beside it, `<file>.json`, with row count, time range and column statistics.

## Schema

- `event_time_utc_us` is the sample time in UTC microseconds, `TIMESTAMP(MICROS, UTC)`.
- `geometry` is the centre of the H3 resolution 8 cell, never the device position.
- Measurement columns are `pm1_mass_ug_m3`, `pm25_mass_ug_m3`, `pm4_mass_ug_m3`, `pm10_mass_ug_m3`,
  `ambient_temperature_c`, `relative_humidity_percent` and `co2_ppm`.
- The main metric is `pm25_mass_ug_m3`.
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
CREATE SECRET (TYPE azure, ACCOUNT_NAME 'ridgeairdata');
SELECT date_trunc('hour', event_time_utc_us) AS hour,
  avg(pm25_mass_ug_m3) FILTER (WHERE sen6x_status = 4) AS mean_pm25_mass_ug_m3
FROM read_parquet(
  'az://opensensor/thing=b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54/year=*/month=*/day=*/*.parquet',
  hive_partitioning = true,
  hive_types = {'year': 'INTEGER', 'month': 'INTEGER', 'day': 'INTEGER'},
  union_by_name = true)
GROUP BY hour ORDER BY hour;
```

## Related

- [README.md](./README.md) for people, with license and provenance.
- The [root catalog](../catalog.json) lists every Thing of this store.
- The [OpenSensor profile](https://github.com/walkthru-earth/stac-opensensor) defines every `opensensor:` field.
