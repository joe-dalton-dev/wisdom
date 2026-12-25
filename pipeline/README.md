# Pipeline

The programs that cut, label, check and publish the texts. [docs/architecture.md](../docs/architecture.md) explains the method. The labels on the website are made by `panel.py`: two Claude readers and a judge, described under [Local models](#local-models-the-gospel-of-john-in-greek), where it started. The [volunteer kit](../kit/README.md) runs the same method on a volunteer's own Claude plan (`kit.py`). The first part of this page is the November pilot, which still runs.

# The first pilot

Runs the level 1 agents (S1–S4) on Claude Haiku 5.5 over the 6 pilot books. Text is split by code; Claude only labels; every reply is checked by the V1 verifier before it is saved.

| Module | Does |
| --- | --- |
| `split.py` | Book files → chapters → paragraphs → sentences (stable IDs) → windows of 5 targets with 4 before / 2 after as context. Removes editor's notes in `[brackets]`, page markers and running heads. |
| `assemble.py` | Builds each request from `agents/_base.md` + the agent card + the codebook. The system prompt is the same for every call of an agent, so it is cached. Same card + same window → same hash. |
| `verify.py` | V1: reply parses, one record per target, no records for context, labels exist in the codebook, spans are really in the text, numbers in range. |
| `ledger.py` | SQLite job ledger. A job is keyed by card + window text, so re-running skips finished work and retries only failed or partial windows (max 3 attempts). |
| `runner.py` | Sends windows (sync or Message Batches), applies the spend cap, writes outputs. |
| `report.py` | One `report.csv` per book: every sentence with its labels, for Excel. |

## Setup (once)

```
python -m pip install -r requirements.txt
copy config\pilot.example.yaml config\pilot.yaml
```
Check `corpus_root` in `config/pilot.yaml` points at your local `corpus-clean`. `ANTHROPIC_API_KEY` must be set (P2-10).

## Run

```
python -m pipeline split                                   # no API calls; prints sentence counts
python -m pipeline estimate                                # calls and expected cost for everything pending
python -m pipeline run --book daodejing --agent S2 --limit 10 --mode sync   # smoke test, under 1 cent
python -m pipeline report --book daodejing                 # writes data/pilot/daodejing/report.csv
```

Full pilot (all 6 books, all 4 agents, about $1 in batch mode):
```
python -m pipeline run --mode batch --wait
python -m pipeline report
```

- `--mode batch` is half price; results usually come back within an hour, at most 24 h. Without `--wait`, run `python -m pipeline collect` later. Ctrl+C is safe; nothing finished is redone.
- `--mode sync` is full price but returns in minutes. Use it for small tests.
- `--max-usd` (default 2.00) is a hard stop on total recorded spend. The Console's $20 workspace limit is the second line of defence.
- `python -m pipeline status` shows windows done, rejected and spend per book and agent.

## Gold set (silver standard)

Opus 5.5 and Sonnet 5.5 label 50 windows per book with S2 and S3; Opus adjudicates where they disagree. Everything goes to `data/pilot/gold/` with its own ledger; spend counts toward the same cap.

```
python -m pipeline gold-select
python -m pipeline gold-label --mode batch --wait --max-usd 19
python -m pipeline gold-adjudicate --mode batch --wait --max-usd 19
python -m pipeline gold-finalize
python -m pipeline gold-sample        # 50 items in data/pilot/gold/sanity_sample.csv for a quick check
python -m pipeline score              # Haiku's S2 and S3 against the gold set
```

Improving the cards without fooling ourselves:

```
python -m pipeline gold-split                                  # once; frozen in project/gold_split.json
python -m pipeline score --split dev                           # look at errors on dev only
python -m pipeline gold-haiku --mode batch --wait --max-usd 12 # current cards on the 102 test windows
python -m pipeline score --split test --source pilot           # old cards (pilot outputs)
python -m pipeline score --split test --source gold            # new cards
```

## Outputs (in `data/pilot/<book>/`, never committed)

| File | Holds |
| --- | --- |
| `sentences.jsonl`, `paragraphs.jsonl`, `chapters.jsonl` | The split text with IDs |
| `out_S1.jsonl` … `out_S4.jsonl` | Accepted records, each with provenance: card, codebook, model, prompt hash, message and batch IDs |
| `rejects_S*.jsonl` | Records the verifier refused, with the reason (review these to improve the cards) |
| `report.csv` | Everything joined per sentence |

## Tests

```
python -m unittest tests.test_pipeline
```
Uses a fake Claude client; needs no API key or corpus.

## Not built yet

T1/T2 (embeddings, triage), V2 judge, Gemma 4 for the bake-off, levels 2–4.

# Local models: the Gospel of John in Greek

`python -m pipeline.local` labels New Testament books in Greek with models served by Ollama. It reuses the agent cards, codebook, verifier and ledger above.

| Module | Does |
| --- | --- |
| `greek.py` | Downloads the pinned Greek text, cuts it into verses, lines up ASV, KJV and WEB, adds lemmas |
| `ollama.py` | Talks to Ollama. Sets the context size, refuses to cut long prompts, tightens the output schema per window |
| `openrouter.py` | Scores larger open models rented online, before buying hardware for them. Own $1 cap; needs `OPENROUTER_API_KEY` |
| `published.py` | Speakers and people from published data (Clear Bible, MACULA Greek; both CC BY 4.0). No model |
| `panel.py` | Two Claude readers and a judge: the most accurate labels. Own ledger; trial $4 cap, whole book $25 cap |
| `merge.py` | Joins all labels per verse and works out confidence from the second model |
| `export.py`, `vault.py` | Write `results.sqlite` and the Obsidian vault |
| `site.py` | Builds the website's graph from `results.sqlite`; see `site/README.md` |

```
copy config\john.example.yaml config\john.yaml      # PowerShell: Copy-Item
python -m pipeline.local split
python -m pipeline.local doctor                      # each model: installed, on the GPU, format kept, full prompt read
python -m pipeline.local reference                   # Claude reference set; asks before spending; $2 cap
python -m pipeline.local compare                     # scores every model, Greek alone and Greek + English
python -m pipeline.local errors --model gemma4:12b     # where a model goes wrong (dev part only)
# put the winner and runner-up into config\john.yaml
python -m pipeline.local run --chapter 3
python -m pipeline.local run --second --chapter 3
python -m pipeline.local publish                     # results.sqlite and the vault
```

The most accurate method uses Claude and costs money. Its labels replace those of the local models:

```
python -m pipeline.local trial                       # on the reference windows; compares reader agreement with before
python -m pipeline.local sample                      # read the trial's answers side by side
python -m pipeline.local panel                       # the whole book; refuses to start unless the trial passed
```

Names such as `gemma4:12b+think` in `agents/models.lock` are recipes: the same model with the extra rules in `agents/local_rules.yaml`, with or without reasoning.

Every command can be stopped with Ctrl+C and run again; finished work is kept. The vault script only touches files it wrote itself.

Tests: `python -m unittest tests.test_local` (stand-in Ollama server; no GPU, API key or corpus needed).

## Our own translation

`python -m pipeline.translate estimate|draft|check|status|export --chapters 2-21 --max-usd N` translates John from the Greek with
the card `agents/T1_translate.yaml`, by batch. `draft` and `check` cost money and need the maintainer's yes. Everything sent and
received stays in `data/translate/` (gitignored). `export` writes the file that `pipeline/readings.py` checks and the site shows.
