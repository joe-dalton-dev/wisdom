"""Which labels are out of date: python -m pipeline.versions

codebook/versions.yaml says what each version of the theme list added or changed, codebook/labelled.yaml with which
version each book was labelled. From the two follows what every passage still needs checking for. Nothing is sent and
no label is touched, so a new theme marks the older books by itself, and a re-review stays a choice.
"""
from __future__ import annotations

import pathlib

import yaml

from .assemble import ROOT

HOW = ("wider", "narrower")


def _key(version) -> tuple[int, ...]:
    return tuple(int(x) for x in str(version).split("."))


class Versions:
    def __init__(self, root: pathlib.Path = ROOT):
        read = lambda name: yaml.safe_load((root / "codebook" / name).read_text(encoding="utf-8"))  # noqa: E731
        themes, log, done = read("themes.yaml"), read("versions.yaml"), read("labelled.yaml")
        self.names = {t["id"]: t["label"] for t in themes["themes"]}
        self.current = str(themes["version"])
        self.log = [{**v, "version": str(v["version"]), "date": str(v["date"]), "adds": v.get("adds") or [], "changes": v.get("changes") or []} for v in log["versions"]]
        self.ideas = log.get("ideas") or []
        self.methods, self.books = done["methods"], done["books"]
        self._check()

    def _check(self) -> None:
        order = [_key(v["version"]) for v in self.log]
        if order != sorted(set(order)) or self.log[-1]["version"] != self.current:
            raise ValueError(f"codebook/versions.yaml must list the versions in order and end with {self.current}, the version of themes.yaml")
        for v in self.log:
            for i in [*v["adds"], *(c["id"] for c in v["changes"])]:
                if i not in self.names:
                    raise ValueError(f"codebook/versions.yaml, {v['version']}: {i} is not in themes.yaml")
            if any(c["how"] not in HOW for c in v["changes"]):
                raise ValueError(f"codebook/versions.yaml, {v['version']}: how must be one of {', '.join(HOW)}")
        for b, x in self.books.items():
            if _key(x["themes"]) not in order:
                raise ValueError(f"codebook/labelled.yaml, {b}: there is no version {x['themes']}")
            if x["method"] not in self.methods:
                raise ValueError(f"codebook/labelled.yaml, {b}: there is no method {x['method']}")
            late = {c["label"] for c in self._later(b)}
            wrong = [i for k in ("partly", "checked") for i in x.get(k) or [] if i not in late]
            if wrong:
                raise ValueError(f"codebook/labelled.yaml, {b}: {', '.join(wrong)} did not come after version {x['themes']}")

    def book(self, book: str) -> dict:
        if book not in self.books:
            raise ValueError(f"{book} is labelled, but codebook/labelled.yaml does not say with which version of the theme list. Add it there.")
        return self.books[book]

    def _later(self, book: str) -> list[dict]:
        since = _key(self.book(book)["themes"])
        return [c for v in self.log if _key(v["version"]) > since for c in
                [{"label": i, "version": v["version"], "how": "new", "what": ""} for i in v["adds"]]
                + [{"label": c["id"], "version": v["version"], "how": c["how"], "what": c["what"]} for c in v["changes"]]]

    def checks(self, book: str) -> list[dict]:
        """What the book still needs checking for: {label, version, how: new | wider | narrower, what, partly}."""
        x = self.book(book)
        return [{**c, "partly": c["label"] in (x.get("partly") or [])} for c in self._later(book) if c["label"] not in (x.get("checked") or [])]

    def passage(self, book: str, has: set[str]) -> list[dict]:
        """The same for one passage, given the themes it carries. A passage that already has a new theme needs no look for it."""
        return [c for c in self.checks(book) if (c["label"] in has) == (c["how"] == "narrower")]

    def unread(self, book: str) -> list[str]:
        """New themes that nobody looked for in this book: a share of 0% would be wrong."""
        return [c["label"] for c in self.checks(book) if c["how"] == "new" and not c["partly"]]

    def at_least(self, book: str) -> list[str]:
        """New themes added only where the readers had suggested them: the share is a minimum."""
        return [c["label"] for c in self.checks(book) if c["how"] == "new" and c["partly"]]

    def tables(self, books: list[str]) -> dict[str, list[tuple]]:
        """Rows for the website's graph. The view to_review in site/schema.sql puts them together with the passages."""
        return {
            "tag_versions": [(v["version"], k, v["date"], v["note"]) for k, v in enumerate(self.log)],
            "tag_changes": [(v["version"], i, self.names[i], how, what) for v in self.log for i, how, what in
                            [(i, "new", "") for i in v["adds"]] + [(c["id"], c["how"], c["what"]) for c in v["changes"]]],
            "tag_ideas": [(k, x["label"], x["from"]) for k, x in enumerate(self.ideas)],
            "book_versions": [(b, str(self.book(b)["themes"]), self.methods[self.book(b)["method"]], str(self.book(b)["date"])) for b in books],
            "book_checks": [(b, c["label"], c["version"], int(c["partly"])) for b in books for c in self.checks(b)],
        }


def main() -> None:
    v = Versions()
    print(f"The theme list is at version {v.current}.")
    for b in v.books:
        todo = [v.names[c["label"]] + (" (partly done)" if c["partly"] else "" if c["how"] == "new" else " (rule changed)") for c in v.checks(b)]
        print(f"{b:<16}{v.books[b]['themes']!s:<7}" + (", ".join(todo) or "up to date"))


if __name__ == "__main__":
    main()
