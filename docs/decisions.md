# Decisions

A record of decisions that shape the system. Change one only by adding a new dated entry below it, never by editing the old one.

## 2026-11-22 · Phase 0 decisions (maintainer)

| # | Decision | Answer |
| --- | --- | --- |
| 1 | v1 label set | One composite registry: the draft (72 themes, 46 topics) merged with the existing 12-domain / 84-theme file and the 20 quote-project themes |
| 2 | Context window | Sentences n−4 to n+2, stopping at chapter boundaries, 5 targets per call until the pilot tunes it |
| 3 | Discourse agent (S1) scope | Per paragraph; sentences inherit its labels unless flagged |
| 4 | Commentaries (Gill, Matthew Henry…) | Not tagged at level 1 and excluded from theme and norm statistics; linked to the verses they discuss |
| 5 | Claude API budget (€50) | 40% gold-set drafting, 30% prompt tuning (GEPA reflection), 30% adjudication |
| 6 | Maintainer review time | About 12 h across phases 0–2; full 600-item gold set, split 400 dev / 200 test |
| 7 | Learning loop | A cycle after each tier or every ~100 books; promote a label at 20+ sentences across 3 books and 2 traditions; at most 10 promotions per cycle; reject any change that lowers a label's test F1 by more than 0.02 |
| 8 | Chunks and catch-up | One book per chunk; improvements apply forward only; finished chunks get one catch-up pass after the last tier, with maintainer approval |

## 2026-11-22 · Review tool

- Argilla runs locally on the maintainer's PC in Docker. Reviewers connect over a private Tailscale network when they join. Move to a small EU cloud server only if reviewers need access while the PC is off. A Hugging Face Space was rejected because Spaces restart and new Spaces no longer get persistent storage.

## 2026-11-22 · Repository

- Method is public by choice: code, agent cards, prompts, codebook, schemas and docs, under Apache 2.0.
- Data: not published at all. Outputs stay in private Drive folders (`03 Outputs (private)`, `04 Reports (private)`, which do not inherit sharing); no data license is granted. All rights reserved.
- Repository is public. `main` is protected by the "Protect main" ruleset: pull requests only, the `validate` check must pass, no force pushes, no deletion.

## 2026-11-22 · Starting theme list

- The 72-theme draft in `codebook/themes.yaml` is the starting list. The older 84-theme `classification_taxonomy.json` and the 20 quote-project themes are not merged in; themes missing from the draft enter later through the learning loop, accepting that some labels get re-run.

## 2026-11-22 · Pilot pipeline

- Level 1 agents S1-S4 run on Claude Haiku 5.5 for the pilot, through `pipeline/` (sync or Message Batches), with Claude's JSON-schema output mode. Label lists are enums in the schema, so the API itself refuses invented labels; V1 still checks spans and IDs.
- Pilot books come from the local `corpus-clean`. Leviticus uses the JPS 1917 pages (`bib/jps`), not KJV: the KJV pages in `corpus-clean` lost verse numbers and linked words (Lev 19:9-10 drops "the poor and the stranger").
- Pilot size: 6 books, 5,544 sentences, 4,307 calls for all four agents; estimated about $1 in batch mode.

## 2026-11-22 · Gold set without an expert annotator

