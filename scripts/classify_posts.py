"""기존 글에 category / subcategory를 태그 기준으로 붙인다 (한 번만 쓰는 이관 스크립트).

    python scripts/classify_posts.py          # 분류표만 출력 (파일 안 바꿈)
    python scripts/classify_posts.py --apply  # front matter에 두 줄 추가

이미 category가 있는 글은 건드리지 않는다. 본문과 다른 front matter 값은 그대로 둔다.
"""
import os
import re
import sys

POSTS = os.path.join(os.path.dirname(__file__), "..", "_posts")

FRONTEND = {"React", "JavaScript", "TypeScript", "Next.js", "HTML", "CSS"}
BACKEND = {"Java", "Spring", "JPA", "SQL", "more"}
TOOLS = {"Git", "Markdown", "명령어"}
PROJECT = {"project", "pinder", "기획"}

# 태그만으로는 판단이 안 되는 글: 파일명(날짜 제외) -> (category, subcategory)
OVERRIDES = {
    "menu-category-null-dto": ("Troubleshooting", "Backend"),
    "git-merge-conflict-check": ("Troubleshooting", "Environment"),
}


def classify(slug, title, tags):
    for key, value in OVERRIDES.items():
        if key in slug:
            return value
    if tags & PROJECT:
        if "keepsy" in title.lower():
            return ("Projects", "Keepsy")
        if "ieum" in title.lower():
            return ("Projects", "IEUM")
        return ("Projects", "Personal Projects")
    if tags & FRONTEND:
        return ("Study", "Frontend")
    if tags & BACKEND:
        return ("Study", "Backend")
    if tags & TOOLS:
        return ("Study", "Tools & Environment")
    return None


def main():
    apply = "--apply" in sys.argv
    rows, missing = [], []
    for name in sorted(os.listdir(POSTS)):
        if not name.endswith(".md"):
            continue
        path = os.path.join(POSTS, name)
        text = open(path, encoding="utf-8").read()
        m = re.match(r"---\n(.*?)\n---\n", text, re.S)
        if not m or re.search(r"^category:", m.group(1), re.M):
            continue
        fm = m.group(1)
        title = re.search(r'^title:\s*"?(.*?)"?\s*$', fm, re.M).group(1)
        tags = {t.strip().strip('"') for t in re.findall(r"^\s*-\s*(.+)$", fm, re.M)}
        slug = name[11:-3]
        result = classify(slug, title, tags)
        if result is None:
            missing.append(name)
            continue
        rows.append((result, title, name))
        if apply:
            # date 줄 바로 아래에 넣어 기존 순서(title, date, tags)를 크게 흔들지 않는다
            new_fm = re.sub(
                r"^(date:.*)$",
                lambda d: f'{d.group(1)}\ncategory: {result[0]}\nsubcategory: "{result[1]}"',
                fm, count=1, flags=re.M)
            open(path, "w", encoding="utf-8", newline="").write(text.replace(fm, new_fm, 1))

    for (cat, sub), title, name in sorted(rows):
        print(f"{cat}\t{sub}\t{title}\t{name}")
    if missing:
        print("UNCLASSIFIED:", *missing, sep="\n  ")
    print(f"{'applied' if apply else 'dry run'}: {len(rows)} posts", file=sys.stderr)


if __name__ == "__main__":
    main()
