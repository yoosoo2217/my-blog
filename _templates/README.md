# 블로그 글 작성 가이드

이 폴더에는 글 유형별 템플릿이 들어 있다. 폴더 이름이 `_`로 시작해서 Jekyll이 사이트에 올리지 않으므로, 템플릿 자체가 글로 노출되지 않는다.

## 1. 글 유형과 카테고리

카테고리는 **글의 큰 주제**, 태그는 **구체적인 기술 키워드**다.

| 유형 | `category` | `subcategory` | 템플릿 | 머리말 라벨 |
|------|-----------|---------------|--------|-------------|
| 공부 기록 | `Study` | `Frontend` · `Backend` · `Computer Science` · `Tools & Environment` | [study.md](study.md) | STUDY (테두리) |
| 프로젝트 | `Projects` | `Keepsy` · `IEUM` · `Pinder` · `Personal Projects` | [project.md](project.md) | PROJECT (검정 채움) |
| 트러블슈팅 | `Troubleshooting` | `Frontend` · `Backend` · `Environment` · `Performance` | [troubleshooting.md](troubleshooting.md) | TROUBLESHOOTING (점선) |

![탐색기 트리의 카테고리 폴더와 Projects 목록](../assets/img/guide-category-tree.jpg)

- 카테고리 목록의 원본은 `_data/categories.json`이다. 탐색기 트리, 글 머리말, 카테고리 목록 페이지가 모두 이 파일을 읽는다.
- About(Profile, Tech Stack, Career & Activities)은 글이 아니라 `/me/` 페이지와 포트폴리오로 연결된다.

### 태그 규칙

- 기술 이름은 공식 표기를 따른다: `React`, `JavaScript`, `TypeScript`, `Next.js`, `Spring`, `JPA`, `SQL`, `Git`.
- 한 글에 2~4개. 카테고리 이름(`Study` 등)은 태그로 쓰지 않는다.
- 프로젝트 글에는 기존처럼 `project` 태그도 단다 (`new_post.py`가 자동으로 붙인다).
- 처음 쓰는 태그는 `tag/<슬러그>.md` 목록 페이지를 함께 만든다 (CLAUDE.md 5.2).

### 제목 규칙

`[기술명 또는 프로젝트명] 내용` 형식을 쓴다.

- Study: `[React] useEffect의 동작 원리 이해하기`
- Projects: `[Keepsy] 고객 관리 화면의 페이지네이션 개선`
- Troubleshooting: `[React] 비동기 응답에 따른 데이터 불일치 문제 해결`

## 2. 새 글 만들기

```bash
python scripts/new_post.py study "[React] useEffect의 동작 원리 이해하기" --slug react-useeffect --sub Frontend --tags React JavaScript
python scripts/new_post.py project "[Keepsy] 페이지네이션 개선" --slug keepsy-pagination --sub Keepsy --tags React
python scripts/new_post.py troubleshooting "[React] 비동기 응답 불일치 해결" --slug react-async-race --sub Frontend --tags React
```

- `_posts/<오늘 날짜>-<slug>.md`가 만들어진다. 다른 날짜는 `--date 2026-12-20`.
- 카테고리에 없는 `--sub`를 주면 가능한 값을 알려 주고 멈춘다.
- 스크립트 없이 쓰려면 템플릿을 `_posts/YYYY-MM-DD-slug.md`로 복사하고 머리말을 채운다.

### Front Matter 예시

```yaml
---
title: "[Keepsy] 고객 관리 화면의 페이지네이션 개선"
date: 2026-12-20
category: Projects
subcategory: "Keepsy"
tags:
  - project
  - React
  - Performance
---
```

`subcategory`는 `&` 같은 특수문자가 있을 수 있으니 항상 따옴표로 감싼다.

## 3. 글 화면이 만들어지는 방식

![글 상단: 유형 라벨, 카테고리 경로, 제목, 작성일, 읽기 시간, 태그](../assets/img/guide-post-header.png)

| 위치 | 요소 | 만드는 곳 |
|------|------|-----------|
| 상단 | 유형 라벨 · 카테고리 › 세부 카테고리 | `category`, `subcategory` → `_layouts/default.html` |
| 상단 | 제목, 작성일, 예상 읽기 시간, 태그 | 머리말 + 본문 길이(500자 ≈ 1분) |
| 상단 바 | ☷ Contents 목차 | 본문의 `##`, `###` 제목에서 자동 생성 (기존 기능) |
| 본문 | 코드 하이라이팅, 줄 번호, 복사 버튼, Mermaid | 기존 테마 기능 |
| 하단 | 핵심 요약 / 핵심 정리, 참고 자료 | 템플릿의 절 |
| 하단 | 이전/다음 글, 관련 글 | 관련 글은 같은 세부 카테고리 글을 먼저, 부족하면 같은 태그 글로 채운다 |

## 4. 스크린샷 넣기

1. 이미지를 `assets/img/`에 저장한다 (예: `assets/img/keepsy-pagination-before.png`).
2. 본문에 `![설명]({{ site.baseurl }}/assets/img/keepsy-pagination-before.png)`로 넣는다. `{{ site.baseurl }}`이 없으면 배포 사이트에서 경로가 깨진다.

## 5. 게시 전 확인

- 머리말에 `title`, `date`, `category`, `subcategory`, `tags`가 모두 있는가
- 템플릿의 `<!-- -->` 안내 주석과 비워 둔 절을 정리했는가
- 파일이 UTF-8인가
- push 후 Actions의 `pages build and deployment`가 성공했는가
