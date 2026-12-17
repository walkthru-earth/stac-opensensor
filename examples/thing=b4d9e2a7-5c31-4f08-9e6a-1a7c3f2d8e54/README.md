# Ridge air and CO2 sensor

A fixed Thing, ELECROW CrowPanel ESP32-S3 4.2 inch e-paper with Sensirion SEN63C. Each Item is one Parquet file of 10
second samples.

## Data

- Thing id `b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54`, a fixed Thing with one row every 10 s.
- Data from 2026-11-14T09:00:03.218406Z on, last updated 2026-11-14T09:14:53.218407Z.
- Parquet files with a native GEOMETRY point column, in Azure Blob Storage, at
  `az://opensensor/thing=b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54/year=*/month=*/day=*/*.parquet`.
- Over https at <https://ridgeairdata.blob.core.windows.net/opensensor/thing=b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54/>.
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
| `sen6x_status` | int32 | `{code}` | qualityInformation | environmental_sensor_status |
| `sen6x_device_status` | int64 | `{bitmask}` | qualityInformation | environmental_sensor_device_status_flags |
| `pm1_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | [mass_concentration_of_pm1_ambient_aerosol_particles_in_air](http://vocab.nerc.ac.uk/standard_name/mass_concentration_of_pm1_ambient_aerosol_particles_in_air/) |
| `pm25_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | PM2.5 fine particles |
| `pm4_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | PM4 |
| `pm10_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | PM10 |
| `ambient_temperature_c` | float | `Cel` | physicalMeasurement | [air_temperature](http://vocab.nerc.ac.uk/collection/P07/current/CFSN0023/) |
| `relative_humidity_percent` | float | `%` | physicalMeasurement | [relative_humidity](http://vocab.nerc.ac.uk/collection/P07/current/CFSN0413/) |
| `co2_ppm` | int32 | `[ppm]` | physicalMeasurement | CO₂ |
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
| `clock_anchor_mono_us` | int64 | `us` | referenceInformation | clock_anchor_time_since_boot |
| `clock_anchor_utc_us` | int64 | `us` | referenceInformation | clock_anchor_utc_time |
| `h3_cell_id` | int64 | `{h3_index}` | referenceInformation | h3_cell_index |
| `h3_resolution` | int32 | `1` | referenceInformation | h3_resolution |
| `location_source` | uint8 | `{code}` | qualityInformation | location_source |
| `geometry` | geometry |  | coordinate | h3_cell_center_point |

## Reading

```sql
CREATE SECRET (TYPE azure, ACCOUNT_NAME 'ridgeairdata');
SELECT * FROM read_parquet(
  'az://opensensor/thing=b4d9e2a7-5c31-4f08-9e6a-1a7c3f2d8e54/year=*/month=*/day=*/*.parquet',
  hive_partitioning = true,
  hive_types = {'year': 'INTEGER', 'month': 'INTEGER', 'day': 'INTEGER'},
  union_by_name = true)
ORDER BY event_time_utc_us;
```

Read the year, month and day keys as integers and union the files by column name,
because files from older firmware can have other columns.

## License

License CC-BY-4.0, <https://creativecommons.org/licenses/by/4.0/>.
Credit Ridge air sensor owner when you use the data.

## Provenance

- Producer Ridge air sensor owner. Host Ridge Valley Air Network, <data@ridge-air.example.org>.
- Measured by the board the
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/31734ebc05cf0a13e26d31fb77205aab73f9eec7/docs/shared/templates/elecrow-crowpanel-epaper-42/e7279c4edbe87071e4a51889124a43d7ffcd1977c79c8575887ae35bdee10903.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/9b1baebb62509349596f3d02f4cbd864133310d8/firmware/esp-idf-crowpanel-epaper/logger/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