- The maintainer cannot judge labels across all traditions, so the gold set is a **silver standard**: Claude Opus 5.5 and Claude Sonnet 5.5 label the same windows independently with the same cards and codebook; where they agree the label is the reference; where they disagree an Opus adjudicator (A1, blind to which model said what, order balanced) decides among their labels.
- Scope: 300 windows (50 per pilot book, about 1,400 sentences), agents S2 (themes, topics) and S3 (norms) only. Estimated $10-12, inside the $20 Phase 2 limit.
- The maintainer sanity-checks 50 random gold items for obvious errors. Tradition experts review samples later (stage 2).
- Known limit: this measures agreement with the strongest available models, not scholarly truth, and all three are Claude models. A local model from another family (Gemma or gpt-oss) will re-label a sample to check for shared blind spots. For Leviticus, the traditional list of commandments (Maimonides' 613, mapped to verses) will be used as an independent check on S3.

## 2026-12-22 · Gospel of John, in Greek, on local models (maintainer)

- The Bible comes next, starting with John. Labelling runs on the maintainer's own PC through Ollama. This replaces "Haiku for level 1" for this book; Claude is used only for a reference set.
- The text analysed is the **original Greek**: the SBL Greek New Testament (CC BY 4.0), pinned by commit and hash. ASV, KJV and WEB sit beside each verse, read from `corpus-html-txt` because `corpus-clean` lost words in the KJV. MorphGNT (CC BY-SA 3.0) supplies lemmas and grammar.
- **One verse is one unit.** The six pilot books split verses into sentences; whole verses keep each quote citable and let translations line up.
- 13 verses are not in this Greek text (5:4 and 7:53-8:11). They appear in the vault with a note and are not analysed.
- Models are chosen on a **John reference set** (36 windows, about 180 verses, Claude Opus and Sonnet on the Greek alone, Opus settles disputes, budget about $2). Each candidate is tried on Greek alone and on Greek with the ASV as an aid. Choice on the dev part, reported on the test part.
- **Confidence comes from evidence**, not from the model's own number: a second model of another family labels the same verses blind. Same label = high, neighbouring label = medium, nothing close = low. The dashboard shows how often each level matches the reference set.
- Results stay private on the PC: `results.sqlite` and a separate Obsidian vault, both rebuilt from the output files.

## 2026-12-22 · Website (maintainer)

- The graph becomes a section of the maintainer's own website, at `/wisdom`. It is **private first**, behind a sign-in. Going public needs a separate yes.
- Once public, the site shows **John in full** as a sample. Other books and the downloadable data stay private. This narrows "Data: not published at all" (2026-11-22) for John only.
- Every text is read in its **original language**. The site shows the original beside a translation, and findings point at words in the original. Translations made by AI are marked as such until a named person has checked them.

## 2026-12-22 · Older commentary beside the verses (maintainer)

- The site ties ancient commentary, the Greek edition's footnotes, cross-references and topic indexes to each verse, starting with **John 1**. Only works free of copyright or under an open licence are used.
- These are shown as the writers' own views. They are kept apart from our findings and do not change them.
- Matching uses the sources' headings and quotations, not AI. Quotations in the Catena Aurea point to the writer's full work where we have it.

## 2026-12-22 · The original first on verse pages (maintainer)

- A verse page leads with what the **original says**: the original, our own close translation (marked as AI, not yet checked) and a common translation side by side, then word by word.
- Each verse says whether the common translation agrees, smooths the original, or whether the original has two meanings or the old copies differ. Doubt is shown, not hidden.
- Starts with John 1. The other chapters keep the common translation until they are translated.

## 2026-12-22 · The Stoics, in Greek and Latin (prepared, no labels yet)

- Same method, cards and codebook as John. Texts come from the local Perseus files, pinned by hash (`config/stoics.example.yaml`).
- **The unit is a passage**: Perseus sections, cut at sentence ends where they run past about 35 words and lettered (1.3a, 1.3b), so every quote keeps its scholarly reference.
- The speaker is set in the config. No published data lists the people named in these texts, so "people" stays empty.
- `estimate` works from John's real bill. The books rest on John's trial, so there is no second trial; the Enchiridion, the smallest, is meant to go first and show whether the themes fit Stoic ideas.

## 2026-12-22 · Five rule changes from the comparison with Nave and Torrey (maintainer)

Approved for the next book on; John keeps its labels. In `R2_themes` and `J2_themes` 0.2.0, and in the definitions of codebook 0.1.2:
1. Statements that say nearly the same get the same labels. `twins` lists leftovers after the judge; it only finds similar wording.
2. God choosing, giving or drawing people is Providence.
3. A stated reason for persecution is Suffering; suffering that is only told is not.
4. Every verse of a prayer request gets Devotion & prayer.
5. Being born of God is Liberation & salvation.

`panel` now refuses a finished book unless `--redo` is given, because changed cards would mean paying for it again.

## 2026-12-22 · New theme: Divine love, T0307 (maintainer)

- Found by the maintainer's reading check of 30 verses of John. Added in codebook 0.1.3, for later books and for 11 verses of John where the readers had suggested it. No model run. An exception to the 20-sentence, 3-book, 2-tradition rule for new labels.

## 2026-12-22 · Labels changed after a run (maintainer)

- Changes to decided labels go in `corrections.jsonl` beside `decided.jsonl`, one line per change with who, when and why. `decided.jsonl` stays as the panel wrote it. The file is private, like the labels.
- `publish` applies the changes, and stops if one names an unknown label or words that are not in the verse. The note of a changed verse says what changed.
- First use: Divine love (T0307), added to the verses of John where a reader had suggested it before the list had it.

## 2026-12-22 · Three themes from the Stoics (maintainer)

- T0907 What is in our power, T0407 Externals are indifferent, T1007 Practice over theory (codebook 0.2.0). The readers proposed these ideas 18, 9 and 10 times in the Enchiridion and agreed on themes in only 45% of its passages. An exception to the 20-sentence, 3-book, 2-tradition rule.
- The Enchiridion's theme step is run again with them. John is not; it has no labels for these three.

## 2026-12-23 · Two themes from John, before the New Testament (maintainer)

- T0308 Messiah & his identity and T0207 Joy (codebook 0.3.0). In John the readers proposed the first in some form on about 35 verses and joy on 8. An exception to the 20-sentence, 3-book, 2-tradition rule.
- One theme list for all 26 books: no change to the codebook or the cards during the run. John and the Enchiridion are not run again.

## 2026-12-23 · Two themes from the New Testament (maintainer)

- T0309 Kingdom of God and T0310 Hope (codebook 0.4.0), added after the 26 books were labelled. They go only on the verses where the readers had suggested them (53 and 35), through `corrections.jsonl`. No model run, so other verses may deserve them too. An exception to the 20-sentence, 3-book, 2-tradition rule.
- John and the Enchiridion were not looked at for these two. The 26 books are not run through `panel` again: the longer list changes every request, so they would be paid for twice.

## 2026-12-24 · Four themes from the Tirukkural, and the list is settled (maintainer)

- T0408 Gratitude, T0707 Romantic love & longing, T1008 Learning and T1009 Strategy & planning (codebook 0.5.0). An exception to the 20-sentence, 3-book, 2-tradition rule.
- What is in our power (T0907) no longer stands in for a second theme that also fits.
- New ideas now wait under `ideas:` in `codebook/versions.yaml`.

## 2026-12-24 · Slips in the digital copies of the Stoics

- Words broken at a line end are joined, and misprints ("eum" for "cum") are listed per passage in the config and put right after the cutting, so no passage gets a new number. The Latin was compared with the Latin Library copy; only clear misprints were changed, not the readings where editors differ.
- On Providence was labelled before this. Its labels stay; quotes in them that hold a misprint are repaired the same way.

## 2026-12-24 · Human fellowship, before the Meditations (maintainer)

- T1206 Human fellowship (codebook 0.6.0): all people belong together. Marcus returns to it often (Haines' index of 1916 lists over 20 places), and Fellowship (T1201) covers only believers. An exception to the 20-sentence, 3-book, 2-tradition rule.
- On Providence was read with 0.5.0 and is not run again; it is marked for a check like the older books.

## 2026-12-24 · One request first, then small batches

- On the Happy Life cost $9.86 against an estimate of $5.41: all 64 requests of the theme judge ran at the same moment, so each paid to store the same instructions. Batches only find stored instructions "on a best-effort basis" (Anthropic's documentation).
- `panel` now sends one request first, then 10, then 50 at a time, and keeps the instructions for an hour (2x the input price to store instead of 1.25x; the ledger counts it). It stops when most requests of a batch paid to store them again. The answers so far are kept, and the same command goes on.

## 2026-12-24 · Two themes from Seneca, before the Meditations (maintainer)

- T1010 Use of time and T0208 Others' opinion (codebook 0.7.0). In 83 of the 249 passages of On the Shortness of Life a reader proposed a label about time; Haines' index of 1916 lists 21 places on fame and praise in the Meditations. An exception to the 20-sentence, 3-book, 2-tradition rule.
- Seneca's essays were read before this. They get the two themes only where a reader had proposed the idea, through `corrections.jsonl`, without a model run.

## 2026-12-24 · A rule can be dropped after the run

- `corrections.jsonl` also takes `"kind": "norms"`, with the quoted words of the rule in `"remove"`. First use: Meditations 8.42, where the judge kept a rule and gave no reason for it.

## 2026-12-24 · The project is called First Scrolls (maintainer)

- The name replaces Wisdom Graph. The website will be at firstscrolls.com. The repository keeps its address, and the base prompt keeps the old name until its next version, because changing it would change every request.

## 2026-12-24 · Mission and respect (maintainer)

- The mission statement on the first page is approved, with the heading "Read what was actually written".
- First Scrolls studies texts, not people. It doesn't judge beliefs or criticize a faith. Criticism is about a specific work. Practices that conflict are treated with respect unless they are illegal. The website holds no debates.

## 2026-12-24 · Funders get credit, but no say in the findings (maintainer)

- Part of every request for funding. Funders don't choose, change or preview what we find.

## 2026-12-24 · Who will read what (maintainer)

- When the website opens, everyone can read John and the Enchiridion. A free sign-up opens the other labelled books and the texts whose rights allow it. Texts whose rights are unsettled stay with testers. The data can't be downloaded. This replaces "Other books stay private" (2026-12-22). Opening the site needs a separate yes.

## 2026-12-24 · A kit for volunteers with their own Claude plan (maintainer)

- People can label parts of a book on their own Claude plan and send in the result, so that no money reaches the project. The kit is part of this repository: `kit/` and `pipeline/kit.py`.
- It uses the same cards, theme list, readers and judge as `panel`. Each request goes through the volunteer's own Claude Code. The kit never handles a sign-in.
- The first book is the *Discourses* of Epictetus in Greek, in 65 parts. The text is downloaded from its source, not kept here.
- Results come by email, not through GitHub, because labels are not published as data. Each file is checked as a stranger's, and the final labels are worked out again from the answers in it.
- Labels made on volunteers' personal plans are not used to train a model.

## 2026-12-22 to 2026-12-24 · Standing rules for every book (maintainer)

Recorded together here on 2026-12-24:
- Look for the original-language text first, for every tradition.
- Settle the theme list, then label each book once.
- For every analysis, look for earlier scholars or critics who did the same work, and compare.
- Every book gets the same page: the original, our own close translation and a published one side by side, then notes, findings, commentary and maps. Pages fill themselves from the database.
- The project is not commercial.

## 2026-12-25 · Fourteen themes for philosophy and shared ideas (maintainer)

- Theme list 0.8.0, now 101 themes. Added: Contentment & moderation, Virtue & the highest good, Human nature, Envy & greed, Soul, mind & body, Pleasure & pain, Spirits, angels & demons, Miracles, omens & prophecy, Evil & temptation, Love of others, Happiness & the good life, Reason & argument, Doubt & the limits of knowledge, Appearance & reality. An exception to the 20-sentence, 3-book, 2-tradition rule, and to 10 promotions per cycle: the list had grown out of the first books and was thin on the main questions of philosophy.
- Eight older themes gave up a part of their ground to the new ones, for example love of neighbor from Compassion & mercy. `versions.yaml` lists them. Every book labelled before is marked for a look; none is read again without a separate yes.
- Told miracles and told encounters with spirits count, although other narrated events do not. Otherwise nobody would find them under these two themes.
- Tried before settling on 105 passages in Greek, Chinese, Sanskrit and Tamil (`tools/try_themes.py`), with the expected themes written down beforehand by the same AI model that wrote the rules, so it is a check of the rules, not of the truth: 76 of 77 expected themes found, 1 of 55 likely mistakes made. The rule between Evil & temptation, Sin & transgression and Human nature was then made clearer. The 26 passages closest to it were tried again: 22 of 22 found, no mistake. The other 79 were not tried with the final wording.
- New ideas wait again under `ideas:`. Secrecy & hidden knowledge and Heroes & the quest are there.
