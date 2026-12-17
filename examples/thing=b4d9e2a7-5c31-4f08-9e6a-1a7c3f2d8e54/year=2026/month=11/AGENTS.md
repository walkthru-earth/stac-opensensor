# Ridge air and CO2 sensor, November 2026, guide for AI agents

This Catalog only groups the File Items of one Thing by time. The data is described by its Thing Collection.

## Access

- Read the files of the whole Thing with the `partition:glob` of the Collection, not item by item.
- Each Thing folder has its own AGENTS.md with the glob, the store and a DuckDB query.

## Layout

- `thing=<uuid>/collection.json` is a Thing, its columns, units and location extent.
- `thing=<uuid>/year=YYYY/month=MM/day=DD/<file>.parquet` is one file of samples, `<file>.json` its File Item.
- `thing=<uuid>/year=YYYY/catalog.json` and `month=MM/catalog.json` group the File Items by UTC year and month.
