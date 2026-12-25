# The volunteer kit: label part of a book with your own Claude

Reading a book the way First Scrolls does takes thousands of requests to Claude. With this kit you can take on a part of a book, about 50 passages, on your own Claude plan. No money changes hands: you use what your plan includes, and send us the result.

The kit downloads the text, asks Claude the same questions we ask, checks every answer, and writes one file for you to send.

## What you need

- A paid Claude plan that includes Claude Opus, Sonnet and Fable. The practice run below shows whether yours does.
- [Claude Code](https://code.claude.com), installed and signed in with your own account. It must be version 2.1.290 or newer: `claude --version` shows yours, and `claude update` brings the newest. On Windows, use the Windows installer, not npm.
- [Python](https://www.python.org/downloads/) 3.11 or newer, and Git.

You don't have to read Greek. If you do, the [reviewer guide](../docs/guide-reviewer.md) has work that only you can do.

## Set up, once

```
git clone https://github.com/joe-dalton-dev/wisdom
cd wisdom
python -m pip install pyyaml
python -m pipeline.kit run enchiridion 1 --name "Your name"
```

The last line is the practice run: nine passages of the *Enchiridion*, which we have labelled already. There is nothing to send. If it ends with "Done", everything works.

## Label a part

1. **See what is open:** `python -m pipeline.kit books`
2. **Pick a part nobody has.** Look through the [claimed parts](https://github.com/joe-dalton-dev/wisdom/issues?q=is%3Aissue+%22%5Bpart%5D%22), open and closed, then open an issue with the "Claim a part" form. You don't need to wait for an answer.
3. **Get the newest version:** `git pull`
4. **Run it:** `python -m pipeline.kit run discourses 7 --name "Your name"`. The name is the one we may credit. Write `Anonymous` if you prefer.
5. **Send the file.** The last lines say where it is. Attach it to an email to hello@firstscrolls.com. Please don't post it on GitHub.

A part takes 60 requests, and up to 30 more where the two readers differ. They run one after another. In our test each took about nine seconds, so a part should take 10 to 15 minutes. We don't know yet how much of a plan's limit that uses. You can stop with Ctrl+C at any time. If you reach your plan's limit, the kit stops by itself. The same command goes on where it stopped, also days later.

## What the kit does on your computer

- It starts the Claude Code program you installed, once per request, with our instructions, no tools and none of your settings. It never sees your password or sign-in.
- If you have an Anthropic API key set, the kit ignores it, so that nothing is billed to it.
- It writes only to the folder `data/kit` inside `wisdom`. Delete that folder when you are finished.
- The file you send holds the labels, the book and part, the date and the name you gave. Nothing else.

## Rules

1. **Use your own account.** Don't share it, and don't label on behalf of someone else. Anthropic's [terms](https://www.anthropic.com/legal/consumer-terms) apply to you, including their rules on age and country.
2. **Don't change the file, the instructions or the theme list.** We need every part to be read in the same way. If a label looks wrong to you, say so in the email.
3. **The labels are for First Scrolls.** By sending the file you let us use, change and show them. Please don't publish them or use them elsewhere.
4. **The labels are not used to train an AI model.** Anthropic's terms for personal plans don't allow that.

## What happens to your file

A program checks that every passage is answered, every theme is on our list and every quote stands in the text. Then we read a random sample, and may label a few passages again to compare. Only after that does a part count. If we can't use it, we tell you why.

## Texts and credits

The texts are not in this repository. The kit downloads them from the source named in [`books.yaml`](books.yaml).

| Book | Source | Licence |
| --- | --- | --- |
| *Discourses* and *Enchiridion* of Epictetus, Greek | Edited by Heinrich Schenkl, 1916. Digital text by the [Perseus Digital Library](https://www.perseus.tufts.edu/), from [its repository](https://github.com/PerseusDL/canonical-greekLit) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |

We corrected eleven slips in the digital copy of the *Discourses*, listed in `books.yaml`.

---

## For the maintainer

Everything that arrives is a stranger's file, so nothing in it is trusted. The kit works out the final labels again from the readers' and the judge's answers.

```
python -m pipeline.kit check FILE      # the form, and ten random passages to read. Stores nothing.
python -m pipeline.kit recheck FILE    # labels ten passages again on your own plan (12 requests) and compares. Stores nothing.
python -m pipeline.kit accept FILE     # adds the part to data/kit/accepted
python -m pipeline.kit progress discourses
```

- `check` proves the form, not the quality. A made-up file with real quotes would pass it. That is what the sample and `recheck` are for.
- Save the attachment first. Don't open it in a browser, and don't run anything that comes with it.
- When all parts of a book are in, `data/kit/accepted` has the same layout as our own runs. Record the book in `codebook/labelled.yaml` with a method of its own, so that it stays clear who ran it.
- Labels from volunteers carry `"training": false`. Leave them out when training a model.

**To add a book**, put it in `books.yaml`: a source pinned by commit and hash, a licence that lets anyone download and use the text, and the clear slips of the digital copy. Decide before the first part goes out, because the text, the cards and the theme list can't change while parts are out: a file made with other instructions is refused.
