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
| `schema_version` | int32 | `1` | referenceInformation | Row schema version |
| `device_id` | int64 | `1` | referenceInformation | Device identifier |
| `boot_id_hi` | int64 | `1` | referenceInformation | Boot identifier, high half |
| `boot_id_lo` | int64 | `1` | referenceInformation | Boot identifier, low half |
| `sequence` | int64 | `{count}` | referenceInformation | Sample sequence number |
| `monotonic_us` | int64 | `us` | referenceInformation | Time since boot |
| `scheduled_us` | int64 | `us` | referenceInformation | Scheduled sample time since boot |
| `sample_jitter_us` | int64 | `us` | auxiliaryInformation | Sample jitter |
| `event_time_utc_us` | int64 | `us` | coordinate | Time |
| `clock_status` | int32 | `{code}` | qualityInformation | Clock status |
| `pms_status` | int32 | `{code}` | qualityInformation | Particle sensor status |
| `pms_age_ms` | int64 | `ms` | qualityInformation | Particle sensor frame age |
| `pm1_cf1_ug_m3` | int32 | `ug/m3` | physicalMeasurement | PM1 mass concentration, CF=1 |
| `pm25_cf1_ug_m3` | int32 | `ug/m3` | physicalMeasurement | PM2.5 mass concentration, CF=1 |
| `pm10_cf1_ug_m3` | int32 | `ug/m3` | physicalMeasurement | PM10 mass concentration, CF=1 |
| `pm1_atmospheric_ug_m3` | int32 | `ug/m3` | physicalMeasurement | PM1 mass concentration |
| `pm25_atmospheric_ug_m3` | int32 | `ug/m3` | physicalMeasurement | PM2.5 |
| `pm10_atmospheric_ug_m3` | int32 | `ug/m3` | physicalMeasurement | PM10 |
| `particles_gt03_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 0.3 µm |
| `particles_gt05_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 0.5 µm |
| `particles_gt10_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 1 µm |
| `particles_gt25_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 2.5 µm |
| `sensor_serial_code` | int64 | `1` | referenceInformation | Particle sensor serial code |
| `pm25_batch_candidate_ug_m3` | float | `ug/m3` | modelResult | PM2.5 batch candidate |
| `pm25_batch_candidate_status` | int32 | `{code}` | qualityInformation | PM2.5 batch candidate status |
| `ambient_temperature_c` | float | `Cel` | physicalMeasurement | Air temperature |
| `relative_humidity_percent` | float | `%` | physicalMeasurement | Relative humidity |
| `pms_firmware` | int32 | `{code}` | referenceInformation | Particle sensor firmware version |
| `pms_error` | int32 | `{code}` | qualityInformation | Particle sensor error code |
| `pms_frames` | int64 | `{count}` | qualityInformation | Particle sensor frames |
| `pms_checksum_errors` | int64 | `{count}` | qualityInformation | Particle sensor checksum errors |
| `pms_length_errors` | int64 | `{count}` | qualityInformation | Particle sensor length errors |
| `gauge_status` | int32 | `{code}` | qualityInformation | Battery gauge status |
| `battery_mv` | int32 | `mV` | auxiliaryInformation | Battery voltage |
| `battery_percent` | int32 | `%` | auxiliaryInformation | Battery charge |
| `heap_free_bytes` | int64 | `By` | auxiliaryInformation | Free heap memory |
| `heap_min_free_bytes` | int64 | `By` | auxiliaryInformation | Lowest free heap memory |
| `psram_free_bytes` | int64 | `By` | auxiliaryInformation | Free PSRAM |
| `sd_total_bytes` | int64 | `By` | auxiliaryInformation | Storage capacity |
| `sd_used_bytes` | int64 | `By` | auxiliaryInformation | Storage used |
| `rows_dropped` | int64 | `{count}` | auxiliaryInformation | Dropped rows |
| `sample_deadlines_missed` | int64 | `{count}` | auxiliaryInformation | Missed sample deadlines |
| `storage_errors` | int64 | `{count}` | auxiliaryInformation | Storage errors |
| `files_finalized` | int64 | `{count}` | auxiliaryInformation | Finalized files |
| `last_write_us` | int64 | `us` | auxiliaryInformation | Last storage write |
| `last_sync_us` | int64 | `us` | auxiliaryInformation | Last storage sync |
| `queue_high_water` | int32 | `{count}` | auxiliaryInformation | Queue high water mark |
| `clock_epoch` | int32 | `{count}` | referenceInformation | Clock epoch |
| `collection_completed_mono_us` | int64 | `us` | referenceInformation | Collection end since boot |
| `pms_received_mono_us` | int64 | `us` | referenceInformation | Particle sensor frame time since boot |
| `clock_anchor_mono_us` | int64 | `us` | referenceInformation | Clock anchor since boot |
| `clock_anchor_utc_us` | int64 | `us` | referenceInformation | Clock anchor UTC time |
| `h3_cell_id` | int64 | `{h3_index}` | referenceInformation | H3 cell |
| `h3_resolution` | int32 | `1` | referenceInformation | H3 resolution |
| `location_source` | uint8 | `{code}` | qualityInformation | Location source |
| `geometry` | geometry |  | coordinate | Cell centre point |
| `battery_soc_raw_percent` | float | `%` | auxiliaryInformation | Battery charge, raw |
| `battery_charge_rate_percent_per_h` | float | `%/h` | auxiliaryInformation | Battery charge rate |
| `gauge_status_flags` | int32 | `{bitmask}` | qualityInformation | Battery gauge alert flags |
| `gauge_hibernating` | int32 | `{boolean}` | auxiliaryInformation | Battery gauge hibernating |
| `battery_health_state` | int32 | `{code}` | auxiliaryInformation | Battery health |
| `battery_minutes_to_empty` | int32 | `min` | auxiliaryInformation | Battery time to empty |
| `sen6x_status` | int32 | `{code}` | qualityInformation | Environmental sensor status |
| `sen6x_device_status` | int64 | `{bitmask}` | qualityInformation | Environmental sensor status flags |
| `pm1_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | SEN63C PM1 mass concentration |
| `pm25_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | SEN63C PM2.5 mass concentration |
| `pm4_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | SEN63C PM4 mass concentration |
| `pm10_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | SEN63C PM10 mass concentration |
| `sen6x_temperature_c` | float | `Cel` | physicalMeasurement | SEN63C air temperature |
| `sen6x_humidity_percent` | float | `%` | physicalMeasurement | SEN63C relative humidity |
| `co2_ppm` | int32 | `[ppm]` | physicalMeasurement | Carbon dioxide |
| `sen6x_nc05_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM0.5 number concentration |
| `sen6x_nc1_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM1 number concentration |
| `sen6x_nc25_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM2.5 number concentration |
| `sen6x_nc4_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM4 number concentration |
| `sen6x_nc10_per_cm3` | float | `{particles}/cm3` | physicalMeasurement | SEN63C PM10 number concentration |
| `sps30_status` | int32 | `{code}` | qualityInformation | SPS30 particle sensor status |
| `sps30_device_status` | int64 | `{bitmask}` | qualityInformation | SPS30 status flags |
| `sps30_pm1_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | SPS30 PM1 mass concentration |
| `sps30_pm25_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | SPS30 PM2.5 mass concentration |
| `sps30_pm4_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | SPS30 PM4 mass concentration |
| `sps30_pm10_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | SPS30 PM10 mass concentration |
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
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/b50f93e510163cd7d151db253d67b0e0cde55852/docs/shared/templates/waveshare-esp32-s3-sim7670g/b872d333e2f680b18069dcb0c308d5595f62bf7146a4c7739317551f6ed0e5d8.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/295f1224996a82be63252065590680302719eb66/firmware/esp-idf-waveshare-sim7670g/logger/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
