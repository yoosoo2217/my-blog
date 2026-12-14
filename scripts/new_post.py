"""Create a new post from a template in _templates/.

    python scripts/new_post.py study "[React] useEffect의 동작 원리" --slug react-useeffect --sub Frontend --tags React JavaScript
    python scripts/new_post.py project "[Keepsy] 페이지네이션 개선" --slug keepsy-pagination --sub Keepsy --tags React
    python scripts/new_post.py troubleshooting "[React] 비동기 응답 불일치 해결" --slug react-async-race --sub Frontend

Category and subcategory are checked against _data/categories.json.
"""
import argparse
import datetime
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
TYPES = {"study": "Study", "project": "Projects", "troubleshooting": "Troubleshooting"}


def build(kind, title, sub, tags, day, template, categories):
    cat = next(c for c in categories if c["name"] == TYPES[kind])
    subs = [s["name"] for s in cat["subs"]]
    if sub not in subs:
        raise ValueError(f"subcategory must be one of: {', '.join(subs)}")
    if kind == "project" and "project" not in tags:
        tags = ["project"] + tags
    head = ["---", f'title: "{title}"', f"date: {day}", f"category: {cat['name']}",
            f'subcategory: "{sub}"', "tags:"] + [f"  - {t}" for t in tags] + ["---"]
    body = re.split(r"^---[ \t]*$", template, maxsplit=2, flags=re.M)[2]
    return "\n".join(head) + body


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("kind", choices=TYPES)
    ap.add_argument("title")
    ap.add_argument("--slug", required=True, help="file name part, e.g. react-useeffect")
    ap.add_argument("--sub", required=True, help="subcategory")
    ap.add_argument("--tags", nargs="+", required=True, help="tech keywords, e.g. React TypeScript")
    ap.add_argument("--date", default=datetime.date.today().isoformat())
    a = ap.parse_args()

    if not re.fullmatch(r"[\w가-힣-]+", a.slug):
        sys.exit("slug: letters, numbers and hyphens only")
    categories = json.loads((ROOT / "_data/categories.json").read_text(encoding="utf-8"))
    template = (ROOT / "_templates" / f"{a.kind}.md").read_text(encoding="utf-8")
    out = ROOT / "_posts" / f"{a.date}-{a.slug}.md"
    if out.exists():
        sys.exit(f"already exists: {out}")
    try:
        text = build(a.kind, a.title, a.sub, a.tags, a.date, template, categories)
    except ValueError as e:
        sys.exit(str(e))
    out.write_text(text, encoding="utf-8")
    print(out.relative_to(ROOT))


def _selftest():
    cats = [{"name": "Projects", "subs": [{"name": "Keepsy"}]}]
    tpl = '---\ntitle: "x"\n---\n\n## 본문\n'
    got = build("project", "[Keepsy] t", "Keepsy", ["React"], "2026-12-15", tpl, cats)
    assert got.startswith('---\ntitle: "[Keepsy] t"\ndate: 2026-12-15\ncategory: Projects\n'), got
    assert "  - project\n  - React\n---\n\n## 본문" in got, got
    try:
        build("project", "t", "Nope", [], "2026-12-15", tpl, cats)
        raise AssertionError("bad subcategory accepted")
    except ValueError:
        pass


if __name__ == "__main__":
    if sys.argv[1:] == ["--selftest"]:
        _selftest()
        print("ok")
    else:
        main()
