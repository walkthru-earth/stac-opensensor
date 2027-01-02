# Agent map for stac-opensensor

The OpenSensor STAC extension and the Thing profile. This repo is the contract that the board firmware
([opensensor-space-firmware](https://github.com/walkthru-earth/opensensor-space-firmware)), the mobile app
([opensensor-space-mobile](https://github.com/walkthru-earth/opensensor-space-mobile)) and the catalog host share.
It holds JSON Schemas, worked examples and the checks that prove them. The only job that runs on real stores is the catalog host job.
Firmware, app, [validator](https://github.com/walkthru-earth/opensensor-validator) and
[registry](https://github.com/walkthru-earth/opensensor-registry) each pin a commit of this repo.
Read [PROFILE.md](PROFILE.md) for the rules and [docs/decisions.md](docs/decisions.md) for why they hold.

## Layout

| Path | Holds |
| --- | --- |
| [README.md](README.md) | The extension fields, what to reuse instead, tests and release steps |
| [PROFILE.md](PROFILE.md) | The Thing profile, layout, Writers, Canonical form, footer and board template |
| [CHANGELOG.md](CHANGELOG.md) | Keep a Changelog, with an `Unreleased` section on top |
| [json-schema/](json-schema) | `schema.json`, `profile.json`, `template.json`, `footer.json` and `registry.json`, published to Pages on release |
| [registry/](registry) | Property registry keyed by `opensensor:property`, shared scales, the board slug registry and the shared column list `columns.json`, published beside the schemas under `registry/` |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Step by step guide for adding a board or a sensor |
| [examples/](examples) | What a board and a catalog host write to a store. Root Catalog, two fixed and one moving Thing Collection, one File Item each, README.md and AGENTS.md beside every Catalog and Collection, year and month Catalogs and thumbnails |
| [templates/](templates) | Example copies of the four real board templates, `templates/<board>/<firmware.dict>.json` |
| [footers/](footers) | The `opensensor` Parquet footer and the GeoParquet `geo` key of each example file |
| [fixtures/](fixtures) | Rows of each example file, each Thing's `owner.json` with its upload target and `host.json`, the input of the rebuild. The row values are synthetic, not measurements |
| [fixtures/upload-targets.json](fixtures/upload-targets.json) | Upload targets with the glob, scheme and https folder they give, and targets that must be refused, for firmware and mobile tests |
| [scripts/canonical.mjs](scripts/canonical.mjs) | Reference builder for the canonical File Item and Thing Collection |
| [scripts/portolan.mjs](scripts/portolan.mjs) | Reference README.md and AGENTS.md renderers, their section checks and the catalog host builders |
| [scripts/catalog-host.mjs](scripts/catalog-host.mjs) | `npm run catalog`, the catalog host job for a folder or an S3 store, see [docs/catalog-host.md](docs/catalog-host.md) |
| [scripts/check-catalog.mjs](scripts/check-catalog.mjs), [scripts/check-catalog-s3.mjs](scripts/check-catalog-s3.mjs) | Tests of that job, on a local folder and on a local S3 server |
| [scripts/committed.mjs](scripts/committed.mjs) | Compares a rebuilt file with the committed one, so a rebuild leaves no diff on any platform |
| [scripts/make-examples.mjs](scripts/make-examples.mjs) | Writes `examples/` from `fixtures/`. Run it after a change to the builders or the fixtures |
| [fixtures/golden/](fixtures/golden) | One Parquet data file per board and its expected Item, loaded by firmware and mobile tests. The values are synthetic, not measurements |
| [scripts/parquet.mjs](scripts/parquet.mjs) | Reads a data file into the rows, footer and file facts the builder takes |
| [scripts/canonical-cli.mjs](scripts/canonical-cli.mjs) | `npm run canonical`, the builder as a command for other repos' CI |
| [scripts/make-golden.mjs](scripts/make-golden.mjs) | Writes `fixtures/golden/` from `fixtures/`. Run it only to change the set |
| [scripts/set-version.mjs](scripts/set-version.mjs) | `npm run set-version`, moves the shared version in every place that names it |
| [scripts/take-templates.mjs](scripts/take-templates.mjs) | `npm run take-templates`, copies and pins the board templates of a firmware commit |
| [scripts/checks.mjs](scripts/checks.mjs) | Single document checks, shared by the profile check and the validator |
| [scripts/check-profile.mjs](scripts/check-profile.mjs) | Cross document checks and the broken cases that must fail |
| [scripts/check-live-schemas.mjs](scripts/check-live-schemas.mjs) | Checks that each `$id` URL serves the bytes of its repo file |
| [scripts/check-query.mjs](scripts/check-query.mjs) | Runs the query example on the golden files and compares it with their Items |
| [scripts/check-columns.mjs](scripts/check-columns.mjs) | Compares `registry/columns.json` with the one on `main`, needs git history |
| [scripts/check-remote.mjs](scripts/check-remote.mjs) | Networked check that each registered first template href serves its SHA-256 |
| [scripts/validate.mjs](scripts/validate.mjs) | `npm run validate`, checks outside files one at a time with the shared checks |
| [docs/](docs) | Decision register, the catalog host guide, the 2026-10-25 overlap review and [examples/](docs/examples), queries a reader can run |
| [.github/](.github) | `remark.yaml`, the test workflow on push and PR, the publish workflow on release, the daily live check, the manual catalog dry run, `dependabot.yml` for actions and npm |

## Frozen release

- OD-2026-11-04-A freezes what is published. Files served on Pages for a released tag are never overwritten,
  and the publish workflow runs only on a GitHub release, so a merge to `main` never touches them.
- On `main` nothing is frozen. Since 2026-10-26 the owner rule is no back-compat, with firmware and mobile moving in lockstep.
  Schemas, templates, footers, fixtures and examples MAY change on `main` while their `$id` still names the last release.
  Every such change gets an entry under `Unreleased` in [CHANGELOG.md](CHANGELOG.md) and ships as the next version,
  whose release moves every URL. Firmware and the app copy these files byte for byte, so they pin a commit.
- The extension, profile, template and footer share one version. While it is 0.x a minor bump is breaking.
- `npm run set-version -- <version>` moves the version. The list of places is in
  [scripts/set-version.mjs](scripts/set-version.mjs) and nowhere else. `check-profile` fails when a place names another version,
  and its test cases follow the version by themselves. A new file that names the version goes in that list.
- A new minor version needs firmware templates of that version, since the firmware generator sets `template_version`.
  The firmware needs the schemas of this repo first, so the order is
  1. `npm run set-version` here. `npm run take-templates -- <checkout> --pending` takes templates whose firmware commit does not exist
     yet. It pins the commit `000…0`, and `npm run check-remote` fails until step 3.
  2. The firmware pins that commit of this repo, generates its templates and pushes them.
  3. `npm run take-templates -- <firmware checkout>` here pins the firmware commit.
  4. Firmware, app, validator and registry move their pins to the commit of step 3.
- Every `$id` keeps the `walkthru-earth.github.io` host even though it redirects to `walkthru.earth`.
- Release steps are in [README.md](README.md#releasing). Do not tag or publish without the owner.

## Writers (owner decision D)

| Document | Writer |
| --- | --- |
| File Item, the sidecar `<file>.json` | The board, at file close |
| Thing Collection | The board, from its upload ledger and owner config |
| Root, year and month Catalogs, their README.md and AGENTS.md | The catalog host job, `npm run catalog` |
| Thumbnail and optional `items.parquet` | The catalog host, not built yet |

The phone app and an indexer transport and validate. They MAY rebuild a File Item or a Thing Collection,
and the result MUST equal the board's under the Canonical form. The phone writes an Item only when it is the Thing.
See [PROFILE.md](PROFILE.md#writers).

## Contract facts that are easy to get wrong

- Every published Thing uses H3 resolution 8, fixed or moving (OD-2026-11-04-B). A publisher never coarsens.
  `anon:size` is `0.01`.
- H3 C 4.5.0 is the geometry reference, the version the firmware vendors and h3-js 4.5.0 wraps.
  The mobile app uses `com.uber:h3` 4.5.1 (h3-java) on the JVM and Android, and a vendored H3 C 4.5.0 on iOS.
- Canonical geometry, `bbox` and Collection `extent.spatial` compare within 1e-9 degrees (`TOLERANCE` in `canonical.mjs`).
  Change the builder and the PROFILE Canonical form table together.
- The file window is always 15 minutes. The window start is floor(earliest row seconds / 900) × 900, from the smallest
  `event_time_utc_us`.
- Readers drop repeats by Thing, `boot_id` and `sequence`, never by time.
- A column name has one meaning, type, unit and `field_id` on every board, from [registry/columns.json](registry/columns.json).
  Append only. Never change, remove or use again a name or an id.
  File name `HHMM` is the UTC window start, not the earliest row time. A board that boots at 13:07 writes `data_1300`.
- The Item `id` is `YYYY-MM-DD_data_HHMM`, unique in the Collection. `itemIdOf` and
  `fileNameOf` in `canonical.mjs` convert.
- A further file of a window is `data_1300_02` and up to `_99`. This is the only name form. A file with another name is ignored
  and never renamed or deleted. `FILE_NAME` in `canonical.mjs` is the only copy of the pattern in the scripts (OD-2026-12-22-1).
  `json-schema/profile.json` holds it again for the `id` and the data `href`, so change them together.
  The `year=/month=/day=` partition is the window's UTC date.
- The File Item data `href` is relative, `./<file>.parquet`. Item links are relative too and `datetime` is `null`.
- `storage:schemes` says where people read. A generic target with `public_endpoint` never publishes its upload `endpoint`.
- A File Item has one form. Its `parent` is `../catalog.json` and its data asset has a `title` and a `description`.
- An Item has the mobility of its own footer, the Collection that of its latest file. The second is a warning in a checker (OD-2027-01-01-2).
- `opensensor:placement` is `indoor` or `outdoor` and only for a fixed Thing. No field means not known, and nobody fills it in.
  An Item has that of its own footer, the Collection that of its latest file. What counts as outdoors stands only in
  [PROFILE.md](PROFILE.md#placement) (OD-2027-01-02-1).
- Every 0.2.x is readable by a reader of 0.2. An Item names the version in the footer of its own file, so never check that it is
  the version of this repo.
- A board steps over a file only on HTTP 400 with the code `ObjectNotAccepted`. Any other 400, 401 or 403 never skips a file (OD-2027-01-01-3).
- A fixed Item lists Grid and sets `grid:code`. A moving Item leaves Grid out and its geometry is the union of its cells.
- Template bytes are minified with no final newline and are never reformatted, so their SHA-256 stays stable.
  `npm run format-examples` touches only STAC documents, never `templates/`.
- Every template column's `opensensor:property` must be in [registry/properties.json](registry/properties.json) with the same unit.
  A new quantity adds its registry entry in the same change. A registry scale id carries the same scale everywhere.
- Display hints (`title`, `description`, the `_i18n` maps, `opensensor:decimals`, `opensensor:group`, `opensensor:scale`)
  are the only column keys a Collection may add or change over its template. A user's own overrides stay in the app.

## Templates and downstream repos

- Templates are canonical in the firmware repo at `docs/shared/templates/<board>/<dict>.json`, pinned to a full
  40 character commit (OD-2026-11-04-C). The [templates/](templates) folder here holds byte for byte example copies,
  not a template host. Never hand edit them. A refresh from a newer firmware commit, and the rebuild of the examples
  it causes, is a contract change that ships as a new version.
- Keep one copy per board, the one its current firmware footer names. A refresh removes the older copy, whose bytes stay at the
  pinned firmware commit that a file's footer names. Keep the older copy too only while files in a public store still name it.
- The copies here are named by `<firmware.dict>`, as in the firmware. A catalog mirror in PROFILE is named by the
  template SHA-256 instead. `check-profile` enforces the dict name, so never rename these files.
- The firmware repo vendors the schemas in `tools/stac_opensensor/v<version>/`, and `PROFILE.md`, the registries and
  a footer beside it. `tools/contract_copies.json` there names the commit and every copied file, and
  `tools/update_contract_copies.py` renews them. A version bump there renames the folder and moves the paths that name it.
- The mobile app copies the schemas, example Items, footers and rows into
  `core/stac/src/commonTest/fixtures/stac-opensensor`, and its tests compare its Item builder with these examples.
- So any contract change needs matching firmware and mobile PRs that move their pins.
  Record cross repo decisions in [docs/decisions.md](docs/decisions.md), newest at the top of the Owner decisions table.

## Validate locally

Use node LTS, as CI does, on macOS or Linux. The nodejs.org and conda-forge builds both work.
Install once with `npm ci`, then run the gate.

```bash
npm ci
npm test
```

`npm test` runs these six, each can run alone.

- `npm run check-markdown` lints every Markdown file with [.github/remark.yaml](.github/remark.yaml),
  including links and a 150 character line limit.
- `npm run check-examples` validates the examples with stac-node-validator against the local OpenSensor schemas.
  It fetches the third party extension schemas, such as Table, CF and Grid, so it needs network.
  Give it `examples` and never `.`. It reads every JSON file below the folder, and `--format` would rewrite `templates/`.
- `npm run check-profile` runs fully offline. It rebuilds every Item and Collection from `fixtures/`, checks templates,
  footers, `geo` keys and the Catalogs,
  rebuilds every Portolan file of `examples/`, and must end with `Profile OK` and the count of broken cases rejected.
  Markdown compares byte for byte, JSON under the Canonical form, and a thumbnail by its chunks and pixels.
  The compressed bytes of a PNG depend on the zlib of the Node build.
- `npm run check-golden` runs offline. It runs `npm run canonical -- item` on every file in `fixtures/golden/`,
  expects its `<file>.json` with no differences, and checks the exit codes 1 and 2.
  It also rebuilds a copy with other last bits, as another CPU gives them, and expects the same bytes.
- `npm run check-query` runs offline. It runs [query-by-property.sql](docs/examples/query-by-property.sql) in DuckDB
  for every measured property of the golden files and expects the mean and row counts of their Items.
- `npm run check-catalog` runs offline. It runs the catalog host job on a copy of `examples/` in a temporary folder.

Other scripts.

- `npm run check-catalog-s3` runs the catalog host job on moto, a local S3 server, and reads the result with pystac.
  It needs uv, so it runs apart from `npm test`. The test workflow runs it as its own step.
- `npm run --silent catalog -- <store>` prints what the catalog host job would write. Never pass `--write` for a real bucket
  without the owner. It may write only the names in `HOST_FILE`.
  A listing may only add links. Only `--drop <uuid>` removes one, and a new guard needs a test that fails without it.
- `npm run --silent canonical -- item <file.parquet>` prints the canonical Item of a data file, `compare <a.json> <b.json>` the differences.
  `--silent` keeps npm's banner out of the JSON, so `npm run --silent canonical -- item f.parquet > item.json` works.
  It exits 0 when equal, 1 on a difference, 2 on bad input and 3 when the file gets no Item.
- `node scripts/make-examples.mjs` rewrites `examples/`, then run `npm run format-examples`, which must leave no diff.
  It keeps a committed coordinate within `TOLERANCE` and a thumbnail with the same pixels, since arm64 and x64 round
  H3 coordinates differently. The test workflow checks this on both, see [scripts/committed.mjs](scripts/committed.mjs).
- `node scripts/make-golden.mjs` rewrites `fixtures/golden/`. It keeps the coordinates of the Item
  and the cell centres of the Parquet file the same way, so a diff means a real change.
- `npm run format-examples` rewrites the examples in the validator's format. Run it after editing an example and commit the diff.
- `npm run check-examples-live` validates against the published schemas and only proves released versions.
- `npm run check-live-schemas` fetches each schema `$id` and each registry under `<version>/registry/`,
  follows at most one redirect on the `walkthru-earth.github.io` and `walkthru.earth` hosts,
  and fails unless the answer is 200 with the repo file's bytes. `--root <dir>` checks another checkout, such as a tag.
  On `main` it fails once a schema changes under the released `$id`, which is expected until the next release.
  The publish workflow runs it after the deploy, and the `Check Published Schemas` workflow runs it daily for every tag.
- `npm run check-columns` refuses a removed or renamed column, and a changed id, type or unit, against `main`. CI runs it.
- `npm run check-remote` fetches every `first_template.href` in `registry/boards.json` and compares its SHA-256.
  It fetches from board hosts, so it runs apart from `npm test`. The test workflow runs it as its own step.
- `npm run validate -- <file>...` checks templates, footers, geo keys, Collections, Items, Catalogs and registries.
  From outside the checkout run `npm --prefix /path/to/checkout run validate -- ./sample.json`, and relative paths
  resolve against the directory you ran it from.
  A new single document rule goes in `scripts/checks.mjs`, so `check-profile` and the validator share it.

## Before a PR

- `npm test` passes, the same command the `Check Markdown and Examples` workflow runs on every push and PR.
- `npm run format-examples` leaves no diff.
- A broken case is added to `check-profile.mjs` for every new rule, so the rule cannot pass by accident.
- `CHANGELOG.md` has an `Unreleased` entry for any contract change.
- The PR body names the firmware and mobile changes the contract change needs.
- No em dashes in docs, commits, PR text or replies.
