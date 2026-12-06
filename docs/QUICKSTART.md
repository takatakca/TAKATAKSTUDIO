# Run TAKATAKSTUDIO

Requires Python 3.10 or newer and a PostgreSQL server (16 recommended). No third-party Python packages are required: the engine has its own small PostgreSQL client (`engine/pg.py`).

```sh
STUDIO_DATABASE_URL=postgres://studio:password@127.0.0.1:5432/takatakstudio python3 server.py
```

Open http://127.0.0.1:8787 on the same computer. This first version intentionally binds to loopback; it is not yet an online Android-accessible deployment.

1. Create a production with a title, brief, language and intended audience.
2. The engine creates independent video, book and music jobs in one transaction.
3. Define Macyna, Mariella and Matthys under Characters; unknown attributes start blank.
4. Enter a script, manuscript or lyrics and save it.
5. Request editorial review, then approve after reviewing. Editing clears approval.
6. Set a target date to add the track to the planning calendar.
7. Export a production request pack as JSON for provider handoff.

“Check generation readiness” records the current missing-provider blocker. It does not call an AI provider, incur a charge or produce assets. Approval is approval of a text draft only. The calendar does not schedule a YouTube upload. Connections are status information rather than working OAuth buttons.

## Persistence

Since 2026-12-05 the records live in **PostgreSQL** (owner rule: PostgreSQL self-hosted on Coolify only, never MongoDB; SQLite was replaced). `STUDIO_DATABASE_URL` is required (`postgres://user:password@host:5432/database`, `?sslmode=require` supported); `STUDIO_PORT` changes the port. The schema is versioned (`schema_migrations`) and applied at start under an advisory lock. Back up with `pg_dump`.

An old local SQLite file can be copied once (refused if PostgreSQL already holds projects; the file is opened read-only):

```sh
STUDIO_DATABASE_URL=postgres://... python3 -m engine.import_sqlite data/studio.sqlite3
```

## Verify

```sh
TEST_DATABASE_URL=postgres://user:password@127.0.0.1:5432/takatakstudio_test python3 -m unittest discover -s tests -v
```

Tests run on a real PostgreSQL (one schema per test, dropped afterwards) and an ephemeral loopback HTTP server. They do not contact external providers. Without `TEST_DATABASE_URL` they fail at once instead of passing on a fake.

## Next implementation milestones

- Production identity and access controls, durable object storage and deployment.
- Character revisions pinned to jobs; track dependencies and immutable asset records.
- Provider interface with idempotency, bounded retries, job leasing/recovery and cost limits.
- Real generation and rendering: script/image/narration/music adapters, video worker, print-ready layout.
- Authorized YouTube OAuth and upload receipts with reconciliation after timeout.
- Book export proofs and KDP submission workflow.

Signed: STUDIO-ENGINE — Codex, 2026-11-05.

## V1 creative-brief exchange

The local dashboard can import a V1 Studio JSON pack. An import creates a new project and queued video/book/music jobs; it never imports approval or publication state. Character snapshots are pinned per project. Export the creative request pack back into the reviewed V1 Studio page to request text drafts through TAK-TAK. V1 bounds are stricter (brief 1000 chars; profiles 250 each; en/fr); larger local packs require editing. No continuous server connection has been enabled.
