# Maintainer guide

> **What applies today (December 2026).** The rules in the next section are in use. The routines, Drive folders and review tool after it were planned in November for a larger team, and most are not running yet.

## Before and after each book

1. **Original first.** Find the text in its own language, from an edition whose rights are known. Keep the source, link, licence and hash.
2. **Settle the theme list first.** Each book is labelled once. New ideas wait in `codebook/versions.yaml`.
3. **Look for earlier work.** Find scholars, critics or indexes that already analysed the text, and prepare the comparison before the run.
4. **Estimate, then decide.** Run the free `estimate`. Each new batch of labelling needs the maintainer's yes, with a spending cap.
5. **Record it.** Add the book to `codebook/labelled.yaml` with the theme list version, method and date. The website refuses a labelled book that is missing there.
6. **Compare and correct.** Score the labels against the earlier work. Corrections go in `corrections.jsonl`, with who, when and why.
7. **Credit it.** Give every text, translation and data set its maker, licence and link, or mark them unknown.
8. **Open it separately.** A new book starts out visible to testers only.

Parts of a book that volunteers send in: see "For the maintainer" in the [volunteer kit](../kit/README.md).

Funders get credit, but no say in the findings. They don't choose, change or preview what we find.

The maintainer (Joseph) is the final approver for labels, agent cards, releases and accepted results, and the only person holding the Claude API key.

## Routines

| When | Task | Time |
| --- | --- | --- |
| Every morning | Read the daily report in Drive `04 Reports`; act on anything under "Needs you" | 5 min |
| As results arrive | Check CI on "Submit results" issues; move passing bundles from `incoming` to `accepted` | 5 min per bundle |
| After each tier | Learning cycle: review the packet in `05 Review packets`, approve or reject, merge, tag a release | 30–60 min |
| Weekly | Check Claude spend against the €50 cap; check the monitoring sample; update the checklist | 15 min |
| Monthly | Back up the ledger and `03 Outputs/accepted`; review access lists | 15 min |

## Approving a new label

Approve only if all of these hold:

1. Seen in at least 20 sentences across 3 books and 2 traditions.
2. Not a near-duplicate of an existing label.
3. A clear one-line definition and 3 positive plus 3 negative examples exist.
4. No more than 10 promotions in this cycle.

## Accepting results

A bundle is accepted when CI passes (schema, hashes, verbatim spans), its card version is a tagged release, and its verifier failure rate is under 1%. About 5–10% of chunks are assigned to two runners; compare those before accepting either.

## Corpus upload (phase 0)

1. Upload `SacredTexts/corpus-books` public-domain files to `02 Corpus/public-domain`, one folder per tradition, using the Google Drive desktop app.
2. Put non-public-domain editions in `02 Corpus/restricted (do not share)`.
3. Build the manifest on your PC and upload it to `02 Corpus/manifests`:
   `python tools/make_manifest.py build <folder with the texts> books_manifest.csv`
   Runners check their download with `python tools/make_manifest.py check <their copy> books_manifest.csv`.
4. Later, add one zip per tier so runners download one file instead of hundreds.

## Argilla on your PC (review tool)

Argilla runs locally in Docker, so review data never leaves your machine. It needs no GPU; reviewing happens in the daytime while the GPU runs at night.

### Install (about 30 minutes, once)

1. Install Docker Desktop for Windows with the WSL2 backend. In Settings → Resources, give it at least 4 GB of memory (Elasticsearch needs it).
2. Make a folder, for example `C:\argilla`, and open a terminal there.
3. Download the official compose file:
   `curl https://raw.githubusercontent.com/argilla-io/argilla/main/examples/deployments/docker/docker-compose.yaml -o docker-compose.yaml`
4. Open `docker-compose.yaml` and replace the default owner username, password and API key with your own. Keep the API key in your password manager; scripts use it to load data.
5. Start it: `docker compose up -d`. First start takes a few minutes while Elasticsearch and PostgreSQL initialise.
6. Open http://localhost:6900 and sign in with your new credentials.

### Day to day

| Task | Command or step |
| --- | --- |
| Start | `docker compose up -d` in `C:\argilla` |
| Stop | `docker compose stop` |
| Check it's healthy | `docker compose ps`; logs with `docker compose logs -f` |
| Never run | `docker compose down -v` (the `-v` deletes every dataset and review) |

### Backups

Export every dataset weekly to Drive `03 Outputs (private)/argilla-backups/` with the Argilla Python SDK (`tools/argilla_backup.py`, *planned*). Until that script exists, export from the dataset's settings page before and after every review session.

### Giving reviewers access (when they join)

1. Install Tailscale on your PC and invite the reviewer to your Tailscale network. Never forward port 6900 on your router.
2. Create an Argilla user for them with the annotator role, in their own workspace.
3. They open `http://<your-pc-name>:6900` while your PC is on.
4. If reviewers need access while your PC is off, move Argilla to a small EU cloud server: export, set up there, re-import.

## Access

Share the Drive folder (still named Wisdom Graph) per the table in [team.md](team.md). Never share `restricted (do not share)`. Remove access when someone leaves.
