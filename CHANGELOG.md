# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [v0.2.1] - 2027-01-02

### In short

A fixed Thing says whether it is indoors or outdoors. Every 0.2.x is readable by a reader of 0.2, and every document of v0.2.0 stays valid.

Who has to change what

- **Checkers, the validator and the registry** move to these schemas before a board writes 0.2.1. Those of v0.2.0 take only their own address
- **Firmware** writes the answer and the version in the footer, and takes both from there for the File Item and the Collection.
  The board templates of v0.2.0 stay valid, and newer ones can follow
- **The app** asks for the answer with the location, and takes every 0.2.x
- **People who read the data** can filter by `opensensor:placement` of the File Item. No field means not known and is never counted as outdoors

### Added

- How a reader finds the present place and the earlier places of a fixed Thing from its File Items, OD-2026-12-30-1.
  No schema, template or document changes.
- The answer of a store for a file it does not take as its rules stand, HTTP 400 with the code `ObjectNotAccepted`, OD-2027-01-01-3.
  A board steps over that one data file or File Item, keeps it and offers it again only when a person asks.
  Every other 400, 401 or 403 works as before.
  No schema, template or document changes.
- A row with no location does not say why it has none.
- Files of a moving Thing can be published later than they were made, and what that means for a reader. A store can answer HTTP 429
  with the code `ObjectTooEarly` and a `NotBefore` time, and the board offers the file again from then on. Informative.
  No schema, template or document changes.
