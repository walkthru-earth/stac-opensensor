# Decisions

This file is the decision register for the OpenSensor spec.
It lists what was decided, what was replaced and what is still open, as of 2027-01-02.
New decisions go at the top of the first table.

These sources feed it.

- The owner decisions of 2027-01-02, id `OD-2027-01-02-1`.
- The owner decisions of 2027-01-01, ids `OD-2027-01-01-1` to `OD-2027-01-01-3`.
- The owner decisions of 2026-12-31, id `OD-2026-12-31-1`.
- The owner decisions of 2026-12-30, id `OD-2026-12-30-1`.
- The owner decisions of 2026-12-28, ids `OD-2026-12-28-1` to `OD-2026-12-28-4`.
- The owner decisions of 2026-12-22, ids `OD-2026-12-22-1` and `OD-2026-12-22-2`.
- The owner decisions of 2026-12-17, ids `OD-2026-12-17-1` and `OD-2026-12-17-2`.
- The owner decisions of 2026-11-17, id `OD-2026-11-17-1`.
- The owner decisions of 2026-11-04, ids `OD-2026-11-04-A` to `D`.
- The ecosystem bridge, the cross repo log kept by the coordinators in `.handoff/ecosystem-bridge.md`.
  The copy used here is the version of 2026-10-27 04:48 UTC.
  Rows keep the bridge numbers, so "bridge decision 33" is row `D33` below.
  The bridge used 31, 32 and 33 twice, once for questions and once for decisions.
  Here they are `Q31` to `Q33` and `D31` to `D33`.
- The research history of 2026-11-04, which rebuilt older decisions from issues, pull requests and decision records.
  Those rows carry ids `H1` to `H19` and are marked rebuilt, because their wording is approximate.

Status words mean the following.

