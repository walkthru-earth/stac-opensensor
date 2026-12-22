# Cairo bike sensor, guide for AI agents

This folder is one OpenSensor Thing, `7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46`. Its metadata is in
[collection.json](./collection.json).

## Access

- List and read the Parquet files with the glob
  `s3://cairo-bike-sensor/opensensor/thing=7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46/year=*/month=*/day=*/*.parquet`,
  anonymous read.
- The store is Amazon S3, described by `storage:schemes` in collection.json.
- One file over https is
  `https://cairo-bike-sensor.s3.eu-central-1.amazonaws.com/opensensor/thing=7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46/year=YYYY/month=MM/day=DD/<file>.parquet`.
- `<file>` is `data_HHMM`, the UTC start of its 15 minute window. More files of the window are `data_HHMM_02`,
  `data_HHMM_03` and so on.
- Without a listing, ask for each `.parquet` in turn and stop after two in a row are missing. This is a quick look.
  Numbers can be skipped, so it can miss a file. Only a listing finds every file.
- `updated` in collection.json counts only files with an Item, and a file can arrive weeks late. List the day folders
  again.
- Set `hive_types` so the zero padded keys read as integers, and `union_by_name = true`.
- GDAL opens one file at a time as
  `/vsis3/cairo-bike-sensor/opensensor/thing=7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46/year=YYYY/month=MM/day=DD/<file>.parquet`
  with `AWS_REGION=eu-central-1` and `AWS_NO_SIGN_REQUEST=YES`.
- A file with a location has a STAC Item beside it, `<file>.json`, with row count, time range and column statistics.

## Schema

- `event_time_utc_us` is the sample time in UTC microseconds, `TIMESTAMP(MICROS, UTC)`.
- `geometry` is the centre of the H3 resolution 8 cell, never the device position.
- Measurement columns are `pm1_cf1_ug_m3`, `pm25_cf1_ug_m3`, `pm10_cf1_ug_m3`, `pm1_atmospheric_ug_m3`,
  `pm25_atmospheric_ug_m3`, `pm10_atmospheric_ug_m3`, `particles_gt03_per_01l`, `particles_gt05_per_01l`,
  `particles_gt10_per_01l`, `particles_gt25_per_01l`, `ambient_temperature_c`, `relative_humidity_percent`,
  `pm1_mass_ug_m3`, `pm25_mass_ug_m3`, `pm4_mass_ug_m3`, `pm10_mass_ug_m3`, `sen6x_temperature_c`,
  `sen6x_humidity_percent`, `co2_ppm`, `sen6x_nc05_per_cm3`, `sen6x_nc1_per_cm3`, `sen6x_nc25_per_cm3`,
  `sen6x_nc4_per_cm3`, `sen6x_nc10_per_cm3`, `sps30_pm1_mass_ug_m3`, `sps30_pm25_mass_ug_m3`, `sps30_pm4_mass_ug_m3`,
  `sps30_pm10_mass_ug_m3`, `sps30_nc05_per_cm3`, `sps30_nc1_per_cm3`, `sps30_nc25_per_cm3`, `sps30_nc4_per_cm3`,
  `sps30_nc10_per_cm3` and `sps30_typical_particle_size_um`.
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
CREATE SECRET (TYPE s3, REGION 'eu-central-1');
SELECT date_trunc('hour', event_time_utc_us) AS hour,
  avg(pm25_atmospheric_ug_m3) FILTER (WHERE pms_status = 4) AS mean_pm25_atmospheric_ug_m3
FROM read_parquet(
  's3://cairo-bike-sensor/opensensor/thing=7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46/year=*/month=*/day=*/*.parquet',
  hive_partitioning = true,
  hive_types = {'year': 'INTEGER', 'month': 'INTEGER', 'day': 'INTEGER'},
  union_by_name = true)
GROUP BY hour ORDER BY hour;
```

## Related

- [README.md](./README.md) for people, with license and provenance.
- The [root catalog](../catalog.json) lists every Thing of this store.
- The [OpenSensor profile](https://github.com/walkthru-earth/stac-opensensor) defines every `opensensor:` field.
