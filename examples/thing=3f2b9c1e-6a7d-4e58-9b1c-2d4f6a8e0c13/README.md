# Osu air sensor

A fixed Thing, M5Stack CoreS3 with Plantower PMSA003, Bosch Sensortec BMI270 and BMM150, and Lite-On LTR-553ALS-WA. Each
Item is one Parquet file of 10 second samples.

## Data

- Thing id `3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13`, a fixed Thing with one row every 10 s.
- Data from 2026-10-24T13:00:00.412305Z on, last updated 2026-10-24T13:14:50.412328Z.
- Parquet files with a native GEOMETRY point column, in Source Cooperative, at
  `s3://walkthru-earth/opensensor-space/thing=3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13/year=*/month=*/day=*/*.parquet`.
- Over https at <https://data.source.coop/walkthru-earth/opensensor-space/thing=3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13/>.
  Each file has a STAC Item beside it with the same name and `.json`.
- Folders are `year=YYYY/month=MM/day=DD/`, the UTC date of the file window, zero padded.
- The time column is `event_time_utc_us` and the geometry column is `geometry`.

## Columns

| Column | Type | Unit | Role | Quantity |
| --- | --- | --- | --- | --- |
| `event_time_utc_us` | int64 | `us` | coordinate | Time |
| `boot_id` | int64 | `1` | referenceInformation | Boot identifier |
| `sequence` | int32 | `{count}` | referenceInformation | Sample sequence number |
| `time_source` | uint8 | `{code}` | qualityInformation | Time source |
| `h3_cell_id` | int64 | `{h3_index}` | referenceInformation | H3 cell |
| `location_source` | uint8 | `{code}` | qualityInformation | Location source |
| `geometry` | geometry |  | coordinate | Cell centre point |
| `sensor_status` | uint8 | `{code}` | qualityInformation | Particle sensor status |
| `pm1_ug_m3` | float | `ug/m3` | physicalMeasurement | PM1 mass concentration |
| `pm25_ug_m3` | float | `ug/m3` | physicalMeasurement | PM2.5 |
| `pm10_ug_m3` | float | `ug/m3` | physicalMeasurement | PM10 |
| `pm1_cf1_ug_m3` | float | `ug/m3` | physicalMeasurement | PM1 mass concentration, CF=1 |
| `pm25_cf1_ug_m3` | float | `ug/m3` | physicalMeasurement | PM2.5 mass concentration, CF=1 |
| `pm10_cf1_ug_m3` | float | `ug/m3` | physicalMeasurement | PM10 mass concentration, CF=1 |
| `particles_gt03_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 0.3 µm |
| `particles_gt05_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 0.5 µm |
| `particles_gt10_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 1 µm |
| `particles_gt25_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 2.5 µm |
| `particles_gt50_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 5 µm |
| `particles_gt100_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 10 µm |
| `accel_x_g` | float | `[g]` | auxiliaryInformation | Acceleration X |
| `accel_y_g` | float | `[g]` | auxiliaryInformation | Acceleration Y |
| `accel_z_g` | float | `[g]` | auxiliaryInformation | Acceleration Z |
| `gyro_x_dps` | float | `deg/s` | auxiliaryInformation | Rotation rate X |
| `gyro_y_dps` | float | `deg/s` | auxiliaryInformation | Rotation rate Y |
| `gyro_z_dps` | float | `deg/s` | auxiliaryInformation | Rotation rate Z |
| `mag_x_raw` | int32 | `{raw_count}` | auxiliaryInformation | Magnetic field X, raw |
| `mag_y_raw` | int32 | `{raw_count}` | auxiliaryInformation | Magnetic field Y, raw |
| `mag_z_raw` | int32 | `{raw_count}` | auxiliaryInformation | Magnetic field Z, raw |
| `imu_temperature_c` | float | `Cel` | auxiliaryInformation | Board temperature |
| `light_ch0_raw` | int32 | `{raw_count}` | physicalMeasurement | Light, visible and infrared, raw |
| `light_ch1_raw` | int32 | `{raw_count}` | physicalMeasurement | Light, infrared, raw |
| `proximity_raw` | int32 | `{raw_count}` | physicalMeasurement | Proximity, raw |
| `light_status` | uint8 | `{code}` | qualityInformation | Light sensor status |
| `vbus_mv` | int32 | `mV` | auxiliaryInformation | USB bus voltage |
| `battery_mv` | int32 | `mV` | auxiliaryInformation | Battery voltage |
| `battery_percent` | float | `%` | auxiliaryInformation | Battery charge |
| `charging_status` | uint8 | `{code}` | auxiliaryInformation | Charging status |

## Reading

```sql
CREATE SECRET (TYPE s3, ENDPOINT 'data.source.coop', URL_STYLE 'path', REGION 'us-west-2');
SELECT * FROM read_parquet(
  's3://walkthru-earth/opensensor-space/thing=3f2b9c1e-6a7d-4e58-9b1c-2d4f6a8e0c13/year=*/month=*/day=*/*.parquet',
  hive_partitioning = true,
  hive_types = {'year': 'INTEGER', 'month': 'INTEGER', 'day': 'INTEGER'},
  union_by_name = true)
ORDER BY event_time_utc_us;
```

Read the year, month and day keys as integers and union the files by column name,
because files from older firmware can have other columns.

## License

License CC-BY-4.0, <https://creativecommons.org/licenses/by/4.0/>.
Credit Osu air sensor owner when you use the data.

## Provenance

- Producer Osu air sensor owner. Host Source Cooperative, <https://source.coop/walkthru-earth/opensensor-space>.
- Measured by the board the
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/d0b1ae8b018d7f68b57044978b5bea94c6fcad3b/docs/shared/templates/m5stack-cores3/66a8ddb5c75809db24018273705fbe1a53899818fcebce878d7846e235c80fa6.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/b7ca67c2cd2f7f5dbec6a555b2b57a4c736af4df/firmware/esp-idf-cores3/bringup/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
