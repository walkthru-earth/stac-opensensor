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
| `schema_version` | int32 | `1` | referenceInformation | schema_version |
| `device_id` | int64 | `1` | referenceInformation | device_identifier |
| `boot_id_hi` | int64 | `1` | referenceInformation | boot_identifier_high |
| `boot_id_lo` | int64 | `1` | referenceInformation | boot_identifier_low |
| `sequence` | int64 | `{count}` | referenceInformation | sample_sequence_number |
| `monotonic_us` | int64 | `us` | referenceInformation | monotonic_time_since_boot |
| `scheduled_us` | int64 | `us` | referenceInformation | scheduled_sample_time_since_boot |
| `sample_jitter_us` | int64 | `us` | auxiliaryInformation | sample_jitter |
| `event_time_utc_us` | int64 | `us` | coordinate | [time](http://vocab.nerc.ac.uk/collection/P07/current/CFSN0115/) |
| `clock_status` | int32 | `{code}` | qualityInformation | clock_status |
| `pms_status` | int32 | `{code}` | qualityInformation | particle_sensor_status |
| `pms_age_ms` | int64 | `ms` | qualityInformation | particle_sensor_frame_age |
| `pm1_cf1_ug_m3` | int32 | `ug/m3` | physicalMeasurement | pm1_cf1_mass_concentration |
| `pm25_cf1_ug_m3` | int32 | `ug/m3` | physicalMeasurement | pm25_cf1_mass_concentration |
| `pm10_cf1_ug_m3` | int32 | `ug/m3` | physicalMeasurement | pm10_cf1_mass_concentration |
| `pm1_atmospheric_ug_m3` | int32 | `ug/m3` | physicalMeasurement | [mass_concentration_of_pm1_ambient_aerosol_particles_in_air](http://vocab.nerc.ac.uk/standard_name/mass_concentration_of_pm1_ambient_aerosol_particles_in_air/) |
| `pm25_atmospheric_ug_m3` | int32 | `ug/m3` | physicalMeasurement | PM2.5 |
| `pm10_atmospheric_ug_m3` | int32 | `ug/m3` | physicalMeasurement | PM10 |
| `particles_gt03_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | particle_count_gt_0p3um |
| `particles_gt05_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | particle_count_gt_0p5um |
| `particles_gt10_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | particle_count_gt_1um |
| `particles_gt25_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | particle_count_gt_2p5um |
| `particles_gt50_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | particle_count_gt_5um |
| `particles_gt100_per_01l` | int32 | `{particles}/dL` | physicalMeasurement | particle_count_gt_10um |
| `pms_firmware` | int32 | `{code}` | referenceInformation | particle_sensor_firmware_version |
| `pms_error` | int32 | `{code}` | qualityInformation | particle_sensor_error_code |
| `pms_frames` | int64 | `{count}` | qualityInformation | particle_sensor_frame_count |
| `pms_checksum_errors` | int64 | `{count}` | qualityInformation | particle_sensor_checksum_error_count |
| `pms_length_errors` | int64 | `{count}` | qualityInformation | particle_sensor_length_error_count |
| `imu_fresh_mask` | int32 | `{bitmask}` | qualityInformation | motion_sensor_fresh_mask |
| `accel_x_g` | float | `[g]` | auxiliaryInformation | acceleration_x |
| `accel_y_g` | float | `[g]` | auxiliaryInformation | acceleration_y |
| `accel_z_g` | float | `[g]` | auxiliaryInformation | acceleration_z |
| `gyro_x_dps` | float | `deg/s` | auxiliaryInformation | angular_rate_x |
| `gyro_y_dps` | float | `deg/s` | auxiliaryInformation | angular_rate_y |
| `gyro_z_dps` | float | `deg/s` | auxiliaryInformation | angular_rate_z |
| `mag_x_raw` | int32 | `{raw_count}` | auxiliaryInformation | magnetic_field_x_raw |
| `mag_y_raw` | int32 | `{raw_count}` | auxiliaryInformation | magnetic_field_y_raw |
| `mag_z_raw` | int32 | `{raw_count}` | auxiliaryInformation | magnetic_field_z_raw |
| `imu_temperature_c` | float | `Cel` | auxiliaryInformation | board_temperature |
| `light_ch0_raw` | int32 | `{raw_count}` | physicalMeasurement | ambient_light_visible_and_infrared_raw |
| `light_ch1_raw` | int32 | `{raw_count}` | physicalMeasurement | ambient_light_infrared_raw |
| `proximity_raw` | int32 | `{raw_count}` | physicalMeasurement | proximity_raw |
| `light_status` | int32 | `{code}` | qualityInformation | ambient_light_status |
| `proximity_status` | int32 | `{code}` | qualityInformation | proximity_status |
| `vbus_mv` | int32 | `mV` | auxiliaryInformation | usb_bus_voltage |
| `battery_mv` | int32 | `mV` | auxiliaryInformation | battery_voltage |
| `battery_percent` | int32 | `%` | auxiliaryInformation | battery_state_of_charge |
| `charging_status` | int32 | `{code}` | auxiliaryInformation | battery_charging_status |
| `battery_current_ma` | int32 | `mA` | auxiliaryInformation | battery_current |
| `external_5v_enabled` | int32 | `{boolean}` | auxiliaryInformation | external_5v_output_enabled |
| `usb_output_enabled` | int32 | `{boolean}` | auxiliaryInformation | usb_output_enabled |
| `rtc_date_yyyymmdd` | int32 | `{YYYYMMDD}` | referenceInformation | real_time_clock_date |
| `rtc_time_hhmmss` | int32 | `{hhmmss}` | referenceInformation | real_time_clock_time |
| `rtc_read_ok` | int32 | `{boolean}` | qualityInformation | real_time_clock_read_status |
| `touch_points` | int32 | `{count}` | auxiliaryInformation | touch_point_count |
| `touch_x_px` | int32 | `{pixel}` | auxiliaryInformation | touch_x_position |
| `touch_y_px` | int32 | `{pixel}` | auxiliaryInformation | touch_y_position |
| `heap_free_bytes` | int64 | `By` | auxiliaryInformation | free_heap_memory |
| `heap_min_free_bytes` | int64 | `By` | auxiliaryInformation | minimum_free_heap_memory |
| `psram_free_bytes` | int64 | `By` | auxiliaryInformation | free_psram_memory |
| `sd_total_bytes` | int64 | `By` | auxiliaryInformation | storage_capacity |
| `sd_used_bytes` | int64 | `By` | auxiliaryInformation | storage_used |
| `rows_dropped` | int64 | `{count}` | auxiliaryInformation | dropped_row_count |
| `sample_deadlines_missed` | int64 | `{count}` | auxiliaryInformation | missed_sample_deadline_count |
| `storage_errors` | int64 | `{count}` | auxiliaryInformation | storage_error_count |
| `files_finalized` | int64 | `{count}` | auxiliaryInformation | finalized_file_count |
| `last_write_us` | int64 | `us` | auxiliaryInformation | last_storage_write_time |
| `last_sync_us` | int64 | `us` | auxiliaryInformation | last_storage_sync_time |
| `queue_high_water` | int32 | `{count}` | auxiliaryInformation | queue_high_water_mark |
| `ambient_temperature_c` | float | `Cel` | physicalMeasurement | [air_temperature](http://vocab.nerc.ac.uk/collection/P07/current/CFSN0023/) |
| `relative_humidity_percent` | float | `%` | physicalMeasurement | [relative_humidity](http://vocab.nerc.ac.uk/collection/P07/current/CFSN0413/) |
| `clock_epoch` | int32 | `{count}` | referenceInformation | clock_epoch |
| `collection_completed_mono_us` | int64 | `us` | referenceInformation | collection_completed_time_since_boot |
| `pms_received_mono_us` | int64 | `us` | referenceInformation | particle_sensor_frame_received_time_since_boot |
| `clock_anchor_mono_us` | int64 | `us` | referenceInformation | clock_anchor_time_since_boot |
| `clock_anchor_utc_us` | int64 | `us` | referenceInformation | clock_anchor_utc_time |
| `h3_cell_id` | int64 | `{h3_index}` | referenceInformation | h3_cell_index |
| `h3_resolution` | int32 | `1` | referenceInformation | h3_resolution |
| `location_source` | uint8 | `{code}` | qualityInformation | location_source |
| `geometry` | geometry |  | coordinate | h3_cell_center_point |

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
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/bb618f32a8a9bfe6a633a22ad5e99d319d55d46b/docs/shared/templates/m5stack-cores3/3b4d8500a19f42c6743b0f7d725276c96ca14a0c249f613048603afbc3cfaff9.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/093f2b8e45cd2b9e24e1324ad9fa2e6e20ad1d47/firmware/esp-idf-cores3/bringup/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
