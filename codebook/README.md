# Codebook: the ideas the readers look for

One versioned list of every label agents may use. Agents pick only from here; anything else is rejected by the verifier.

| File | Holds | Kind |
| --- | --- | --- |
| `themes.yaml` | 12 domains, 101 themes | What a passage means (Compassion, Cosmic order) |
| `topics.yaml` | 46 topics in 8 groups | What a passage is literally about (Fasting, Marriage) |
| `facets.yaml` | 7 closed value lists | Attributes such as speech act, force, stance |

**Status: settled for labelling with v0.8.0 (2026-12-25).** New ideas wait under `ideas:` in `versions.yaml`, so that each book is labelled once. The 72-theme, 46-topic list of v0.1.0 was the starting list. Every label now has a definition and include/exclude rules for review; 3 positive and 3 negative examples per label are added from the corpus before phase 0 closes.

## Versions, and what needs another look

`versions.yaml` lists what each version of the theme list added or changed. `labelled.yaml` says which version each book was labelled with, and by which models and card. From the two, `python -m pipeline.versions` works out what every book still needs checking for, and the website (`/wisdom/progress/tags`) and the vault mark each passage.

- **A new theme, or a changed rule:** raise `version` in `themes.yaml` and add the version to `versions.yaml`. Every older book is marked by itself.
- **A theme added only where the readers had suggested it:** list it under the book's `partly:`. The other passages stay marked.
- **A book read again for a theme:** list it under `checked:`. The mark goes.
- **A book labelled for the first time:** add it with the version used. The site refuses a labelled book that is missing.

Marking a book costs nothing and starts nothing. Reading it again is a separate decision.

## How labels change

1. Anyone proposes a label with the GitHub "Propose a label" issue form. The AI readers propose through a slot in their answers. Proposals wait under `ideas:`.
2. The maintainer decides on them together. The rule is that a label is seen in at least 20 sentences across 3 books and 2 traditions. Every exception so far is recorded with its reason in [decisions.md](../docs/decisions.md).
3. Approved labels get a version bump here, an entry in `versions.yaml` and a regression test before release.
4. At most 10 promotions per cycle.

Entry statuses: `core`, `candidate`, `retired`. Retired IDs are never reused.
