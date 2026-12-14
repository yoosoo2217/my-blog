---
title: "Next.js App Router 라우팅"
date: 2026-12-01
category: Study
subcategory: "Frontend"
tags:
  - Next.js
  - React
  - TypeScript
---

React 수업에서는 `App.jsx`에 `<Route path="posts/:id" element={...}/>`를 한 줄씩 등록했다. Next.js 프로젝트를 열어 보니 라우터 설정 파일이 아예 없었다. 대신 **폴더를 만들면 그 이름이 곧 URL**이 된다.

> **TL;DR**
> - `app` 폴더 안의 폴더 구조가 URL이고, 그 폴더의 `page.tsx`가 화면이다. `layout.tsx`는 하위 페이지를 감싸는 공통 틀이다.
> - `[id]` 폴더는 동적 라우트다. `params`로 값을 받는데, **`params`는 Promise이고 값은 항상 문자열**이다.
> - `?keyword=` 같은 쿼리 스트링은 `searchParams`로 받는다. `next/form`의 `Form`을 쓰면 `useState` 없이 URL이 곧 검색 상태가 된다.

환경: Next.js 16.4.6, React 19.3, TypeScript 7.0.2, App Router. 이전 글 [React CSR, SSR과 SPA]({{ site.baseurl }}/react-csr-ssr-spa.html)에서 정리한 CSR/SSR 차이가 이 글의 출발점이다.

## React와 Next.js는 무엇이 다를까?

| 구분 | React (Vite) | Next.js |
|------|--------------|---------|
| 정체 | UI 라이브러리 | React 기반 프레임워크 |
| 라우팅 | `react-router-dom`을 설치하고 `<Route>`를 직접 등록 | 폴더 구조가 곧 라우팅 |
| 기본 렌더링 | CSR: 빈 `<div id="root">`를 받고 JS가 화면을 그린다 | 서버에서 내용이 채워진 HTML을 만들어 보낸다 |
| 진입 파일 | `index.html`, `main.jsx`, `App.jsx` | `app/layout.tsx`, `app/page.tsx` |

직접 확인하는 방법은 간단하다. 메인 페이지에서 `Ctrl + U`(페이지 소스 보기)를 누르면, Vite 앱에서는 `<div id="root"></div>`만 보이던 자리에 Next.js는 본문 문장이 이미 들어 있다. 페이지 코드의 `new Date().toLocaleTimeString()`도 브라우저가 아니라 **서버에서** 실행된 시각이다.

### 프로젝트 만들기

```bash
npx create-next-app@latest my-app
cd my-app
npm run dev
```

`http://localhost:3000`에서 확인한다. 수업에서는 이 기본 앱을 한 번 만들어 본 뒤, 미리 준비된 수업용 프로젝트(`next-app-skeleton`)에서 TODO를 채우는 방식으로 진행했다.

## 폴더가 곧 URL이다

```text
app/page.tsx                                   ->  /
app/(01_routing)/routing/page.tsx              ->  /routing
app/(01_routing)/routing/about/page.tsx        ->  /routing/about
app/(01_routing)/routing/posts/page.tsx        ->  /routing/posts
app/(01_routing)/routing/posts/[id]/page.tsx   ->  /routing/posts/1, /routing/posts/2 ...
```

규칙은 세 가지다.

1. 폴더는 URL 경로이고, 그 폴더의 `page.tsx`가 그 주소의 화면이다.
2. `page.tsx`가 없는 폴더는 URL로 접근할 수 없다. 그래서 컴포넌트 파일을 같은 폴더에 둬도 안전하다.
3. `page.tsx`는 컴포넌트를 `export default` 해야 한다.

`/routing/about`을 만들 때 한 일은 `about` 폴더와 `page.tsx` 파일 하나를 만든 것이 전부다.

```tsx
// app/(01_routing)/routing/about/page.tsx
export default function AboutPage() {
    return (
        <>
            <h2>About 페이지</h2>
            <p>이 페이지의 주소는 /routing/about 이다.</p>
        </>
    );
}
```

### 이름에 의미가 있는 파일과 폴더

| 파일·폴더 | 역할 | 예시 |
|-----------|------|------|
| `page.tsx` | 해당 주소의 화면 | `routing/page.tsx` → `/routing` |
| `layout.tsx` | 하위 페이지를 감싸는 공통 틀 | `app/layout.tsx`의 Navbar |
| `not-found.tsx` | 404 화면 | 없는 주소, `notFound()` 호출 시 |
| `_폴더` | 프라이빗 폴더, URL에서 제외 | `app/_components` |
| `(폴더)` | 라우트 그룹, URL에 포함되지 않음 | `(01_routing)/routing` → `/routing` |
| `[폴더]` | 동적 라우트 | `posts/[id]` |

