# Developer guide

You improve the programs that read the texts and show the findings. Read [architecture.md](architecture.md) first. Open an issue before starting anything substantial, so that the maintainer can say yes before you spend time on it.

## Ground rules

1. **Text is split by deterministic code, never by an agent.** Agents only analyse.
2. **Agents are stateless.** Every call is assembled from the agent card and the call data, nothing else.
3. **No counts from LLMs.** Distributions, shares and rankings are computed in code.
4. **Every output names its versions:** card version, prompt hash, model hash, codebook version.
5. **Every job is resumable and idempotent.** A job key is the hash of input text plus card version. Done jobs are skipped.
6. **The original stays as it is.** Findings quote the original's words exactly, and a program checks them. Misprints of a digital copy are corrected only through a list in the config.
7. **Pages fill themselves.** The website has one template for every book. A new book needs data and settings, never code of its own.
8. **Spending is capped.** Any command that costs money has a limit and an `estimate` that costs nothing.

## Repository layout

| Path | Contents |
| --- | --- |
| `pipeline/` | Python programs: cut, label, check, compare versions, build the website's data ([README](../pipeline/README.md)) |
| `agents/` | The instructions for the AI readers, one card each, and `models.lock` |
| `codebook/` | Themes, topics, facets, their versions, and which book was read with which |
| `schemas/` | JSON Schemas for every reader's output |
| `site/` | The website: a Cloudflare Worker that serves plain HTML from D1 databases ([README](../site/README.md)) |
| `config/` | Example configuration, sources of commentary and lists of recordings; real configuration is gitignored |
| `tests/`, `site/test/` | Tests; they need no API key and no texts |
| `project/` | The November task list and the split of the reference set |
| `chunks/` | Claims for compute runners (not in use) |
| `docs/` | Method, sources, decisions, guides |
| `.github/` | Issue forms, PR template, CI |

## Stack

Python 3.11 with the Anthropic SDK, YAML and JSON Schema files, and SQLite for the ledger and the results. Ollama serves the local models. The website is plain JavaScript on Cloudflare Workers and D1.

## Tests

```
python -m pip install -r requirements.txt
python tools/validate_repo.py
python -m unittest discover tests
cd site && npm install && npm test
```

## Workflow

1. Pick an issue, or open one describing the change.
2. Branch from `main`: `feat/<short-name>` or `fix/<short-name>`.
3. Keep PRs small: one component or one card change.
4. Fill in the PR template. CI must pass.
5. Changes to `agents/` or `codebook/` need a regression report attached (frozen test set; no label's F1 down more than 0.02).
6. The maintainer reviews and merges.

## Never commit

Texts, model files, results, API keys, email addresses, prices of single books, and your own `config/*.yaml`. `.gitignore` covers the usual paths; check before pushing.
