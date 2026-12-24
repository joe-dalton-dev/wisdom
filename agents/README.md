# Agent cards: the instructions for the AI readers

Every specialist is defined by exactly one card. Every call to it is assembled, by code, from three layers in this order:

1. `_base.md` — shared rules for all LLM agents (pinned version).
2. `<ID>.yaml` — the role card: task, inputs, output schema, codebook slice, fixed examples, model, settings.
3. Call data — the window and triage candidates. The only part that changes per call.

## Rules

- **Stateless:** each call starts fresh; no history, no memory between calls.
- **Deterministic assembly:** the same card and input produce a byte-identical prompt. Its SHA-256 is stored on every output.
- **Everything pinned:** model file hash (`models.lock`), server build, sampling settings, codebook and example versions.
- **Cards change only through the learning cycle:** new version, regression test, changelog entry, tagged release. A chunk never switches card versions partway.

## Cards

The labels on the website come from these cards:

| Card | Job | Version | Read by |
| --- | --- | --- | --- |
| `R2_themes.yaml` | Themes and topics | 0.3.0 | Two readers, Claude Opus 5.6 and Sonnet 5.6 |
| `R3_norms.yaml` | Rules: required, forbidden, allowed | 0.1.0 | The same two readers |
| `R5_voice.yaml` | Kind of speech, and social groups named | 0.2.0 | The same two readers |
| `J2_themes.yaml` | Settles differences on themes and topics | 0.3.0 | Judge, Claude Fable 5.2 |
| `J3_norms.yaml` | Settles differences on rules | 0.1.0 | Judge |
| `J5_voice.yaml` | Settles differences on voice | 0.2.0 | Judge |
| `T1_translate.yaml` | Our own close translation, with notes on doubt | 0.1.0 | Claude Opus 5.6 |

Earlier books were read with earlier versions of a card. `codebook/labelled.yaml` says which.

These are from the first pilot and the tests with local models:

| Card | Job | Version | Model |
| --- | --- | --- | --- |
| `S1_discourse.yaml` | Kind of speech, speaker | 0.2.1 | Claude Haiku 5.5 |
| `S2_theme_tagger.yaml` | Themes and topics | 0.4.0 | Claude Haiku 5.5 |
| `S3_norm_extractor.yaml` | Rules | 0.4.0 | Claude Haiku 5.5 |
| `S4_entities.yaml` | People and pronouns | 0.2.0 | Claude Haiku 5.5 |
| `A1_themes.yaml`, `A1_norms.yaml` | Settle differences in the reference set | 0.1.0 | Claude Opus 5.5 |

`local_rules.yaml` holds extra rules for local models. The cards for chapters, books and comparisons across traditions are not written yet. Run the cards with `python -m pipeline` (see [`pipeline/README.md`](../pipeline/README.md)).

The base prompt still calls the system Wisdom Graph, its name until December 2026. Changing it would change every request, so it waits for the next version of the base prompt.

`models.lock` pins API models by ID with their prices. For local models, the exact build is recorded with every label.