수업 프로젝트는 `(01_routing)`, `(02_rsc)`처럼 라우트 그룹을 써서 챕터 순서대로 폴더를 정렬했다. 괄호 폴더는 URL에 나타나지 않으므로 주소는 그냥 `/routing`이다.

## layout.tsx: Outlet 역할을 파일 위치로

```tsx
// app/layout.tsx
export default function RootLayout({ children }: { children: ReactNode }) {
    return (
        <html lang="ko">
            <body>
                <Navbar />
                <main className="content">{children}</main>
            </body>
        </html>
    );
}
```

`{children}`이 React Router의 `<Outlet/>` 자리다. 폴더 안에 `layout.tsx`를 하나 더 두면, 그 폴더와 모든 하위 페이지가 바깥 레이아웃 안에 한 겹 더 감싸진다.

```mermaid
flowchart TB
    A["app/layout.tsx<br/>Navbar + children"] --> B["routing/layout.tsx<br/>챕터 제목 + children"]
    B --> C["routing/page.tsx"]
    B --> D["routing/about/page.tsx"]
    B --> E["routing/posts/[id]/page.tsx"]
```

페이지를 이동해도 레이아웃은 다시 렌더링되지 않고 `children` 부분만 바뀐다. `ReactNode`는 JSX, 문자열, 숫자, `null`처럼 화면에 그릴 수 있는 모든 것을 뜻하는 타입이다.

## Link와 a 태그

```tsx
import Link from 'next/link';

<Link href="/routing/about">About (Link)</Link>
<a href="/routing/about">About (a 태그)</a>
```

`<a>`는 페이지 전체를 새로 불러오므로 화면이 깜빡인다. `Link`는 새로고침 없이 바뀐 부분만 교체한다. 개발자 도구의 Network 탭을 열고 둘을 번갈아 누르면 `<a>` 쪽에서만 문서(document) 요청이 새로 생긴다. React Router의 `<Link to>`가 Next.js에서는 `<Link href>`로 바뀐 것이다.

## 동적 라우트: [id] 폴더

목록 페이지에서는 `posts.map`으로 제목을 출력하고 각 항목을 `/routing/posts/{id}`로 연결했다.

```tsx
// app/(01_routing)/routing/posts/page.tsx
import Link from 'next/link';
import { posts } from '@/lib/posts';

export default function PostListPage() {
    return (
        <ul>
            {posts.map(post => (
                <li key={post.id}>
                    <Link href={`/routing/posts/${post.id}`}>
                        {post.id}번. {post.title}, {post.author}
                    </Link>
                </li>
            ))}
        </ul>
    );
}
```

`@/lib/posts`의 `@`는 프로젝트 최상위 경로를 뜻한다. `tsconfig.json`의 `paths` 설정 덕분에 `../../../lib/posts` 같은 상대 경로를 쓰지 않아도 된다.

상세 페이지는 `[id]` 폴더 하나가 `/routing/posts/1`, `/routing/posts/abc` 등 모든 주소를 처리한다.

```tsx
// app/(01_routing)/routing/posts/[id]/page.tsx
import { notFound } from 'next/navigation';
import { getPost } from '@/lib/posts';

type Props = {
    params: Promise<{ id: string }>;
};

export default async function PostDetailPage({ params }: Props) {
    const { id } = await params;          // Promise이므로 await
    const post = getPost(Number(id));     // URL 값은 문자열 -> 숫자로 변환

    if (!post) notFound();                // 없는 글이면 404

    return (
        <>
            <h2>{post.title}</h2>
            <p>작성자 : {post.author}</p>
            <p>{post.content}</p>
        </>
    );
}
```

| React Router | Next.js |
|--------------|---------|
| `<Route path="posts/:id"/>` | `posts/[id]` 폴더 |
| `const { id } = useParams();` | `const { id } = await params;` |

### 주의할 점 세 가지

**1. `params`는 Promise다.** Next.js 15부터 바뀐 동작이다. 그래서 컴포넌트를 `async`로 만들고 `await`로 꺼낸다. 서버 컴포넌트라서 `async` 함수가 될 수 있다.

**2. URL에서 온 값은 항상 문자열이다.** `getPost`는 `number`를 받으므로 `Number(id)`로 바꿔야 한다. 바꾸지 않으면 TS가 컴파일 에러로 알려 준다.

**3. URL은 사용자가 마음대로 바꿀 수 있다.** `/routing/posts/100`처럼 없는 글을 요청하면 `getPost`가 `undefined`를 돌려준다. 이때 `notFound()`를 호출하면 즉시 렌더링을 멈추고 `not-found.tsx`를 보여 준다. `notFound()`의 반환 타입이 `never`라서, 그 아래 줄에서 `post`는 `undefined`가 빠진 `Post` 타입으로 좁혀진다. 덕분에 `post.title`을 그냥 쓸 수 있다.

