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
| `event_time_utc_us` | int64 | `us` | coordinate | Time |
| `boot_id` | int64 | `1` | referenceInformation | Boot identifier |
| `sequence` | int32 | `{count}` | referenceInformation | Sample sequence number |
| `time_source` | uint8 | `{code}` | qualityInformation | Time source |
| `h3_cell_id` | int64 | `{h3_index}` | referenceInformation | H3 cell |
| `location_source` | uint8 | `{code}` | qualityInformation | Location source |
| `geometry` | geometry |  | coordinate | Cell centre point |
| `sensor_status` | uint8 | `{code}` | qualityInformation | Particle sensor status |
| `pm1_ug_m3` | float | `ug/m3` | physicalMeasurement | PM1 mass concentration |
| `pm25_ug_m3` | float | `ug/m3` | physicalMeasurement | PM2.5 fine particles |
| `pm10_ug_m3` | float | `ug/m3` | physicalMeasurement | PM10 |
| `sensor_flags` | int32 | `{bitmask}` | qualityInformation | Particle sensor status flags |
| `pm4_ug_m3` | float | `ug/m3` | physicalMeasurement | PM4 |
| `ambient_temperature_c` | float | `Cel` | physicalMeasurement | Air temperature |
| `relative_humidity_percent` | float | `%` | physicalMeasurement | Relative humidity |
| `co2_ppm` | int32 | `[ppm]` | physicalMeasurement | CO₂ |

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
  [board template](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/2c290185a4db613935b36ff46ba6869b48ce45d7/docs/shared/templates/elecrow-crowpanel-epaper-42/4d346d345f8035bdf6e51f88e28e182223ef916e125bb33f7febc8e03907ed12.json)
  describes.
- Columns from the
  [firmware column dictionary](https://raw.githubusercontent.com/walkthru-earth/opensensor-space-firmware/b7ca67c2cd2f7f5dbec6a555b2b57a4c736af4df/firmware/esp-idf-crowpanel-epaper/logger/telemetry_fields.inc).
- The board wrote this README, the [Collection](./collection.json) and every File Item.
- Locations are H3 resolution 8 cells, never the device position.
