# Cairo bike sensor

A moving Thing, Waveshare ESP32-S3-SIM7670G-4G V2.0 with Plantower PMS5003T and Analog Devices MAX17048. Each Item is
one Parquet file of 10 second samples.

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
| `sensor_serial_code` | int64 | `1` | referenceInformation | particle_sensor_serial_code |
| `pm25_batch_candidate_ug_m3` | float | `ug/m3` | modelResult | pm25_batch_candidate_mass_concentration |
| `pm25_batch_candidate_status` | int32 | `{code}` | qualityInformation | pm25_batch_candidate_status |
| `ambient_temperature_c` | float | `Cel` | physicalMeasurement | [air_temperature](http://vocab.nerc.ac.uk/collection/P07/current/CFSN0023/) |
| `relative_humidity_percent` | float | `%` | physicalMeasurement | [relative_humidity](http://vocab.nerc.ac.uk/collection/P07/current/CFSN0413/) |
| `pms_firmware` | int32 | `{code}` | referenceInformation | particle_sensor_firmware_version |
| `pms_error` | int32 | `{code}` | qualityInformation | particle_sensor_error_code |
| `pms_frames` | int64 | `{count}` | qualityInformation | particle_sensor_frame_count |
| `pms_checksum_errors` | int64 | `{count}` | qualityInformation | particle_sensor_checksum_error_count |
| `pms_length_errors` | int64 | `{count}` | qualityInformation | particle_sensor_length_error_count |
| `gauge_status` | int32 | `{code}` | qualityInformation | battery_gauge_status |
| `battery_mv` | int32 | `mV` | auxiliaryInformation | battery_voltage |
| `battery_percent` | int32 | `%` | auxiliaryInformation | battery_state_of_charge |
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
| `clock_epoch` | int32 | `{count}` | referenceInformation | clock_epoch |
| `collection_completed_mono_us` | int64 | `us` | referenceInformation | collection_completed_time_since_boot |
| `pms_received_mono_us` | int64 | `us` | referenceInformation | particle_sensor_frame_received_time_since_boot |
| `clock_anchor_mono_us` | int64 | `us` | referenceInformation | clock_anchor_time_since_boot |
| `clock_anchor_utc_us` | int64 | `us` | referenceInformation | clock_anchor_utc_time |
| `h3_cell_id` | int64 | `{h3_index}` | referenceInformation | h3_cell_index |
| `h3_resolution` | int32 | `1` | referenceInformation | h3_resolution |
| `location_source` | uint8 | `{code}` | qualityInformation | location_source |
| `geometry` | geometry |  | coordinate | h3_cell_center_point |
| `battery_soc_raw_percent` | float | `%` | auxiliaryInformation | battery_state_of_charge_raw |
| `battery_charge_rate_percent_per_h` | float | `%/h` | auxiliaryInformation | battery_charge_rate |
| `gauge_status_flags` | int32 | `{bitmask}` | qualityInformation | battery_gauge_alert_flags |
| `gauge_hibernating` | int32 | `{boolean}` | auxiliaryInformation | battery_gauge_hibernating |
| `battery_health_state` | int32 | `{code}` | auxiliaryInformation | battery_health_state |
| `battery_minutes_to_empty` | int32 | `min` | auxiliaryInformation | battery_time_to_empty |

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
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/bb618f32a8a9bfe6a633a22ad5e99d319d55d46b/docs/shared/templates/waveshare-esp32-s3-sim7670g/a8605aafb6f76b794e9e7fb32927be6d203afeeb14527206c0e49c1eb0436809.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/91c776a17ecadc91f0bd51523c30f691cb9ff5ba/firmware/esp-idf-waveshare-sim7670g/logger/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