| Status | Meaning |
| --- | --- |
| decided | In force. The spec or the firmware already follows it. |
| superseded | Replaced by the row named in the note. |
| closed | A question that has its answer. |
| open | Still needs an owner answer. Listed again under [Open questions](#open-questions). |

## Owner decisions of 2027-01-02

| Id | Decision | Status |
| --- | --- | --- |
| OD-2027-01-02-1 | A fixed Thing says whether it is indoors or outdoors, and the setup asks for it. The owner asked for this. A value means another thing in a room than in the street. The footer has `thing.placement`, and the File Item and the Collection have `opensensor:placement`, with `indoor` or `outdoor`. The owner agreed on 2027-01-02 where the line is, which stands only in [Placement](../PROFILE.md#placement), and that there is no third word. No field means not known. A word for it was not taken, since a missing field already says it, and a default was not taken, since it would make a guess look like an answer. A moving Thing has none. It works like the mobility of OD-2027-01-01-2, so an Item has that of its own footer and the Collection that of its latest file. A new cell or a change to `moving` ends the answer. A column was not taken, since it is one value for a whole file. The field is optional, so it is a patch, 0.2.1, and every 0.2.x is readable by a reader of 0.2. The templates of 0.2.0 stay until the firmware gives new ones. The schemas of 0.2.0 take no other version, so the validator and the registry take 0.2.1 before a board writes it. So that the next patch needs no such order, a checker says of a later patch than its own that it is later, as information, and a field it does not know is no error. A Collection of another version than its latest file is a warning, since a board publishes the first file of a new version a little before its Collection. | decided, not released, needs the validator, the registry, the firmware and the app |

## Owner decisions of 2027-01-01

| Id | Decision | Status |
| --- | --- | --- |
| OD-2027-01-01-3 | A store has one answer for a file it does not take as its rules stand, because of its mobility, content, size or date. It is HTTP 400 with the S3 error code `ObjectNotAccepted`. The board steps over that data file or File Item, keeps it on the card, writes it down as refused and goes on. It does not offer the file again by itself, but a person may ask for one more offer. A rule with no such way back was not taken, since a mistake at the store would then lose files for good. For the same reason a store that cannot read its rules answers 503, and a date counts only from one day ahead. Until now one such file stopped the upload for good, for example a file from a time when the Thing was moving, or one with a date in the future after a wrong clock. Every other 400, 401 or 403 keeps its meaning, so a refused key or a wrong setting is never hidden. A step over any 400 was not taken for that reason. A code for each reason was not taken, since a board acts the same on all of them, and the reason is in `Message`. The lead chose this, from firmware issue [#340](https://github.com/walkthru-earth/opensensor-space-firmware/issues/340). See [Refused files](../PROFILE.md#refused-files). | decided, needs the firmware and the gateway |
| OD-2027-01-01-2 | A File Item names the mobility in the footer of its own file, and the Collection that of its latest file. Finished files never change, so the old rule, an Item like its Collection, made every older file wrong when an owner changed a Thing from `fixed` to `moving` or back. A Thing that can never change its mobility was not taken, since a board can be put in one place and later carried. An Item that differs from its own footer is an error. A Collection that differs from its latest file is a warning, since a store is not updated in one step. Any other file that differs from the Collection is no finding. Firmware v0.1.0 writes its present setting in the Collection. It has to keep the mobility of its latest uploaded file and write that, or a store that takes no moving files refuses the Collection and the board stops. So a reader that wants only fixed data filters by File Item and not by Collection. The lead chose this, from [issue 52](https://github.com/walkthru-earth/stac-opensensor/issues/52). See [Change of mobility](../PROFILE.md#change-of-mobility). | decided, needs the validator and the firmware |
| OD-2027-01-01-1 | Everyone may publish a moving Thing on the hosted place, by their own choice and after a notice about what the files show. The license is CC BY 4.0 as for every Thing there, and the notice says that any use is allowed. Leaving out a home area is not part of this round. It can come in a later release, and the notice does not promise it. | decided, needs the gateway, the registry and the app |

## Owner decisions of 2026-12-31

| Id | Decision | Status |
| --- | --- | --- |
| OD-2026-12-31-1 | A public page shows only the present place of a fixed Thing. An earlier place can show where someone used to live. A timeline of the places can come later, as [registry issue 55](https://github.com/walkthru-earth/opensensor-registry/issues/55). This is about pages, not about the files. The File Items stay public, unless the owner deletes them, and keep the `grid:code` of their time. It answers the open part of OD-2026-12-30-1. | decided |

## Owner decisions of 2026-12-30

| Id | Decision | Status |
| --- | --- | --- |
| OD-2026-12-30-1 | Every change of the cell of a fixed Thing counts as a move, and nothing marks a corrected setting. A board that was moved shows the place it is at now. The places and their times come from the File Items, each has `grid:code` and its times, so no document gets a new field. A list written by the board was not taken. The published schemas refuse a new `opensensor:` field, so it needs a new version, and a board does not learn that files were deleted in the store, so it would keep the place of an old home. More boxes in `extent.spatial` have no order and no time. What a public page shows is OD-2026-12-31-1. See [Location](../PROFILE.md#location). | decided |

## Owner decisions of 2026-12-28

| Id | Decision | Status |
| --- | --- | --- |
| OD-2026-12-28-4 | The next minor version ends the freeze of OD-2026-12-17-2. The owner asked on 2026-12-28 for new versions of the whole ecosystem. The changes since v0.1.0 break it, and by OD-2026-11-04-A a 0.x version then needs a new minor, so the number is v0.2.0, which the owner agreed on 2026-12-29. The four templates come from the firmware generator with that version. No tag comes before the first real upload. The release is published after the firmware templates are on `main` of the firmware repo and before a board gets that firmware, since a board writes links to the new schemas. A board never changes a finished file, so the files that boards wrote before keep their v0.1.0 documents, and a checker that knows only the new version refuses them. The owner accepted that on 2026-12-29, as nothing needs backward compatibility since OD-2026-12-22-1, so the validator does not learn the older version. The refusal goes both ways, since a checker that knows only v0.1.0 refuses the new files too. The registry checks the newest 24 files of a Thing, about six hours, once a day and after each merge in its `things/`. So a board gets the new firmware right after a daily run, has it for at least six hours, and the registry moves its pin before the next run, with no merge in `things/` in between. A check of a whole store still refuses the older files. | decided, not released |
| OD-2026-12-28-3 | Source Cooperative hosts the files at source.coop, not Walkthru.Earth. The owner asked to make it clear everywhere that the data is hosted by Source Cooperative. Walkthru.Earth runs the shared place there and the upload service, gives the keys, sets the rules and does removals. So the provider with the role `host` is `Source Cooperative` with the page of the product as its `url`, as STAC says that the host is "the actual provider offering the data on their storage". Portolan words it another way, the organization that operates and maintains the copy and not the cloud vendor under it. Its checks ask only for one host, listed last, with a way to reach it, and they pass. A Thing at source.coop is then a mirror and needs a `source_url`, also when Walkthru.Earth is its owner. A bucket of the owner's own keeps the owner as host. The CoreS3 example changes. The boards take the host from their settings, so they need no new firmware. `npm run validate` does not ask for the name, since the two Things in the store name Walkthru.Earth as host until their settings change. See [Providers and mirrors](../PROFILE.md#providers-and-mirrors). | decided, needs new settings on two boards |
| OD-2026-12-28-2 | A board of a hosted Thing writes to the public store through a gateway that speaks S3, in place of a private intake. This changes H8 for hosted Things only. The gateway holds the key of the store, and each Thing has a key of its own that reaches only its own folders. An intake with a copy job was not taken, since only an intake for each Thing would keep them apart, and the copy adds a delay. The owner decision is in firmware issue [#333](https://github.com/walkthru-earth/opensensor-space-firmware/issues/333#issuecomment-8147335610) and the comparison in [#336](https://github.com/walkthru-earth/opensensor-space-firmware/issues/336). | decided, gateway not deployed |
| OD-2026-12-28-1 | A generic S3 target MAY give `public_endpoint`, the https address people read at. The owner wants one shared Source Cooperative product for the Things of all people, and a board of a hosted Thing uploads to a gateway that speaks S3, per OD-2026-12-28-2. Without the field the documents name the gateway. With it they name the public store and never the gateway. The name says whose address it is and sits beside `endpoint`. A second target kind for a gateway was not taken, since a board already uploads to a generic store. A public `region` was not taken, since one region can serve both and the region of Source Cooperative is known. With `https://data.source.coop` the documents equal those of a `sourcecoop` target for the same place, and a target with no `prefix` is refused, since the first segment is the product. The owner approved the field. The registry as the source of a hosted Thing is not named in that approval and stays an [open question](#open-questions). Until it is answered, PROFILE.md says that a hosted Thing with no page of its own links the registry, `https://registry.opensensor.space/#<uuid>`, as its source. A page for each Thing was not taken, since the registry page lists every Thing and needs only the UUID as the `id` of each row, a change of the registry. The address opens the top of the page until the page has that row, also for a Thing that is not listed yet. See [Public endpoint](../PROFILE.md#public-endpoint) and [Providers and mirrors](../PROFILE.md#providers-and-mirrors). | decided except the registry as source, needs firmware, app and registry changes |

## Owner decisions of 2026-12-22

| Id | Decision | Status |
| --- | --- | --- |
| OD-2026-12-22-2 | Store only what is necessary. The owner asked for it on 2026-12-22, with no backward compatibility, and the lead chose the lists after an independent review. A CoreS3 row goes from 81 to 38 columns, an e-paper row from 39 to 16 and a Waveshare V2 row from 88 to 50. A file gets about 40 percent smaller. A row keeps the time, the place, what the sensors measured and why a value is missing. The clock anchor, the sensor models and the board counters go once in the footer. One name has one meaning, type, unit and `field_id` on every board, in [registry/columns.json](../registry/columns.json), so PM2.5 is `pm25_ug_m3` everywhere and all boards fit one Iceberg table. The row key is Thing, `boot_id` and `sequence`. The ids start again, so older files do not go in the same Iceberg table. A sensor serial is published only when the owner entered it. The version stays v0.1.0 per OD-2026-12-17-2. Firmware decision record 0008 has the board side. See [Shared columns](../PROFILE.md#shared-columns). | decided, firmware built, not released |
| OD-2026-12-22-1 | File names are simple and predictable, and there is one name form. A file is `data_HHMM`, its UTC window start. The boot id, the row range and the counter are in the footer and the File Item. The owner fixed the window at 15 minutes on every board, with no setting for it, so the Item and the Collection do not repeat it. `_02` to `_99` name a further file of one window, because a Thing that restarts in a window has rows in two files, and a second file under the same name would be refused by a create only store and would overwrite the first in any other. A board that cannot prove which numbers are used takes a random one from 10 to 89. The Item `id` puts the UTC date before the file name, because `data_1300` comes back every day and STAC asks for an `id` that is unique in the Collection. Boards do not write a day index `_items.json`. The owner added on 2026-12-22 that nothing needs backward compatibility or a fallback, so names with a boot id, other window lengths and the Item form with the Collection as its `parent` are not valid. No code deletes or renames such files. The version stays v0.1.0 per OD-2026-12-17-2 until the next release. Firmware decision record 0007 has the board side. See [File names](../PROFILE.md#file-names). | decided, firmware built, not released |

## Owner decisions of 2026-12-17

| Id | Decision | Status |
| --- | --- | --- |
| OD-2026-12-17-2 | No v0.2.0 release for the Portolan File Item now. Under OD-2026-11-04-A the extension, profile, template and footer share one version, so a v0.2.0 would move `template_version` and the footer `version`, regenerate every firmware board template and move each board's template digest. The extension and profile URLs stay `/v0.1.0/`. A File Item has `../catalog.json` as its `parent` and a data asset `title` and `description`. This row also allowed an earlier form, which OD-2026-12-22-1 ended. The next minor bump ships with new firmware templates. | decided, partly replaced by OD-2026-12-22-1, ended by OD-2026-12-28-4 |
| OD-2026-12-17-1 | Upload is mandatory and works with any object storage, Amazon S3, S3 compatible stores on premises or in the cloud, Google Cloud Storage, Azure Blob Storage and Source Cooperative. What lands in the store is a ready to use STAC and Portolan catalog with complete metadata for people and AI agents. The board writes its Parquet files, File Items, Thing Collection and the Collection README.md and AGENTS.md. A catalog host tool writes the root Catalog, the year and month Catalogs, their README.md and AGENTS.md and the thumbnail. The Collection pins Portolan v0.3.0, the newest published schema. See [Portolan](../PROFILE.md#portolan). | decided, the version moved by OD-2026-12-28-4 |

## Owner decisions of 2026-11-17

| Id | Decision | Status |
| --- | --- | --- |
| OD-2026-11-17-1 | Display hints go into published metadata. A template and a Collection MAY carry column `title`, `description`, their `_i18n` maps, `opensensor:decimals`, `opensensor:group` and `opensensor:scale`, and a main metric `opensensor:primary`. A property registry keyed by `opensensor:property` URI gives labels, definitions, groups, decimals and default scales. Clients fall back to the registry, then to the column name. A user's own overrides stay in the app. This replaces the rule that the app profile never goes into published STAC. Mobile epic [opensensor-space-mobile#219](https://github.com/walkthru-earth/opensensor-space-mobile/issues/219). See [Display hints](../PROFILE.md#display-hints). | decided, the version moved by OD-2026-12-28-4 |

## Owner decisions of 2026-11-04

| Id | Decision | Status |
| --- | --- | --- |
| OD-2026-11-04-A | Version. The v0.1.0 release is cut again on 2026-11-04 and every `$id` stays `/v0.1.0/`. The Station pre-release tag of 2026-10-25 was replaced before any outside use. The extension, profile, template and footer share one version. While the version is 0.x a minor bump is breaking, and readers compare major and minor. Schema files of a published version are never edited in place. | decided |
| OD-2026-11-04-B | H3 resolution. Every published Thing uses resolution 8. A publisher never coarsens. `h3_resolution` is the resolution of the cell and is 8 in published data. | decided, the column `h3_resolution` ended by OD-2026-12-22-2 |
| OD-2026-11-04-C | Templates. `template.href` is any immutable URL, commit pinned or content addressed, whose bytes hash to `sha256`. The canonical publisher is the firmware repo at a full commit, `docs/shared/templates/<board>/<dict>.json`. A catalog MAY mirror templates at `templates/<board>/<template sha256>.json`. Readers MUST check the digest. The `templates/` folder in this repo holds example copies only. | decided |
| OD-2026-11-04-D | Writers. The board writes the File Item as a sidecar at file close, and the Thing Collection from its upload ledger and owner config. The catalog host writes the root Catalog and the optional `items.parquet`. The phone and an indexer transport and validate. They MAY rebuild, and the result MUST equal what the board wrote under the canonical form. The phone writes an Item only when it is the Thing. Firmware DR 0001 in opensensor-space-firmware pull request 137 records the same split. See [Writers](../PROFILE.md#writers). | decided |

## Bridge register

Rows 1 to 9 come from the bridge's open questions.
Of the later rows, ids that start with D come from its decisions and ids that start with Q from its questions.
Numbers the bridge never used, or used only for notes, are left out.

| Id | Topic | Status on 2026-11-04 |
| --- | --- | --- |
| Q1 | Who writes STAC for boards that upload directly | closed by D12, then superseded with D12 by OD-D |
| Q2 | Raw board files and derived day files under one prefix | closed by D13 |
| Q3 | Templates for old digests | closed by D9 |
| Q4 | One digest covering two LIVE key sets | closed by D5 and D9 |
| D5 | LIVE null rule. Every declared LIVE key is present, with a number or JSON null | decided |
| D6 | BLE prefix `OS-` and mDNS host `os-xxxx` on every board | decided |
| D7 | Per field LIVE precision, which moved `dict` | decided |
| D8 | Board neutral property ids. NERC P07 or CF first, else a walkthru-earth URN | decided |
| D9 | Legacy digests dropped. Only the current template per board is published | decided |
| D10 | Property URI rule in PROFILE | decided |
| D11 | App id `space.opensensor.app`, packages `space.opensensor.*` | decided |
| D12 | One footer reading indexer builds STAC, and neither phone nor board writes STAC | superseded by OD-D |
| D13 | Board files keep the Hive archive layout. Day compactions live under a separate prefix | decided, layout now `thing=` |
| D14 | The app does not read Parquet already on bench cards or phones | decided |
| D15 | Each coordinator merges its own pull requests after review and green gates | decided |
| D16 | Near real time. The upload unit is one closed file of at most 1 h | decided, Item shape revised by D33 |
| Q17 | `opensensor:aggregate` lacks counter `delta` and a circular mean | closed. Both are in the enum, issue #7 |
| Q18 | Spec example templates lagged the firmware property ids | closed. The examples now ship the firmware generated bytes unchanged |
| Q19 to Q24 | Firmware and mobile follow ups of the digest and footer round | closed in the bridge |
| D25 | Footer in the GeoParquet `geo` style, one `opensensor` key | decided |
| D26 | Owner go for firmware #86, #87 and #89 | decided |
| D27 | PROFILE still described day Items | closed by D33 |
| Q28 | Footer keys with no slot in the footer schema, such as the reconciliation anchors | open |
| Q29 | Derived day files cannot fill a valid footer | open |
| Q30 | Rebuilt partial files have no footer to carry over | open |
| Q31 | `geo` key option A or B | closed by D32 |
| Q32 | Res 8 for every Thing or only moving ones | closed by D34 |
| Q33 | `location_source` 3 for the phone now or later | closed by D31 |
| D31 | Station renamed Thing. Footer `thing.mobility` is required. Location source codes | decided |
| D32 | Native Parquet GEOMETRY column plus the `geo` key | decided |
| D33 | One Item per uploaded file, beside the file | decided |
| D34 | H3 resolution 8 for every Thing | decided, confirmed by OD-B |
| D35 | Three repo alignment at spec commit 4408c4e. Templates at `templates/<board>/<dict>.json` | decided, path rule refined by OD-C |
| D36 | Fresh field table baseline, no old support | decided, a second fresh baseline by OD-2026-12-22-2 |
| Q37 | Seven spec gaps from the firmware audit, stac issue #1 | open. Parts 1 to 6 answered in PROFILE, part 7 app warning pending owner |
| Q38 | Day compaction drops `geometry` and the `geo` key | open |
| Q39 | Res 7 in mobile store text against res 8 in the spec | closed by OD-B. Res 8 |
| D40 | Partition extension on the Thing Collection, spec commit 815fc45 | decided |
| Q41 | A file with no located row | closed. See the note below |
| Q42 | Firmware decision record 0001, option C indexer | superseded by OD-D |
| Q43 | `pms_status` class 6 `sleeping` | closed. On firmware main |
| Q44 | `shipped.lock` baseline rule | closed. In the firmware plugins README |

Notes on the questions.

- Q37. Parts 1 to 6 are answered in [PROFILE.md](../PROFILE.md).
  No location is null in all four location columns. `h3_resolution` is the cell resolution and is 8.
  The `geo` bbox is over cell centres. A moving Item has the union of its cells as geometry.
  A fixed Thing that moves starts a new file. Item links are relative.
  Part 7, whether the app warns when its phone fix is far from the configured cell, waits for the owner.
- Q41. A file with no located row gets no Item and adds nothing to the Collection extent.
  The board still uploads it with its footer, so the rows are kept and a reader that lists the partition finds them.
  Its `geo` key has no bbox. It never appears on a map.

## Timeline

- 2026-10-15 to 10-24. Firmware and mobile rounds on LIVE, digests, property ids and the board template.
- 2026-10-25. Draft profile v0.1.0 and the Station worked example. A pre-release tag was cut.
- 2026-10-26. Footer contract (D25), Thing and mobility (D31), native geometry (D32), one Item per file (D33), res 8 (D34).
- 2026-10-26. Spec aligned with firmware at 4408c4e (D35), fresh field ids, then the Partition extension at 815fc45 (D40).
- 2026-10-27. Firmware decision records 0001 and 0002 proposed. Waveshare moving Thing landed in firmware.
- 2026-10-28 to 11-03. No activity in any repo.
- 2026-11-04. Owner decisions A to D. Q37 parts 1 to 6 answered, canonical form added and v0.1.0 cut again.

## Rebuilt history

These rows were rebuilt from issues and decision records, not from the bridge. The wording is approximate.

| Id | Date | Decision | Status on 2026-11-04 |
| --- | --- | --- | --- |
| H1 | 10-16 | No backward compatibility | decided, restored on 10-26 |
| H2 | 10-16 | CC-BY-4.0 for own code and published data | decided |
| H3 | 10-17 | NowCast is the Today hero metric in the app | decided |
| H4 | 10-18 | Follow ups go as comments on existing issues, not new issues | decided |
| H5 | 10-19 | Lose at most one window on a fault | decided |
| H6 | 10-19 | `pms_status` 6 means sleeping | decided, see Q43 |
| H7 | 10-19 | Signing key in `secrets/.env`, signing is local only | decided |
| H8 | 10-19 | Boards get upload only credentials into a private intake product | decided, changed for hosted Things by OD-2026-12-28-2 |
| H9 | 10-26 | Firmware repo renamed to opensensor-space-firmware | decided |
| H10 | 10-26 | The spec is the contract. Firmware merges without waiting for mobile | decided |
| H11 | 10-26 | Plugins are manifest first | decided |
| H12 | 10-27 | Close the round, bench work folds into one firmware issue | decided |
| H13 | 10-27 | Plugin defaults, option A | decided |
| H14 | 10-27 | OTA and uploader land as software only, hardware steps wait | decided |
| H15 | 10-27 | Keep the AQCF config file magic | decided |
| H16 | 10-27 | Waveshare GNSS may drive a moving Thing | decided |
| H17 | 10-27 | Old archives were erased, no migration needed | decided |
| H18 | 10-09 | Mobile shell on Navigation 3, mobile ADR 0001 | decided, owner review pending |
| H19 | 10-27 | Health data stays out of the published contract | decided |
| DR0001 | 10-27 | Firmware record 0001, option C, the publish Action indexes STAC | superseded by OD-D. Firmware pull request 137 rewrites the record to match |
| DR0002 | 10-27 | Firmware record 0002, small board files and a cloud compactor on Iceberg v3 | open |

## Open questions

| Question | Source | Owner |
| --- | --- | --- |
| Whether and how a moving Thing can leave out a home area | OD-2027-01-01-1 | owner, then spec |
| Does a hosted Thing with no page of its own link the registry as its source | OD-2026-12-28-1 | owner |
| The phone as a template owner, with an optional `firmware` block in the template | stac issue #5 | spec |
| Where calibration offsets and `calibration_id` values live | stac issue #2 | spec |
| Derived aggregates and Discover products, their ids, layout and STAC | stac issue #6, DR0002 | owner, then spec |
| Recheck the `geo` version string when GeoParquet 2.0.0 is final | D32 | spec |
| Where `urn:walkthru-earth:property:` URIs resolve. Labels and definitions now live in [registry/properties.json](../registry/properties.json) | D8, D10, OD-2026-11-17-1 | owner |
| A CO2 scale and its source. The registry gives CO2 no scale until one is chosen | OD-2026-11-17-1 | owner |
| The CrowPanel screen colours PM2.5 with US EPA AQI bands, while the spec and the app use WHO 2021 | OD-2026-11-17-1 | owner |
| Footer keys with no slot | Q28 | spec |
| Footer shape for derived day files | Q29 | spec |
| Footer for rebuilt partial files | Q30 | firmware, then spec |
| Geometry and the `geo` key in day files | Q38 | owner |
| Compactor host, public tier and partition grain | DR0002 | owner |
| Should the app warn when its phone fix is far from the configured cell | Q37 part 7 | owner |
| How the board learns of a file the phone uploaded after a BLE or LAN sync, so the Collection lists it | OD-D | firmware and mobile |
| Move the Portolan schema from v0.3.0 to v0.4.0 once portolan-sdi publishes it. The rules are the same | OD-2026-12-17-1 | spec |
| Whether the board should draw the thumbnail itself, so the Collection can carry its `file:size` and `file:checksum` | OD-2026-12-17-1 | firmware, then spec |
| Column `description` values for every template column, which Portolan asks for on the data pass | OD-2026-12-17-1 | firmware, then spec |
