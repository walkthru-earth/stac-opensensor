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
| `sen6x_status` | int32 | `{code}` | qualityInformation | Environmental sensor status |
| `sen6x_device_status` | int64 | `{bitmask}` | qualityInformation | Environmental sensor status flags |
| `pm1_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | PM1 mass concentration |
| `pm25_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | PM2.5 fine particles |
| `pm4_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | PM4 |
| `pm10_mass_ug_m3` | float | `ug/m3` | physicalMeasurement | PM10 |
| `ambient_temperature_c` | float | `Cel` | physicalMeasurement | Air temperature |
| `relative_humidity_percent` | float | `%` | physicalMeasurement | Relative humidity |
| `co2_ppm` | int32 | `[ppm]` | physicalMeasurement | CO₂ |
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
| `clock_anchor_mono_us` | int64 | `us` | referenceInformation | Clock anchor since boot |
| `clock_anchor_utc_us` | int64 | `us` | referenceInformation | Clock anchor UTC time |
| `h3_cell_id` | int64 | `{h3_index}` | referenceInformation | H3 cell |
| `h3_resolution` | int32 | `1` | referenceInformation | H3 resolution |
| `location_source` | uint8 | `{code}` | qualityInformation | Location source |
| `geometry` | geometry |  | coordinate | Cell centre point |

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
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/f64f5ed2e98470433ddf74bc982e276018c5f581/docs/shared/templates/elecrow-crowpanel-epaper-42/e7279c4edbe87071e4a51889124a43d7ffcd1977c79c8575887ae35bdee10903.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/9b1baebb62509349596f3d02f4cbd864133310d8/firmware/esp-idf-crowpanel-epaper/logger/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
