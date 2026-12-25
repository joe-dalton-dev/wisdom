# Start here

First Scrolls reads religious and philosophical texts in their original languages, marks the ideas in each passage, and shows the words behind every finding. The [README](README.md) says what the project is for. This page says how to find your way and how to help.

## 1. How it works, in one minute

1. A program cuts the original text into verses or short passages. AI never does the cutting.
2. Two AI readers label every passage without seeing each other's answers. A third settles where they differ.
3. A program checks each answer: the label must exist, and the quoted words must really be in the text.
4. We compare the result with earlier scholars and indexes.
5. The website shows the original, the translations and the findings side by side.

The longer version is in [docs/architecture.md](docs/architecture.md).

## 2. Where everything lives

| What | Where |
| --- | --- |
| Programs, reader instructions, codebook, guides, [decisions](docs/decisions.md) | This repository. Anyone can read it. |
| Questions and discussion about the method | [GitHub Discussions](https://github.com/joe-dalton-dev/wisdom/discussions) |
| Ideas for a new theme, topic or tradition term | GitHub issue, "Propose a label" form |
| Texts, labels and results | Kept privately by the maintainer, never in this repository |
| The website | firstscrolls.com, not open to the public yet |

## 3. Ways to help

| Role | What you do | Today | Guide |
| --- | --- | --- | --- |
| Reviewer | Check translations and labels in a language or tradition you know | Say what you could cover, and comment on the definitions | [Reviewer guide](docs/guide-reviewer.md) |
| Developer | Improve the programs through pull requests | Open | [Developer guide](docs/guide-developer.md) |
| Labelling volunteer | Label part of a book on your own Claude plan and send us the result | Open | [Volunteer kit](kit/README.md) |
| Compute runner | Run books on your own graphics card | Not in use: the books so far were labelled with Claude | [Runner guide](docs/guide-runner.md) |
| Maintainer | Approves labels, instructions, spending and results | Joe | [Maintainer guide](docs/guide-maintainer.md) |

## 4. Rules for everyone

1. **Respect every tradition.** Talk about the wording, history or translation of a work, not about the people who live by it. This is no place to debate whose faith is right.
2. **Don't change the reader instructions or the codebook to fix one result.** Open an issue instead. Every book has to be read by rules that can be compared.
3. **Never post texts whose rights are unclear, and never commit texts, results or keys.**
4. **Name your source.** If a scholar or an older index supports your point, say which, with the place.
5. **Say what is uncertain.** Doubt is shown here, not hidden.
