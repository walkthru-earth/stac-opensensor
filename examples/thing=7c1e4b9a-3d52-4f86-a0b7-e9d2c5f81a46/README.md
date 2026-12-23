# Cairo bike sensor

A moving Thing, Waveshare ESP32-S3-SIM7670G-4G V2.0 with Plantower PMS5003T, Sensirion SEN63C, Sensirion SPS30 and
Analog Devices MAX17048. Each Item is one Parquet file of 10 second samples.

## Data

- Thing id `7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46`, a moving Thing with one row every 10 s.
- Data from 2026-10-24T08:17:20Z on, last updated 2026-10-24T08:29:50.375Z.
- Parquet files with a native GEOMETRY point column, in Amazon S3, at
  `s3://cairo-bike-sensor/opensensor/thing=7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46/year=*/month=*/day=*/*.parquet`.
- Over https at
  <https://cairo-bike-sensor.s3.eu-central-1.amazonaws.com/opensensor/thing=7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46/>. Each
  file has a STAC Item beside it with the same name and `.json`.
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
| `ambient_temperature_c` | float | `Cel` | physicalMeasurement | Air temperature |
| `relative_humidity_percent` | float | `%` | physicalMeasurement | Relative humidity |
| `pm1_cf1_ug_m3` | float | `ug/m3` | physicalMeasurement | PM1 mass concentration, CF=1 |
| `pm25_cf1_ug_m3` | float | `ug/m3` | physicalMeasurement | PM2.5 mass concentration, CF=1 |
| `pm10_cf1_ug_m3` | float | `ug/m3` | physicalMeasurement | PM10 mass concentration, CF=1 |
| `particles_gt03_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 0.3 µm |
| `particles_gt05_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 0.5 µm |
| `particles_gt10_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 1 µm |
| `particles_gt25_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 2.5 µm |
| `battery_mv` | int32 | `mV` | auxiliaryInformation | Battery voltage |
| `battery_percent` | float | `%` | auxiliaryInformation | Battery charge |
| `battery_charge_rate_percent_per_h` | float | `%/h` | auxiliaryInformation | Battery charge rate |
| `battery_health_state` | uint8 | `{code}` | auxiliaryInformation | Battery health |
| `sen6x_status` | uint8 | `{code}` | qualityInformation | Environmental sensor status |
| `sen6x_pm1_ug_m3` | float | `ug/m3` | physicalMeasurement | SEN63C PM1 mass concentration |
| `sen6x_pm25_ug_m3` | float | `ug/m3` | physicalMeasurement | SEN63C PM2.5 mass concentration |
| `sen6x_pm10_ug_m3` | float | `ug/m3` | physicalMeasurement | SEN63C PM10 mass concentration |
| `sen6x_flags` | int32 | `{bitmask}` | qualityInformation | Environmental sensor status flags |
| `sen6x_pm4_ug_m3` | float | `ug/m3` | physicalMeasurement | SEN63C PM4 mass concentration |
| `sen6x_temperature_c` | float | `Cel` | physicalMeasurement | SEN63C air temperature |
| `sen6x_humidity_percent` | float | `%` | physicalMeasurement | SEN63C relative humidity |
| `co2_ppm` | int32 | `[ppm]` | physicalMeasurement | Carbon dioxide |
| `sen6x_nc05_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM0.5 number concentration |
| `sen6x_nc1_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM1 number concentration |
| `sen6x_nc25_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM2.5 number concentration |
| `sen6x_nc4_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM4 number concentration |
| `sen6x_nc10_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM10 number concentration |
| `sps30_status` | uint8 | `{code}` | qualityInformation | SPS30 particle sensor status |
| `sps30_flags` | int32 | `{bitmask}` | qualityInformation | SPS30 status flags |
| `sps30_pm1_ug_m3` | float | `ug/m3` | physicalMeasurement | SPS30 PM1 mass concentration |
| `sps30_pm25_ug_m3` | float | `ug/m3` | physicalMeasurement | SPS30 PM2.5 mass concentration |
| `sps30_pm4_ug_m3` | float | `ug/m3` | physicalMeasurement | SPS30 PM4 mass concentration |
| `sps30_pm10_ug_m3` | float | `ug/m3` | physicalMeasurement | SPS30 PM10 mass concentration |
| `sps30_nc05_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SPS30 PM0.5 number concentration |
| `sps30_nc1_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SPS30 PM1 number concentration |
| `sps30_nc25_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SPS30 PM2.5 number concentration |
| `sps30_nc4_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SPS30 PM4 number concentration |
| `sps30_nc10_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SPS30 PM10 number concentration |
| `sps30_typical_particle_size_um` | float | `um` | physicalMeasurement | SPS30 typical particle size |

## Reading

```sql
CREATE SECRET (TYPE s3, REGION 'eu-central-1');
SELECT * FROM read_parquet(
  's3://cairo-bike-sensor/opensensor/thing=7c1e4b9a-3d52-4f86-a0b7-e9d2c5f81a46/year=*/month=*/day=*/*.parquet',
  hive_partitioning = true,
  hive_types = {'year': 'INTEGER', 'month': 'INTEGER', 'day': 'INTEGER'},
  union_by_name = true)
ORDER BY event_time_utc_us;
```

Read the year, month and day keys as integers and union the files by column name,
because files from older firmware can have other columns.

## License

License CC-BY-4.0, <https://creativecommons.org/licenses/by/4.0/>.
Credit Cairo bike sensor owner when you use the data.

## Provenance

- Producer Cairo bike sensor owner. Host Cairo bike sensor owner, <https://example.com/cairo-bike-sensor>.
- Measured by the board the
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/2c290185a4db613935b36ff46ba6869b48ce45d7/docs/shared/templates/waveshare-esp32-s3-sim7670g/af5cb12e6541840adcf96908b8c48766f564d10306617aa93329a6cb86492b1c.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/b7ca67c2cd2f7f5dbec6a555b2b57a4c736af4df/firmware/esp-idf-waveshare-sim7670g/logger/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