### 헷갈렸던 점: `params` 타입을 Promise로 안 적어도 돌아간다

처음에 타입을 이렇게 적었다.

```tsx
type Props = {
    params: { id: string };   // Promise가 빠졌다
};
```

그런데 페이지는 정상 동작했고, `tsc --noEmit`으로 타입 검사를 돌려도 이 파일에서는 에러가 나지 않았다. 이유는 **`await`를 Promise가 아닌 값에 써도 JS와 TS 모두 허용하기 때문**이다. 실제 `params`는 Promise이므로 `await`가 정상적으로 값을 꺼냈고, TS는 타입이 틀렸다는 사실을 몰랐다.

동작은 하지만 타입이 실제 값과 다르다. 공식 문서대로 `Promise<{ id: string }>`로 적는 것이 맞다. `next build`에서는 Next.js가 페이지 props 타입을 따로 검사하므로 이 경우를 잡아낼 수도 있다(`확인 필요`).

## 쿼리 스트링: searchParams와 Form

`/routing/search?keyword=Next`처럼 `?` 뒤의 값은 `searchParams`로 받는다. `params`와 마찬가지로 Promise다.

```tsx
// app/(01_routing)/routing/search/page.tsx
import Form from 'next/form';
import Link from 'next/link';
import { posts } from '@/lib/posts';

type Props = {
    searchParams: Promise<{ keyword?: string }>;   // ?keyword= 가 없을 수도 있다
};

export default async function SearchPage({ searchParams }: Props) {
    const { keyword = '' } = await searchParams;   // 없으면 빈 문자열
    const result = posts.filter(post => post.title.includes(keyword));

    return (
        <>
            <Form action="/routing/search">
                <input name="keyword" placeholder="제목 검색" />
                <button type="submit">검색</button>
            </Form>

            <p>검색어 : {keyword || '(전체)'} / 결과 {result.length}건</p>
            <ul>
                {result.map(post => (
                    <li key={post.id}>
                        <Link href={`/routing/posts/${post.id}`}>{post.title}</Link>
                    </li>
                ))}
            </ul>
        </>
    );
}
```

동작 순서는 이렇다.

```mermaid
sequenceDiagram
    participant U as 사용자
    participant F as Form
    participant S as 서버(SearchPage)
    U->>F: "App" 입력 후 검색
    F->>S: /routing/search?keyword=App 으로 이동
    S->>S: await searchParams -> keyword = 'App'
    S->>S: posts.filter(title.includes('App'))
    S-->>U: 결과가 채워진 화면
```

`input`의 `name` 속성이 쿼리 스트링의 키가 된다. `name="keyword"`이므로 `?keyword=입력값`으로 이동한다. `name`을 빠뜨리면 입력값이 URL에 실리지 않는다.

React 수업이었다면 검색어를 `useState`로 관리하고 `onChange`로 갱신했을 것이다. 여기서는 **URL 자체가 상태**다. 그래서 검색 결과 주소를 복사해 다른 사람에게 보내도 같은 결과가 보인다. 일반 `<form>`도 GET 방식이면 같은 주소로 이동하지만 페이지 전체를 새로 불러온다. `next/form`의 `Form`은 `Link`처럼 새로고침 없이 이동한다.

`keyword`가 빈 문자열이면 `'아무 문자열'.includes('')`가 항상 `true`이므로 전체 목록이 나온다. 별도의 "검색어 없음" 분기를 만들지 않아도 되는 이유다.

## 정리

1. `app` 안의 폴더가 URL, `page.tsx`가 화면, `layout.tsx`가 공통 틀이다. `()`, `_`, `[]` 폴더 이름에는 각각 의미가 있다.
2. 동적 라우트의 `params`와 쿼리 스트링의 `searchParams`는 둘 다 Promise이고 값은 문자열이다. 없는 데이터는 `notFound()`로 처리한다.
3. `next/form`을 쓰면 검색 상태를 `useState` 대신 URL에 둘 수 있다.

더 알아볼 것 : 서버 컴포넌트와 클라이언트 컴포넌트(`'use client'`)의 차이

## 참고 자료

* [Next.js 공식 문서: Layouts and Pages](https://nextjs.org/docs/app/getting-started/layouts-and-pages)
* [Next.js 공식 문서: Dynamic Routes](https://nextjs.org/docs/app/api-reference/file-conventions/dynamic-routes)
* [Next.js 공식 문서: page.js (params, searchParams)](https://nextjs.org/docs/app/api-reference/file-conventions/page)
* [Next.js 공식 문서: Form Component](https://nextjs.org/docs/app/api-reference/components/form)
* [Next.js 공식 문서: notFound](https://nextjs.org/docs/app/api-reference/functions/not-found)
