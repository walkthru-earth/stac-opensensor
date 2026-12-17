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
| `particles_gt50_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 5 µm |
| `particles_gt100_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | Particles larger than 10 µm |
| `pms_firmware` | int32 | `{code}` | referenceInformation | Particle sensor firmware version |
| `pms_error` | int32 | `{code}` | qualityInformation | Particle sensor error code |
| `pms_frames` | int64 | `{count}` | qualityInformation | Particle sensor frames |
| `pms_checksum_errors` | int64 | `{count}` | qualityInformation | Particle sensor checksum errors |
| `pms_length_errors` | int64 | `{count}` | qualityInformation | Particle sensor length errors |
| `imu_fresh_mask` | int32 | `{bitmask}` | qualityInformation | Motion sensor fresh mask |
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
| `light_status` | int32 | `{code}` | qualityInformation | Light sensor status |
| `proximity_status` | int32 | `{code}` | qualityInformation | Proximity sensor status |
| `vbus_mv` | int32 | `mV` | auxiliaryInformation | USB bus voltage |
| `battery_mv` | int32 | `mV` | auxiliaryInformation | Battery voltage |
| `battery_percent` | int32 | `%` | auxiliaryInformation | Battery charge |
| `charging_status` | int32 | `{code}` | auxiliaryInformation | Charging status |
| `battery_current_ma` | int32 | `mA` | auxiliaryInformation | Battery current |
| `external_5v_enabled` | int32 | `{boolean}` | auxiliaryInformation | External 5 V output on |
| `usb_output_enabled` | int32 | `{boolean}` | auxiliaryInformation | USB output on |
| `rtc_date_yyyymmdd` | int32 | `{YYYYMMDD}` | referenceInformation | Real time clock date |
| `rtc_time_hhmmss` | int32 | `{hhmmss}` | referenceInformation | Real time clock time |
| `rtc_read_ok` | int32 | `{boolean}` | qualityInformation | Real time clock read |
| `touch_points` | int32 | `{count}` | auxiliaryInformation | Touch points |
| `touch_x_px` | int32 | `{pixel}` | auxiliaryInformation | Touch X |
| `touch_y_px` | int32 | `{pixel}` | auxiliaryInformation | Touch Y |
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
| `ambient_temperature_c` | float | `Cel` | physicalMeasurement | Air temperature |
| `relative_humidity_percent` | float | `%` | physicalMeasurement | Relative humidity |
| `clock_epoch` | int32 | `{count}` | referenceInformation | Clock epoch |
| `collection_completed_mono_us` | int64 | `us` | referenceInformation | Collection end since boot |
| `pms_received_mono_us` | int64 | `us` | referenceInformation | Particle sensor frame time since boot |
| `clock_anchor_mono_us` | int64 | `us` | referenceInformation | Clock anchor since boot |
| `clock_anchor_utc_us` | int64 | `us` | referenceInformation | Clock anchor UTC time |
| `h3_cell_id` | int64 | `{h3_index}` | referenceInformation | H3 cell |
| `h3_resolution` | int32 | `1` | referenceInformation | H3 resolution |
| `location_source` | uint8 | `{code}` | qualityInformation | Location source |
| `geometry` | geometry |  | coordinate | Cell centre point |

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

- Producer Osu air sensor owner. Host Walkthru.Earth, <https://walkthru.earth>.
- Measured by the board the
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/f64f5ed2e98470433ddf74bc982e276018c5f581/docs/shared/templates/m5stack-cores3/f4f81218dc80d1a8e6db043197a2f7180c4f075f9e8348df30eaceef44d68370.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/73a7147ea4ee10ba4678b7f45fbd2bbcec2ade00/firmware/esp-idf-cores3/bringup/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
