# OpenSensor Space, guide for AI agents

This is an OpenSensor catalog. Each child is one Thing, a sensor device fixed in one place or moving.

## Access

- Open a Thing `collection.json`, then read all its Parquet files at once with its `partition:glob`.
- Each Thing folder has its own AGENTS.md with the glob, the store and a DuckDB query.

## Layout

- `thing=<uuid>/collection.json` is a Thing, its columns, units and location extent.
- `thing=<uuid>/year=YYYY/month=MM/day=DD/<file>.parquet` is one file of samples, `<file>.json` its File Item.
- `thing=<uuid>/year=YYYY/catalog.json` and `month=MM/catalog.json` group the File Items by UTC year and month.
