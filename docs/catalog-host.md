# Run the catalog host job

Boards upload Parquet files, File Items and their Collection. They never read the store, so nothing links them together.
This job lists one store and writes the Catalogs that do. A reader with only HTTP GET then starts at `catalog.json` and
follows links to every linked Thing, its years, its months and its File Items.
[PROFILE.md](../PROFILE.md#catalog-host-documents) defines the documents.
The code is [scripts/catalog-host.mjs](../scripts/catalog-host.mjs).

## Run it

Install once with `npm ci`, on Node.js LTS. The store is the folder that holds the `thing=<uuid>/` folders.
On object storage it is the bucket and the `prefix` of the owner's upload target.
Use the prefix the Things really use, since each board links `../catalog.json` right above its own folder.

```bash
# A local folder. It prints the plan and writes nothing.
npm run --silent catalog -- ./my-store --host host.json

# The same, and now it writes.
npm run --silent catalog -- ./my-store --host host.json --write

# A public store, read with no credentials.
npm run --silent catalog -- s3://walkthru-earth/opensensor-space/dev/test2 --host fixtures/host.json \
  --endpoint https://data.source.coop --region us-west-2 --anonymous
```

| Option | Meaning |
| --- | --- |
| `--write` | Write the plan. Without it the job is a dry run |
| `--host <file>` | JSON with the `id`, `title` and `description` of a new root Catalog, as in [fixtures/host.json](../fixtures/host.json). An existing root keeps its own |
| `--endpoint <url>` | An S3 compatible store, addressed path style. Leave it out for Amazon S3 |
| `--region <name>` | The region, when the environment does not give one |
| `--anonymous` | Read a public store with no credentials. It cannot be used with `--write` |
| `--join` | Add the Thing links to a root Catalog this job did not create |
| `--drop <uuid>` | Take out the dead links of this Thing, see [Links that stay](#links-that-stay). It can be given more than once |

Credentials come only from the standard AWS provider chain, such as environment variables, a profile or a role.
There is no option for a key. The job needs to list the bucket, get objects and put objects. It needs no delete right.

| Exit code | Meaning |
| --- | --- |
| 0 | The plan was printed or written, and all is well |
| 1 | A failure. The run stopped |
| 2 | A usage error |
| 3 | The plan was printed or written, and the listing misses something that is published. Its link was kept |
| 4 | The plan was printed or written, and a Collection or a Thing Catalog is not valid. That Thing was not updated |

When both 3 and 4 apply, the code is 3. Each case prints a line that starts with `warning`.
A new Thing with no `collection.json` yet is a normal state. It prints a `note` and keeps the exit code 0.

## When to run it

Run it once an hour from one place, for example with cron, and also after an upload when the store sends events.
A board closes a file every 10 to 60 minutes, so an hourly run keeps the links at most about one hour behind the uploads.
Each run lists every object of each Thing, and a run with nothing new writes nothing.

Alert a person when the hourly run exits with 3 or 4, and with 1 as for any job. The job keeps a published link in both cases,
so the root can link a Collection that is gone, is not JSON or has no `license`. pystac 1.16.1 stops with an error at such a link,
and a reader then misses every Thing after it. The `warning` lines name the Thing.
Fix its Collection from the board, or take the Thing out with `--drop <uuid>`.
The code stays until one of them is done. Only a 3 from a listing that ended early goes away on the next full listing.

The `Catalog Dry Run` workflow of this repository runs the job by hand on a public store. It has no secret and cannot write.

## What it writes and what it leaves alone

- It writes `catalog.json`, `README.md` and `AGENTS.md` in the root and in each year and month folder, and no other name.
  It never writes a Parquet file, a File Item or a board's Collection and its pages.
- It never deletes.
- A file is written only when its bytes change. The same store gives the same bytes.
- Months are written first and the root Catalog last, so a stopped run leaves no dead link behind.
- On S3 each write is conditional, `If-Match` or `If-None-Match`. When another writer changed the file, the run stops with an error.
  Run it again. A store that ignores these headers has no such guard.
- In a local folder it does not write through a symlink and skips a Thing folder that is one.
- A File Item is a file named `data_HHMM.json` or `data_HHMM_02.json` and up in a day folder. Any other JSON there is ignored.
  It gets no `item` link and stays in the store.
  A month that was published with only such files keeps its link, and the run warns about it. To take it out, move the month
  folder with its `catalog.json` away by hand and run with `--drop <uuid>`.
- Run the job from the current version of this repository. An older copy does not know these names and leaves them out of
  the month Catalogs. The files stay in the store, and the next run of the current job links them again.
- It reads the names of the File Items and not their content. `npm run validate` checks an Item.
- It writes no `thumbnail.png` and no `items.parquet` yet.

## Links that stay

A listing can end early without an error. So a listing only ever adds links and never removes one.
When a Thing, a month or a File Item is linked in a published Catalog and the listing misses it, the job keeps the link,
prints a warning and exits with 3. It reads each `collection.json` and each Catalog directly, not by the listing,
so a Thing the listing misses still gets its update.

When the files are really gone, run the job once with `--drop <uuid>` for that Thing. It reads each target directly
and takes out only the links that lead nowhere. It also takes out the Thing itself when it has no valid Collection.
Other Things are not touched. A Thing with a valid Collection stays linked, so `--drop` cannot hide a live one.

## A root Catalog of someone else

The job knows its own root by the README.md beside it, which ends with the line the job writes or with its list of
Things without a Collection, and by a root that links only Things.
It leaves any other root alone and says so. The year and month Catalogs are still written.
With `--join` it adds and updates Thing links there, and raises `updated` when a Thing is newer. It never moves `updated` back.
Every other link and field stays, and so do the root README.md and AGENTS.md, whose author should name the Things.
If the other author also publishes that root from a tool, that tool must keep the Thing links, or each run undoes the other.

## A Thing without a Collection

A new Thing whose `collection.json` is missing or not valid gets no link and no year or month Catalogs.
The root README.md names it under `Things without a Collection`, and the job prints the reason on every run.
A bad Collection never stops the other Things.
A Thing that is already published keeps its link, see [Links that stay](#links-that-stay).
It is linked on the first run after its board uploads a valid Collection.

The other way was a Catalog for that Thing written by the host. We did not choose it.
A board skips its Collection when the owner has not given the details that credit the data. The File Items carry no license
and no units, so a link would offer data that nobody has said how to use. The Items and the year Catalogs would also still
point at the missing `collection.json`.

## Test it

- `npm run check-catalog` runs the job on a local folder. It is part of `npm test`.
- `npm run check-catalog-s3` starts [moto](https://github.com/getmoto/moto), a local S3 server, runs the job on it and reads
  the result with pystac over HTTP. It needs [uv](https://docs.astral.sh/uv/).
