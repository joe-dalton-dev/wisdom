"""Write only what changed since the last load: python -m pipeline.changes LIVE.sqlite

D1's free plan allows 100,000 row writes a day, and every index adds one. graph.sql rewrites the whole site;
changes.sql deletes, updates and inserts only the rows that differ, so a new book costs only its own rows. LIVE.sqlite
is the graph.sqlite of the last load, with every changes.sql since then applied to it. Loading changes.sql twice does
no harm to the rows with a key, but would repeat new findings, so load it once and keep the result as the new LIVE.
"""
from __future__ import annotations

import argparse
import collections
import contextlib
import json
import pathlib
import re
import sqlite3

from .site import MAX_STATEMENT, _sql

KEPT = {"raised", "europe"}  # filled in the live database only, so the build knows nothing of their rows
LOOSE = {"findings": "id"}  # tables whose key is only a counter: rows are compared by what they say


def _open(path) -> sqlite3.Connection:
    return sqlite3.connect(f"{pathlib.Path(path).resolve().as_uri()}?mode=ro", uri=True)


def _shape(db) -> dict[str, tuple]:
    """name -> (type, table, sql)"""
    return {n: rest for n, *rest in db.execute("SELECT name, type, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY rowid")}


def _where(cols: list[str], values) -> str:
    return " AND ".join(f"{c} = {_sql(v)}" for c, v in zip(cols, values))


def changes(live_path, new_path) -> tuple[str, dict]:
    """The SQL that turns the live database into the new one, and what it does to each table."""
    with contextlib.closing(_open(live_path)) as live, contextlib.closing(_open(new_path)) as new:  # Windows can't delete an open file
        return _changes(live, new)


def _changes(live: sqlite3.Connection, new: sqlite3.Connection) -> tuple[str, dict]:
    was, now = _shape(live), _shape(new)
    remade = {n for n in was.keys() & now.keys() if was[n] != now[n] and was[n][0] == "table"}  # their columns changed: dropped and written afresh
    if any(was[n] != now[n] and was[n][1] not in remade for n in was.keys() & now.keys()) or any(re.search(rf"\bREFERENCES {n}\b", now[t][2]) for n in remade for t in now):
        raise SystemExit("The tables themselves changed, so this needs a full load of graph.sql.")
    was = {n: x for n, x in was.items() if x[1] not in remade}  # indexes go with their table
    fresh = [n for n in now if n not in was]  # new tables, and new indexes
    shape = [f"DROP TABLE {n};" for n in sorted(remade)] + [f"DROP {was[n][0].upper()} {n};" for n in was if n not in now and (was[n][0] == "table" or was[n][1] in now)] + [re.sub(r"^CREATE INDEX ", "CREATE INDEX IF NOT EXISTS ", now[n][2]) + ";" for n in fresh]  # an index may have been added to the live database first
    deletes, writes, summary, cost = [], [], {}, 0
    for table, (kind, *_) in now.items():
        if kind != "table" or table in KEPT:
            continue
        info = new.execute(f"PRAGMA table_info({table})").fetchall()
        cols = [c[1] for c in info]
        key = [c[1] for c in sorted((c for c in info if c[5]), key=lambda c: c[5])]
        per_row = 1 + sum(1 for i in new.execute(f"PRAGMA index_list({table})") if not (i[3] == "pk" and "WITHOUT ROWID" in new.execute(
            "SELECT sql FROM sqlite_master WHERE name = ?", (table,)).fetchone()[0]))
        if table in LOOSE:
            shown = [c for c in cols if c != LOOSE[table]]
            pick = f"SELECT {', '.join(shown)}, {LOOSE[table]} FROM {table} ORDER BY {LOOSE[table]}"
            old = collections.defaultdict(list)
            for *row, i in live.execute(pick):
                old[tuple(row)].append(i)
            added = [tuple(row) for *row, _ in new.execute(pick) if not (old[tuple(row)] and old[tuple(row)].pop(0))]
            gone, changed = [(i,) for ids in old.values() for i in ids], []
            key, into = [LOOSE[table]], shown
        else:
            at = [cols.index(k) for k in key]
            rows = lambda db: {} if db is live and table in fresh else {tuple(r[i] for i in at): r for r in db.execute(f"SELECT * FROM {table}")}  # noqa: E731
            a, b = rows(live), rows(new)
            gone = [k for k in a if k not in b]
            changed = [(k, a[k], b[k]) for k in b if k in a and a[k] != b[k]]
            added, into = [r for k, r in b.items() if k not in a], cols
        deletes = [f"DELETE FROM {table} WHERE {_where(key, k)};" for k in gone] + deletes  # children before parents
        writes += [f"UPDATE {table} SET {', '.join(f'{c} = {_sql(y)}' for c, x, y in zip(cols, before, after) if x != y)} WHERE {_where(key, k)};" for k, before, after in changed]
        batch, size = [], 0
        for r in added:
            s = "(" + ",".join(map(_sql, r)) + ")"
            if batch and size + len(s.encode()) > MAX_STATEMENT:
                writes.append(f"INSERT INTO {table} ({', '.join(into)}) VALUES\n" + ",\n".join(batch) + ";")
                batch, size = [], 0
            batch.append(s)
            size += len(s.encode()) + 2
        if batch:
            writes.append(f"INSERT INTO {table} ({', '.join(into)}) VALUES\n" + ",\n".join(batch) + ";")
        if gone or changed or added:
            summary[table] = {"deleted": len(gone), "changed": len(changed), "added": len(added)}
            cost += per_row * (len(gone) + len(changed) + len(added))
    if not summary and not shape:
        return "", {"row_writes_at_most": 0}
    return "PRAGMA defer_foreign_keys = on;\n" + "\n".join(shape + deletes + writes) + "\n", {**summary, "row_writes_at_most": cost}


def same(live_path, sql: str, new_path) -> pathlib.Path:
    """Apply the SQL to a copy of the live database and make sure it says what the new one says."""
    copy = pathlib.Path(new_path).with_name("after.sqlite")
    copy.write_bytes(pathlib.Path(live_path).read_bytes())
    db = sqlite3.connect(copy)
    db.execute("PRAGMA foreign_keys = ON")
    db.executescript("BEGIN;\n" + sql + "COMMIT;")
    db.close()
    left, _ = changes(copy, new_path)
    if left:
        raise SystemExit("The changes do not lead to the new graph. Load graph.sql instead.")
    return copy


def main(argv=None):
    ap = argparse.ArgumentParser(prog="python -m pipeline.changes", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("live", help="graph.sqlite as it was last loaded")
    ap.add_argument("--new", default="data/site/graph.sqlite")
    a = ap.parse_args(argv)
    sql, summary = changes(a.live, a.new)
    if sql:
        after = same(a.live, sql, a.new)
        pathlib.Path(a.new).with_name("changes.sql").write_text(sql, encoding="utf-8")
        print(f"{after} is the new live copy once changes.sql is loaded.")
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
