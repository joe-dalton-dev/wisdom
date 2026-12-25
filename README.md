# First Scrolls

**Read what was actually written.**

For thousands of years, people have written down how to live, what to believe and how to face death. Most of us only ever meet those words in someone else's translation.

First Scrolls goes back to the originals. We put the original text beside plain English, show where the meaning is in doubt, and trace the ideas that run from one tradition to another. AI does the first reading, and we show how sure it is.

Our goal is to bring humanity's wisdom together in one free library, where anyone can read it, search it and follow every idea back to its source.

This repository holds the method: the programs, the instructions for the AI readers, and the list of ideas they look for. The website will be at firstscrolls.com. It is not open to the public yet.

## Look inside

| You want to see | Go to |
| --- | --- |
| The **programs** that prepare the texts, run the readers and build the website | [`pipeline/`](pipeline/README.md) and [`site/`](site/README.md) |
| The **instructions for the AI readers**, word for word | [`agents/`](agents/README.md) |
| The **list of ideas** they look for: 101 themes and 46 topics, each with its definition | [`codebook/`](codebook/README.md) |
| How a book is read, step by step | [docs/architecture.md](docs/architecture.md) |
| Whose texts and data we build on, and their licences | [docs/sources.md](docs/sources.md) |
| Every decision, with its date and reason | [docs/decisions.md](docs/decisions.md) |

## What we hold ourselves to

1. **The original comes first.** Every text is analysed in the language it was written in. Where we have made our own close translation, it stands between the original and a published one, with notes on what is uncertain.
2. **Every finding shows its evidence.** A finding quotes the words it rests on, so you can judge for yourself.
3. **We show how sure the AI is.** Two AI readers work apart and a third settles where they differ. Confidence shows how far they agreed. It doesn't show whether scholars would agree.
4. **AI work is marked as AI work.** That includes our own translations, until a named person has checked them.
5. **We compare with people who did this before us.** For each book we look for earlier scholars, critics and indexes that covered the same ground, and compare our labels with theirs.
6. **Every source gets credit.** Each text on the site is listed with its maker, its licence and a link. What we don't know is marked as unknown.
7. **Funders get credit, but no say in the findings.** They don't choose, change or preview what we find. Every tradition gets the same method.

## Respect for every tradition

First Scrolls studies texts, not people. We don't judge anyone's beliefs or criticize anyone's faith. Where we are critical, it is about a specific work: its wording, its history or its translation.

We do this to help people understand one another and see what they share. Traditions differ, and some practices conflict. Unless a practice is illegal, we ask everyone here to treat it with respect.

## Where it stands

As of 24 December 2026, 32 books are labelled:

- the 27 books of the New Testament, from the Greek
- the *Enchiridion* of Epictetus and the *Meditations* of Marcus Aurelius, from the Greek
- Seneca's *On Providence*, *On the Shortness of Life* and *On the Happy Life*, from the Latin

The Gospel of John and the *Enchiridion* also have our own close translation, made with AI and not yet checked by a person. Thousands more texts are waiting. [`codebook/labelled.yaml`](codebook/labelled.yaml) records which version of the theme list each book was read with, and what still needs another look.

## Help

- **You read an old language, or know one of these traditions well:** see the [reviewer guide](docs/guide-reviewer.md).
- **You write code:** see the [developer guide](docs/guide-developer.md).
- **You have a paid Claude plan:** label part of a book with the [volunteer kit](kit/README.md).
- **You want to pay for a book:** donations are not open yet. The website will list what each book costs.

New here? Start with [START-HERE.md](START-HERE.md).

## Licence

- **The method** (code, instructions, codebook, schemas and docs) is under the [Apache License 2.0](LICENSE).
- **The texts, labels and findings** are not in this repository, and that licence does not cover them. Being able to read them on the website gives no right to copy the data.
- **Our translations of share-alike texts** carry the licence of their source. Our *Enchiridion* is under CC BY-SA 4.0, because the Greek it was made from is.

First Scrolls is a non-commercial project by [Joe Dalton](https://joedalton.us/). It was called Wisdom Graph until December 2026, and some files still use that name.