- Indoors or outdoors, for a fixed Thing, OD-2027-01-02-1. The footer has `thing.placement`, and a File Item and a Collection have
  `opensensor:placement`, each `indoor` or `outdoor`. No field means not known. A moving Thing has none. An Item has that of its own
  footer, and a Collection that differs from its latest file is a warning. The CrowPanel example is `indoor`, and the CoreS3 example
  has no answer. See [Placement](PROFILE.md#placement).

### Changed

- The version is 0.2.1, as the schemas take a new optional field. Every 0.2.x is readable by a reader of 0.2, and the templates of
  0.2.0 stay valid. The v0.2.0 schemas at their address do not change.
- A File Item names the version in the footer of its own file, and a Collection that of its latest file. So the files of 0.2.0 keep
  their documents. The schemas take the address of every patch of 0.2, where those of 0.2.0 take only their own.
  A checker that has only the v0.2.0 schemas has to move to these before a board writes 0.2.1.
- A Collection of another version than its latest file is a warning and not an error, as for the mobility and the placement.
- A checker that meets a later patch than its own says so as information, and a field it does not know is no error.
  `npm run validate` does this, and its `--json` report has a new list `info` for each file.
- The builder refuses a footer of another minor version. Before, it gave an Item that named the version of the builder.
- `opensensor:mobility` of a File Item equals `thing.mobility` in the footer of its own file, and no longer the Collection.
  The Collection names the mobility of its latest file, and a difference there is a warning and not an error, OD-2027-01-01-2.
  A reader that wants only fixed data filters by File Item and not by Collection. No schema, template or document changes.
- The latest file, which gives the Collection its footer, is picked from the uploaded files that have an Item.
  The builder does this already. Firmware v0.1.0 does not. It takes the mobility from its present setting and the template from
  the running firmware, so it has to change.

## [v0.2.0] - 2026-12-29

### In short

This version breaks v0.1.0. A board, an app and a checker of one version refuse the documents of the other.
The v0.1.0 schemas stay at their address and do not change.

What breaks

- Every document names `/v0.2.0/` in its schema URLs, and the footer and the board template say `0.2.0`
- A data file is named by its UTC window start, `data_1300.parquet`, and no longer by its boot
- All boards share one list of columns. Many old columns are gone, and PM2.5 is `pm25_ug_m3` everywhere
- The footer must have `clock`, `sensors`, `health` and `file.counter`
- The File Item links its month Catalog as its `parent`, and it must have the boot id, the row range and the file counter
- The Thing Collection is a Portolan catalog object. It needs a README.md, an AGENTS.md, a thumbnail and one host
- The owner config has a `target` in place of a `prefix`
- The Collection license is `CC-BY-4.0`, a file window is 900 seconds, and a scale must have a `period`

Who has to change what

- **Sensor owners** need new firmware on the board. Files that are in a store already keep their old form
- **Firmware** makes the four board templates again and writes the new version in the footer, File Item and Collection
- **The app** writes and accepts the new version, and takes the new templates and registries
- **The validator and the registry** move their pin of this repository and the address of the schemas
- **People who read the data** use the new column names, and drop repeated rows by Thing, `boot_id` and `sequence`

### Added

- `npm run set-version` moves the shared version in every place that names it and rebuilds the examples and golden files.
  `check-profile` fails when one of these places names another version. Footers, templates, Items and Collections of the minor before
  and after are broken cases now
- `npm run take-templates` copies the board templates of a firmware commit byte for byte and pins that commit
  in `registry/boards.json` and the footers
- The publish workflow runs `npm run check-remote` before it publishes, so no release names a template that its firmware commit
  does not serve

- `public_endpoint` on a generic S3 upload target, the https address people read at when the board uploads to another one,
  such as a gateway. It is the `platform` of `storage:schemes` and of every read address in README.md and AGENTS.md.
  With `https://data.source.coop` the documents equal those of a `sourcecoop` target. Without it nothing changes.
  That address needs a `prefix`, since its first segment is the product, also when it is the `endpoint`.
  Decided in OD-2026-12-28-1. `fixtures/upload-targets.json` holds accepted and refused targets for firmware and app tests
- PROFILE.md says what the `via` link of a hosted Thing with no page of its own is, `https://registry.opensensor.space/#<uuid>`
- One shared column list for every board, `registry/columns.json`, OD-2026-12-22-2. It gives each column name its one type,
  unit, property and Parquet `field_id`, and lists the columns of each board, 38 on CoreS3, 16 on the two e-paper boards and
  50 on the Waveshare V2. `check-profile` and `npm run validate` hold every template to it. The bundled templates,
  footers, fixtures, golden files and examples have these columns. The rows of the CoreS3 and CrowPanel fixtures now have
  every column of their board but `geometry`, which the builder makes from the cells.
  `npm run check-columns` compares the list with the one on `main` and refuses a changed name, id, type or unit
- Footer `clock`, `sensors` and `health`, required. The clock anchor, the sensor models with their column prefix, and the board
  counters at file close. They replace columns that had one value for a whole file. A sensor `serial` is only one the owner entered
- Property `urn:walkthru-earth:property:boot_identifier` for the new row column `boot_id`, the first 64 bits of the boot id
- File names a reader can work out from the time, OD-2026-12-22-1. A data file is `data_HHMM.parquet`, the UTC start of its
  15 minute window, so `MM` is 00, 15, 30 or 45. A further file of the same window is `data_HHMM_02.parquet` to `_99`.
  Its File Item has the same name with `.json`,
  and its `id` starts with the UTC date, `2026-10-24_data_1300`, so it stays unique in the Collection.
  It is the only name form. The schema refuses an Item whose `id` or data `href` has a boot id. No code renames or deletes
  a file with another name, it is ignored. A board that cannot prove which numbers of a window are used takes a random free
  number from 10 to 89
- `opensensor:boot_id`, `opensensor:sequence_range` and `opensensor:file_counter`, required in the File Item
- Footer `file.counter`, required, the number of the file within its boot
- Display hints on columns. Core `title` and `description`, `opensensor:title_i18n` and `opensensor:description_i18n` maps,
  `opensensor:decimals` and `opensensor:group`, in templates and Collections
- `opensensor:primary` names the main metric column of a template or Collection, and a template MAY carry `opensensor:scales`
- Property registry `registry/properties.json`, keyed by `opensensor:property` URI, with labels, definitions, group,
  default decimals and default scale for every property the bundled templates use
- Scale registry `registry/scales.json` with the WHO 2021 PM2.5 and PM10 scales, and `json-schema/registry.json`
  for the properties, scales, boards and columns
- `classification:bitfields` on `{bitmask}` columns, with the SEN6x device status bits as the worked example
- ELECROW CrowPanel e-paper template `crowpanel-epaper-telemetry-v2` with a SEN63C, and a fixed CrowPanel example Thing
  whose owner config sets display hints
- `check-profile` checks every template column against the registry, registry scales against their copies, and the new hints
- Setup manifest in the template `firmware` block, as in firmware decision 0003. `setup` lists the wizard steps, `settings`
  the Device settings sections and `config_keys` the typed `SET_CONFIG` keys they show. Never a value, never a secret or
  app owned key. `check-profile` checks that every listed key is declared and refuses a broken manifest
- A `label` and an optional `label_i18n` on each setup step and settings section, the page or card title.
  A board's own step or section must carry `label`, and an app catalog id may omit it
- Setup step rules, issue #29. The template schema and `check-profile` refuse a catalog step or section that lists `keys`,
  a board's own step or section with no `label`, and a board's own required step with no keys
- The app catalog differs by place, as in firmware `tools/plugin_contract.py`. `name` and `mobility` are setup steps only,
  `bonds` and `sensor` are Device settings sections only, and the template schema refuses either in the other list
- `opensensor:title_i18n` and `opensensor:description_i18n` on `classification:classes` entries and on bit fields and their classes
- Board registry `registry/boards.json` with every board slug, its vendor, model, template home and first template.
  `check-profile` fails on a slug in `templates/`, `footers/` or `examples/` that the registry does not list.
  `npm run check-remote` fetches each first template href and fails unless its bytes hash to the registered SHA-256
- `npm run validate` checks templates, footers, geo keys, Collections, Items, Catalogs and registries from outside this
  repository, one file at a time. It shares `scripts/checks.mjs` with `check-profile`, so the two cannot drift.
  Collections and Items meet the extension schema as well as the profile.
  An Item geometry must be the union of at most 10000 resolution 8 cells with closed rings.
  The cells are rebuilt from the boundary, so a large or many position geometry fails fast.
  The cell that holds a pole, and a union round it, pass as well.
  `--sha256` fails when no file is a template.
- A Catalog child link to a Thing must have an href of exactly `./thing=<uuid>/collection.json`, with the `./` and a lower case UUID.
  A catalog host that writes `thing=<uuid>/collection.json` without the `./` must change it, though both resolve to the same Collection
- `CONTRIBUTING.md`, a step by step guide to adding a board or a sensor, from the slug to `npm test`
- Property registry entries for air pressure (`hPa`) and nitrogen dioxide (`[ppb]`), with English and Arabic labels
- Arabic for each `short_label` and for the `label` of each measurement a card shows. The five particle number concentrations and
  `typical_particle_size` have only English. Diagnostic and device labels stay English. The Arabic waits for a native speaker check
- `check-profile` refuses a registry unit that is empty or holds anything but printable ASCII without spaces,
  such as `µg/m³` or `hPa ` with a trailing space
- `npm run --silent canonical -- item <file.parquet>` reads a board data file with hyparquet and prints its canonical File Item,
  and `npm run --silent canonical -- compare` lists where two documents differ
- `fixtures/golden/`, one Parquet data file with its expected Item for each board but the ePaper-3.97, for firmware and mobile writer tests.
  `npm test` builds the Item of each committed file and compares it with the expected one.
  It does not rerun `scripts/make-golden.mjs`, so a change to `fixtures/` needs that script run and its diff committed
- `ntp.` is a reserved config key prefix, beside `ble.`, `wifi.`, `lan.`, `location.`, `thing.`, `owner.` and `sensor.`
- The exact `thing.setup_v` rule, SHA-256 over the ordered setup ids with the top bit cleared, with two worked values
- `opensensor:aggregate` gains `delta` for counters and `circular_mean` for angles, each with its roll-up rule, issue #7.
  A `circular_mean` with no counted rows or no direction is null, and an exact roll-up keeps Σ sin, Σ cos and the counted rows
- Portolan. Every Thing Collection and every Catalog is a valid Portolan v0.3.0 catalog object, see PROFILE.md, Portolan.
  The Collection lists the Portolan schema, always has a `title`, a `description` and `updated`, links `./README.md` as
  `describedby` and `./AGENTS.md` as `agents`, both `text/markdown`, names a `thumbnail` asset and links one year Catalog
  per UTC year. A mirror links its source with `via`
- Upload targets in the owner config, `s3` with the `aws`, `generic` or `gcs` flavor, `sourcecoop` and `azure_sas`.
  The target gives the `partition:glob` scheme and bucket and a `storage:schemes` entry from the Storage extension v2.0.0,
  `aws-s3`, `custom-s3` or `ms-azure`. Google Cloud Storage needs none
- Collection README.md and AGENTS.md, rendered by the board, with required sections the checks enforce
- Catalog host documents. A year Catalog and a month Catalog per Thing, the month Catalog with an `item` link to each File Item,
  the Thing thumbnail and the README.md and AGENTS.md of each Catalog
- The README.md and AGENTS.md renderers escape owner text, link each column quantity to its property URI, give the GDAL path
  of one file, and set the DuckDB endpoint of a virtual host style store without the bucket.
  The host thumbnail fills the union of the Item cells, so many files of one cell no longer cancel out
- `scripts/portolan.mjs` with the reference renderers and host builders, and `scripts/make-examples.mjs`, which writes `examples/`
  from `fixtures/`. `check-profile` rebuilds every file of `examples/`, checks each README.md and AGENTS.md,
  builds a Collection for seven upload targets and rejects broken Portolan documents.
  It also checks that each month Catalog links exactly the File Items on disk below it
- Examples for a Source Cooperative target, an owner's own Amazon S3 bucket and an Azure Blob Storage target
- Waveshare ESP32-S3-ePaper-3.97 template `waveshare-epaper-397-telemetry-v2` with a SEN63C,
  and its board in `registry/boards.json`
- `docs/examples/query-by-property.sql`, a DuckDB example that reads one quantity across boards by its `opensensor:property`.
  `npm run check-query` compares its result with the statistics of the golden Items for every property
- `npm run catalog`, the catalog host job, issue #14. It lists a local folder or an S3 compatible store and writes the root,
  year and month Catalogs with their README.md and AGENTS.md. It is a dry run without `--write`, see `docs/catalog-host.md`
- A new Thing with no valid Collection gets no link. The root README.md names it under `Things without a Collection`.
  A published link is never removed because a listing misses its target. `--drop <uuid>` takes out the dead links of one Thing
- A root Catalog MAY link other datasets beside its Things. `npm run validate` accepts such a child link when it is a relative
  path below the root, and still refuses a malformed `thing=` link
- Property registry entries for the SEN63C and SPS30 on the Waveshare board,
  walkthru-earth/opensensor-space-firmware#308. They are the PM0.5, PM1, PM2.5, PM4
  and PM10 number concentrations in `{particles}/cm3`, `typical_particle_size` in `um` and `particle_sensor_device_status_flags`.
  Their labels are English only until a speaker has checked the Arabic, issue #28
- Each golden file holds every column of the board template, in the order of the board. These are 50 columns on the
  Waveshare SIM7670G, 38 on the CoreS3 and 16 on the CrowPanel. The values are synthetic
- `procedure` in the result of `docs/examples/query-by-property.sql`, so several sensors of one quantity on one board stay apart.
  `npm run check-query` proves it with the three PM2.5 sensors of the Waveshare SIM7670G. The query now runs on DuckDB 1.3.0 and newer

### Changed

- The extension, profile, template, footer and registry schemas and every document that names them move to v0.2.0,
  OD-2026-12-28-4. The four board templates have `template_version` `0.2.0`.
- A Collection can now be refused for the `region` of any `storage:schemes` entry. It is 1 to 32 lower case letters, digits and
  hyphens, the rule boards already hold. Before, the schema had no rule, and `targetOf` checked only the characters on Amazon S3.
  A generic target with another region gives no Collection, also behind a `public_endpoint`. An empty one is still no region.
  `fixtures/upload-targets.json` has 1 more accepted and 10 more refused targets. No example and no board target changes
- The `host` provider of a Thing whose files are at source.coop is `Source Cooperative`, with the page of the product as its `url`,
  and no longer Walkthru.Earth, OD-2026-12-28-3. PROFILE.md says what a host is. The owner config, the Collection and the README.md
  of the CoreS3 example change. No schema and no builder changes
- A Collection can now be refused for the `platform` of any `custom-s3` scheme. It is `http` or `https`, a host and an optional
  port of 1 to 5 digits, with nothing after it. Before, only the scheme of the glob was checked, and only for a path. A user,
  a query, a fragment or a port that is no number is refused now. A host name holds ASCII letters, digits, dots, hyphens,
  underscores, characters that are not ASCII and are no space or control character, and placeholders. An IPv6 address stays valid.
  No example and no board target changes
- The DuckDB query of README.md and AGENTS.md quotes every value and column name by the SQL rules. A file whose query would hold
  a control character is not written. No example changes
- The example and golden files of the three boards have the new names.
  The CoreS3 and CrowPanel rows gain the `sequence` column. The month Catalog titles a further file of a window with `, file 2`
- Readers drop repeated rows by Thing, boot id and `sequence`, and no longer by Thing and time. After a clock correction two
  real rows can have the same time. The example query does so too
- The PROFILE tells readers to look again for late files, up to the whole Thing each month, and to look for the `.parquet`,
  because a file with no location has no Item
- A Thing AGENTS.md says how to find a file from the time
- The four board templates have the shared columns, OD-2026-12-22-2, with the dicts `66a8ddb5…` CoreS3, `af5cb12e…` Waveshare V2,
  `4d346d34…` CrowPanel and `158c62c6…` ePaper-3.97. The copies here are byte for byte those of firmware commit
  `d0b1ae8b018d7f68b57044978b5bea94c6fcad3b`, the one that the footers and the board registry name
- The Waveshare SIM7670G template has a SEN63C and an SPS30 beside the PMS5003T, walkthru-earth/opensensor-space-firmware#308
- The hourly query in a Thing AGENTS.md averages the main metric only where it passes its `opensensor:valid_when` gate
- Template copies are named `templates/<board>/<firmware.dict>.json`, and every `first_template` of `registry/boards.json` needs
  a copy there. The bytes of an older template stay in git history at their commit and are identified by their SHA-256, `desc`
- The File Item `parent` link is `../catalog.json`, the month Catalog, instead of the Collection.
  Its data asset gains `title` and `description`, both required. The profile schema refuses any other `parent`
- Footer `file.rotation_interval_s` is always 900
- `itemLinkErrors` in `scripts/checks.mjs` holds the link rules that `itemErrors` runs after the schemas.
  The v0.1.0 schemas served on the web do not change. They refuse the new names
- For consumers that rebuild documents. The other entries here say what changes in the File Item
  - Thing Collection. `buildCollection` takes the owner `target` instead of `prefix`, and returns nothing for an invalid target
    or for a mirror with no https `source_url`. `partition:glob` and `storage:schemes` come from the target.
    `stac_extensions` adds Storage after Partition when the target has a scheme, and Portolan before the OpenSensor extension.
    `title` and `description` fall back to the template title and a sentence with the mobility and sample interval.
    The host provider is listed last. `updated` is the ledger end. `assets.thumbnail` is added.
    The links add the README `describedby` and `agents` links after `parent`, a `via` link to the source for a mirror
    before `license`, and one `child` link per UTC year of the extent after `license`
- The Collection host provider is listed last, and exactly one provider is the host, with an http or https `url`
  or an `email` address. A null or empty contact fails
- `partition:glob` is any absolute `s3`, `gs` or `az` URL that the upload target gives, never only `s3://`.
  The owner config `prefix` is replaced by `target`
- The Collection `license` is `CC-BY-4.0`, its `title` and `description` hold no control character,
  and `stac_extensions` adds Storage when the target has a scheme and Portolan
- The root Catalog has the title `OpenSensor Space`, lists Portolan, has `updated` and links its README.md and AGENTS.md
- WHO scale step labels read as the app shows them, such as "Within the WHO guideline", "Within WHO interim target 4"
  and "Above every WHO target", in English and Arabic
- Display hints are published. The rule that the app profile never goes into published STAC is gone.
  A user's own overrides still stay in the app
- A Collection's columns may differ from its template's only in display hints, and its scales are the template's overlaid by the owner's
- A Scale object requires `period`, the ISO 8601 averaging period its bounds apply to
- The publish workflow also serves `registry/` beside the schemas
- The publish workflow checks that every served schema and registry equals its repo file,
  and a daily workflow repeats the check for every released tag

### Removed

- The 50 property entries that only dropped columns used, such as `clock_epoch`, `storage_used` and `touch_point_count`,
  OD-2026-12-22-2. A new board that measures one of them again adds its entry back

### Fixed

- The WHO scales mixed averaging periods. Both are now the WHO 2021 24-hour guideline and interim targets the app uses,
  PM2.5 15, 25, 37.5, 50 and 75 ug/m3 and PM10 45, 50, 75, 100 and 150 ug/m3, with the app's step colours
- Canonical form gaps from the v0.1.0 re-review, issue #12
  - The rotation window comes from the earliest row, the smallest `event_time_utc_us`, not the first stored row
  - Rounding rounds each operation on its own, with no fused multiply add
  - The ledger start is the earliest instant, compared as int64 microseconds. `check-profile` no longer sorts it as text
  - The Collection license, `root` and `parent`, dictionary and template links are listed in the Canonical form table
  - The Collection takes its footer from the file with the latest window start. Two files in one window are ordered
    by the latest `end_datetime`, then by the greater file name in byte order
  - `check-profile` compares only that footer with the Collection template link, so an older footer may name an older template
  - The Item `start_datetime` and `end_datetime` rule names the smallest and largest `event_time_utc_us`, as the Canonical form does
  - `buildItem` returns no Item when the file name HHMM is not the window of the earliest row,
    or the footer rotation is not 900
  - The `geo` bbox check skips zero cells too, as the Item rules already did
  - An indexer takes the owner fields from the published Collection, since the owner config is not published
  - The no-Item list names a file outside its rotation window and a footer with no allowed window
- A board registry `first_template.href` with a port, an upper case host or a trailing dot skipped the 40 hex commit check,
  issue #12. The host must now be lower case with no port, and a `raw.githubusercontent.com` href needs `<owner>/<repo>/<commit>/`.
  Its path may not hold a `.` or `..` segment, a `%` or a backslash, so it cannot climb from the commit back to a branch

## [v0.1.0] - 2026-11-04

The first public release. A pre-release tag named v0.1.0 was cut on 2026-10-25 for the Station draft.
It was replaced by this release before any outside use, so nothing published under that tag needs to keep working.

### Added

- Column fields for observed property, procedure, Parquet field id, validity gate, warm-up, roll-up method, plausible range,
  scale and derived columns
- Collection and Item fields for health scales, sample interval and mobility, `fixed` or `moving`
- Thing profile with its own schema, fixing required extensions, column rules per role and conventions
- Board template schema for what a firmware build knows about its columns
- Parquet footer contract, one `opensensor` key holding versioned JSON in the style of the GeoParquet `geo` key, with its JSON Schema
- Thing Collections declare their Hive partitions with the Portolan Partition extension v1.0.0
- Optional stac-geoparquet item mirror at `thing=<uuid>/items.parquet` with role `collection-mirror`
- Writers section. The board writes the File Item and the Thing Collection, the catalog host writes the root Catalog,
  the phone and an indexer transport, validate and MAY rebuild
- Canonical form, the exact rules that make a rebuilt Item or Collection equal to the board's, with `scripts/canonical.mjs` as the reference builder
- Versioning section. The extension, profile, template and footer share one version
- OGC SensorThings mapping and a DuckDB reading example with `hive_types`
- Examples from the real CoreS3 and Waveshare firmware templates, one fixed and one moving Thing, with a footer per board
- Decision register in `docs/decisions.md`, merging the ecosystem bridge and the owner decisions of 2026-11-04
- Row fixtures and GeoParquet `geo` key examples for both example files
- `check-profile` rebuilds every Item and Collection from the fixtures, checks the rotation window, the Catalog, the footers and the `geo` keys,
  and rejects broken Items, Collections, footers and `geo` keys

### Rules

- One Item per uploaded file, beside the file under `thing=<uuid>/year=YYYY/month=MM/day=DD/`
- The rotation window is 600, 900, 1800 or 3600 s. File name `HHMM` and the partition date come from the window start
- The footer `version` and template `template_version` accept any 0.1 patch
- File Item `href` and links are relative. `datetime` is `null`
- Every published Thing uses H3 resolution 8. `anon:size` is `0.01`
- A fixed Item lists Grid and sets `grid:code`. A moving Item leaves Grid out and its geometry is the union of the cells it visited
- No location is null in all four location columns. `location_source` 0 is reserved
- Templates are fetched from any immutable URL and readers check their SHA-256
- Property URIs are board neutral. The local fallback is `urn:walkthru-earth:property:<quantity>`

[Unreleased]: <https://github.com/walkthru-earth/stac-opensensor/compare/v0.2.1...HEAD>
[v0.2.1]: <https://github.com/walkthru-earth/stac-opensensor/tree/v0.2.1>
[v0.2.0]: <https://github.com/walkthru-earth/stac-opensensor/tree/v0.2.0>
[v0.1.0]: <https://github.com/walkthru-earth/stac-opensensor/tree/v0.1.0>
