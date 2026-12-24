# How a book is read

Programs do the cutting, counting and checking. AI does the reading. Every answer is checked before it is stored.

## The steps

| Step | What happens | Where |
| --- | --- | --- |
| 1. Find the original | The text in the language it was written in, from an edition whose rights are known. The copy is pinned by hash, so it can't change unnoticed. | `config/*.example.yaml` |
| 2. Cut it | A program cuts the text into verses, or into passages that keep their scholarly reference. | `pipeline/greek.py`, `pipeline/edition.py` |
| 3. Read it twice | Claude Opus and Claude Sonnet label every passage, without seeing each other's answers. | `pipeline/panel.py`, cards `R2`, `R3`, `R5` |
| 4. Settle differences | Where the two differ, Claude Fable reads the passage and both answers, not knowing whose is whose, and decides. | Cards `J2`, `J3`, `J5` |
| 5. Check every answer | Labels must be in the codebook, and quoted words must stand in the text. Anything else is refused. | `pipeline/verify.py` |
| 6. Compare with scholars | The labels are held against earlier work on the same text, such as Nave's and Torrey's topic indexes for the Bible. Where they differ, we ask whether our label or our rule is wrong. | [decisions.md](decisions.md) |
| 7. Correct | Corrections are kept apart from the readers' answers, each with who, when and why. | `corrections.jsonl`, private |
| 8. Show it | The website fills the same page for every book from a database. | [`site/`](../site/README.md) |

## What is recorded for each passage

| Kind | Example | Card |
| --- | --- | --- |
| Themes: what it means | Compassion, Cosmic order | `R2`, `J2` |
| Topics: what it is literally about | Fasting, Marriage | `R2`, `J2` |
| Rules: what it requires, forbids or allows | "Love one another" | `R3`, `J3` |
| Voice: how it is said, and which social groups it names | A command, a teaching, a story; rulers, priests | `R5`, `J5` |

In the New Testament, speakers and people come from published data (see [sources.md](sources.md)), not from AI.

## Confidence

| Level | Means |
| --- | --- |
| High | Both readers gave the label |
| Medium | One reader gave it, and the judge kept it |
| Low | The judge found that the text supports two readings about equally well |

Confidence measures agreement between AI models from one company. It is not scholarly truth, and models that share a blind spot will agree on a mistake. That is why step 6 exists, and why every finding shows its words.

## The page every book gets

1. The original.
2. Our own close translation, marked as made by AI until a named person has checked it. Where there is none yet, a published word-for-word English stands in if one exists, marked as not ours.
3. A published translation.
4. Below: word by word, notes on doubtful wording, the findings, older commentary, linked passages and maps.

A part that a book lacks is left out. A new book needs data and settings, not a page of its own.

## The theme list and its versions

The themes, topics and other lists live in [`codebook/`](../codebook/README.md). The list has a version, and every book records the version it was read with. When a theme is added, older books are marked by themselves as needing another look. Marking costs nothing; reading a book again is a separate decision. The list was settled on 24 December 2026, so that each book is labelled once.

## Passages in context

The readers see neighbouring sentences or verses around the ones they label, but label only the targets. These windows stop at chapter boundaries, and every passage is labelled exactly once.

## Not built yet

The plan has four levels. Only the first is in use.

| Level | Unit | Status |
| --- | --- | --- |
| 1 | Verse, sentence or passage | In use |
| 2 | Chapter: a short summary whose every claim cites passages | Planned |
| 3 | Book: its position on each theme | Planned |
| 4 | Across traditions: parallels and contrasts, with copying and translation filtered out | Planned. The website already compares how often each theme appears in each book. |

## Earlier setups

The first pilot (November 2026) labelled six books sentence by sentence with Claude Haiku and the cards `S1` to `S4`. Local models were tried on John through Ollama. Both still run and are described in [`pipeline/README.md`](../pipeline/README.md). The labels on the website come from the two readers and the judge.
