---
title: "Keepsy 첫 화면 성능 개선"
date: 2026-12-09
category: Projects
subcategory: "Keepsy"
tags:
  - project
  - Next.js
  - React
---

JS 번들을 27KB 줄였는데 Lighthouse 점수는 69에서 69 그대로였다. 숫자만 보던 것을 멈추고 필름스트립(시간대별 화면 캡처)을 열어 보니, 로그인 화면이 다 뜬 뒤에 **내가 만든 로딩 화면이 그 위를 다시 덮고** 있었다. 병목은 JS 용량이 아니라 "언제 화면이 그려지는가"였다.

> **TL;DR**
> - 영어 사전을 동적 import로 분리해 첫 JS를 12% 줄였지만, 시간 지표는 측정 오차 안에서만 움직였다.
> - 실제 병목은 그리기였다. Google Fonts CSS 2개가 첫 그림을 3초 넘게 막았고, 로딩 화면이 이미 뜬 화면을 다시 덮었다.
> - 로딩 화면을 hydration 뒤에만 그리고 폰트 CSS를 비동기로 받게 바꿔 로그인 점수가 76 → 93, FCP가 4.18s → 1.89s가 됐다. next/font는 랜딩에서 더 느려서 고르지 않았다.

환경: Next.js 16.4.6 (`output: 'export'` 정적 빌드, Turbopack), React 19.3.1, Lighthouse 12.8 CLI.

## 들어가며 (Situation)

Keepsy는 뷰티 살롱용 CRM 웹 앱으로, 팀 프로젝트로 만들고 있다. 프론트엔드는 Next.js 정적 빌드라서 `npm run build`를 하면 `out/` 폴더에 HTML과 JS 파일이 만들어진다.

팀에서 프론트엔드 개선 스터디를 하면서 영역을 나눠 맡았고, 나는 **"1. 성능"**을 맡았다. 측정하고, 고치고, 다시 측정한 결과를 발표하는 것까지가 내 몫이었다. 이 글은 그 과정에서 맞은 방향과 틀린 방향을 순서대로 정리한 기록이다.

## 문제 상황 (Task)

목표는 사용자가 처음 들어오는 두 화면, 랜딩(`/`)과 로그인(`/login`)을 빠르게 만드는 것이었다. 감으로 고치지 않으려고 측정 조건부터 고정했다.

| 항목 | 설정 |
|------|------|
| 도구 | Lighthouse 12.8 CLI, 성능(performance) 카테고리만 |
| 기기 | 모바일 에뮬레이션 |
| 네트워크·CPU | `--throttling-method=devtools` (Slow 4G, CPU 4배 느리게) |
| 대상 | 운영 빌드(`out/`)를 로컬 정적 서버(HTTP/1.1)로 띄움 |
| 횟수 | 화면마다 5회 측정 후 중앙값 |

처음부터 `devtools` 방식이었던 것은 아니다. 기본값으로 재다가 이상한 결과를 보고 바꿨는데, 그 이야기는 해결 과정에서 쓴다.

용어 몇 개를 먼저 정리한다.

| 지표 | 뜻 |
|------|-----|
| FCP (First Contentful Paint) | 화면에 처음으로 무언가(글자, 이미지)가 그려진 시점 |
| LCP (Largest Contentful Paint) | 화면에서 가장 큰 요소가 그려진 시점 |
| TBT (Total Blocking Time) | 메인 스레드가 50ms 넘게 막힌 시간의 합. 클릭해도 반응이 늦는 시간 |
| Speed Index | 화면이 얼마나 빨리 채워지는지를 나타낸 값 |

## 해결 과정 (Action)

전체 흐름은 이렇다.

1. 1차: 번들을 보고 영어 사전을 분리했다 → 용량은 줄었지만 시간은 그대로
2. 측정 방식이 결과를 흔든다는 것을 발견하고 `devtools` 방식으로 바꿨다
3. 2차: 필름스트립을 보고 로딩 화면이 화면을 덮는 문제를 고쳤다
4. 3차: 폰트 CSS를 비동기로 바꿨다 → 숫자는 좋아졌지만 화면은 더 늦게 보여 되돌렸다
5. 4차: 로딩 화면을 hydration 뒤에만 그리고 폰트 비동기를 다시 적용했다. next/font와도 비교했다

### 1차: 영어 사전 분리

#### 근거: 첫 JS의 4분의 1이 화면 문구였다

로그인 화면의 첫 로딩 JS를 gzip 기준으로 나눠 보니 이랬다.

| 구성 | 크기 (gzip) |
|------|-------------|
| React DOM | 71.8KB |
| 화면 문구 (ko + en) | 58.4KB |
| Next.js 런타임 | 44.5KB |
| 기타 7개 청크 | 48.1KB |

화면 문구 청크는 압축 전 216KB였고, 그중 영어가 105KB였다. 원인은 `i18n.ts`가 두 사전을 모두 정적으로 import하고 있었기 때문이다. 한국어 사용자도 모든 페이지에서 영어 사전을 내려받고 있었다. 언어 전환은 드물고, 바꾸면 페이지를 새로고침한다. 그래서 영어 사전은 필요할 때만 받아도 된다고 판단했다.

#### 변경: 정적 import → loadLocale

```ts
// frontend/src/lib/i18n.ts (줄임)
// 영어 사전은 영어를 고른 브라우저만 쓰므로 공통 번들에 넣지 않고 loadLocale에서 따로 받는다
const dictionaries: Partial<Record<Locale, Record<MessageKey, string>>> = { ko };

export async function loadLocale(l: Locale): Promise<void> {
  if (l === 'en' && !isLocaleLoaded('en')) {
    const m = await import('./messages/en.ts');
    dictionaries.en = m.en;
    errorDictionaries.en = m.enErrors;
  }
}
```

`import()`는 번들러에게 "이 파일은 따로 떼어 두고 실행 중에 받는다"고 알려 주는 표시다. 그래서 `en.ts`가 별도 청크로 빠진다.

화면 쪽은 `LocaleRoot`가 저장된 언어가 영어면 사전을 먼저 받은 뒤 다시 그린다.

```tsx
// frontend/src/components/common/LocaleRoot.tsx (줄임)
const active: Locale = isLocaleLoaded(stored) ? stored : 'ko';

useEffect(() => {
  if (active !== stored) {
    loadLocale(stored).then(
      () => setLoaded((n) => n + 1),
      // 사전을 못 받으면(오프라인 등) 숨긴 본문을 한국어로라도 보여 준다
      () => document.documentElement.removeAttribute(LOCALE_PENDING_ATTR),
    );
    return;
  }
  // ... 생략
}, [stored, active]);
```

사전을 받는 동안 한국어 화면이 잠깐 보이지 않을까 걱정했는데, 기존에 있던 hydration 전 스크립트가 이미 한국어가 아닌 언어일 때 `body`를 숨기고 있었다. 그래서 새로 생기는 깜빡임은 없었다. 테스트 256개, lint, 타입 검사, 빌드 모두 통과했다.

![next analyze 트리맵. 적용 전에는 ko.ts와 en.ts가 모두 첫 로딩에 포함되고, 적용 후에는 en.ts만 빗금(비동기 경계 뒤)으로 표시된다]({{ site.baseurl }}/assets/img/keepsy-perf-bundle-before-after.png)

#### 결과: 용량은 줄었고, 시간은 그대로

| 지표 (로그인, 중앙값) | 적용 전 | 적용 후 |
|------|---------|---------|
| 첫 JS | 230.9KB | 203.9KB (−27KB, −12%) |
| JS 파싱·컴파일 | 68ms | 51ms |
| FCP | 4.33s | 4.46s |
| LCP | 4.90s | 5.01s |
| TBT | 26ms | 16ms |
| 점수 | 69 | 69 |

랜딩도 같았다. JS 222.8 → 195.8KB, 파싱 69 → 58ms로 줄었지만 LCP는 5.29 → 5.26s, 점수는 50 → 50이었다.

![Lighthouse 로그인 리포트 영어 사전 분리 전후 비교. 점수는 69에서 69로 같다]({{ site.baseurl }}/assets/img/keepsy-perf-lighthouse-round1.png)

FCP와 LCP는 오히려 조금 늘었다. 하지만 같은 코드를 여러 번 재도 LCP가 최대 0.5초 정도 흔들렸으므로, 이 차이는 측정 오차 안이다. 정직하게 말하면 1차의 결론은 **"바이트는 확실히 줄었지만, 사용자가 느끼는 시간은 바뀌지 않았다"**였다.

### 트러블슈팅: 측정 방식이 결과를 바꿨다

사실 1차 결과를 처음 쟀을 때는 Lighthouse 기본값(simulated, Lantern이라는 모델)을 쓰고 있었다. 그때는 영어 사전을 분리한 뒤 로그인 FCP가 **2.57s → 3.41s로 나빠졌다.** 3번 재도 3번 모두 같은 방향이었다.

이상한 점은 같은 리포트 안의 "실제로 관측한(observed)" FCP는 중앙값 767ms → 784ms로 거의 그대로였다는 것이다. 3회씩 잰 값도 762~786ms, 724~814ms로 서로 겹쳤다.

| 방식 | 동작 | 내 결과 |
|------|------|---------|
| simulated (기본값) | 빠른 환경에서 한 번 로드한 뒤, 느린 환경이면 얼마나 걸릴지 **추정**한다 | FCP 2.57 → 3.41s (나빠짐) |
| observed | 실제로 측정된 값 (스로틀링 없음) | FCP 767 → 784ms (거의 같음) |
| devtools | 브라우저에 실제로 Slow 4G, CPU 4배 감속을 걸고 측정한다 | 위 1차 결과 표 |

simulated 방식은 스로틀링 없이 한 번 로드한 기록을 바탕으로, 네트워크 지연·대역폭·CPU 감속을 수학적으로 모델링해 느린 환경을 계산한다. JS 청크 구성을 바꾸자 그 계산 결과가 바뀐 것으로 보였다. 내가 고친 것이 실제로 빨라졌는지가 아니라 모델의 추정이 바뀐 것을 재고 있었던 셈이다. 그래서 실제로 느린 조건을 거는 `--throttling-method=devtools`로 바꾸고, 모든 측정을 5회씩 다시 했다.

### 2차: 필름스트립을 보니 로딩 화면이 화면을 덮고 있었다

1차에서 숫자만으로는 답이 안 나와서, 리포트의 필름스트립을 열었다.

![로그인 화면 필름스트립. 1.2~3.5초는 빈 화면, 4.6초에 로그인 화면이 보이고, 5.8초에 LOADING 화면이 덮었다가 약 7초에 걷히고, 8.1초에 다시 로그인 화면이 보인다]({{ site.baseurl }}/assets/img/keepsy-perf-filmstrip-loading-cover.png)

두 가지가 보였다.

1. **0~3.5초 동안 아무것도 그려지지 않는다.** Google Fonts CSS 2개(전송량 91KB, 68KB)가 렌더링 차단(render-blocking) 리소스라서, 이 둘을 다 받는 3.0~3.5초까지 브라우저가 그리기를 시작하지 않았다. `<head>`의 `<link rel="stylesheet">`는 기본적으로 다 받기 전까지 화면을 그리지 않는다.
2. **4.6초에 뜬 로그인 화면을 5.8초에 LOADING 화면이 덮는다.** 이 로딩 화면은 내가 만든 `LoadingScreen` 컴포넌트였다. 약 7초에 걷혔다.

LCP 분해도 같은 이야기를 했다. LCP 5.0초 중 서버 응답(TTFB)은 570ms뿐이고, 4,450ms가 "요소 렌더링 지연"이었다. 받을 것은 다 받았는데 그리지 못하고 기다린 시간이다.

![Lighthouse LCP 분해. TTFB 570ms, 요소 렌더링 지연 4,450ms]({{ site.baseurl }}/assets/img/keepsy-perf-lcp-breakdown.png)

로그인 측정 10회 모두에 LOADING 프레임이 있었고, 그중 7회는 로그인 화면이 먼저 보인 뒤에 덮였다.

#### 원인: 첫 방문 때 폰트와 load 이벤트를 기다렸다

`LoadingScreen`은 첫 방문이면 `document.fonts.ready`(폰트 로딩 완료)와 `window`의 `load` 이벤트(모든 리소스 로딩 완료)까지 기다리도록 만들어져 있었다. 정적 HTML은 이미 그려졌는데, 폰트가 늦게 오니 로딩 화면이 그 뒤에 나타나 이미 보이는 화면을 가렸다.

```tsx
// frontend/src/components/common/LoadingScreen.tsx (삭제한 부분)
let pageReady = !first;
if (first) void Promise.all([document.fonts.ready, pageLoaded()]).finally(() => (pageReady = true));
// ...
const busy = !pageReady || started > settled;
```

#### 변경: 화면을 열며 시작한 조회만 기다린다

폰트와 문서 리소스는 기다리지 않고, 그 화면을 열면서 시작한 데이터 조회만 기다리도록 바꿨다. 변경량은 +5 −11줄이다.

```tsx
// 변경 후
const busy = started > settled;
```

#### 결과

| 지표 (중앙값) | 1차 적용 후 | 2차 적용 후 |
|------|-------------|-------------|
| 랜딩 점수 | 50 | 62 |
| 랜딩 Speed Index | 8.61s | 5.13s |
| 랜딩 TBT | 513ms | 170ms |
| 로그인 점수 | 69 | 73 |
| 로그인 LCP | 5.01s | 4.49s |
| 로그인 Speed Index | 5.54s | 4.57s |

![랜딩 화면 리포트 로딩 화면 수정 전후 비교. 수정 전 필름스트립에는 LOADING 프레임이 3장 있고, 수정 후에는 없다]({{ site.baseurl }}/assets/img/keepsy-perf-loading-fix-landing.png)

1차에서 27KB를 줄였을 때보다 11줄을 지운 2차의 효과가 훨씬 컸다. 다만 두 가지가 남았다. 로그인 5회 중 1회는 첫 그림에 아직 LOADING이 보였다. 그리고 로그인 LCP의 87%가 여전히 렌더링 지연이었다(수정 전 89%). 폰트 CSS가 그리기를 막는 문제는 그대로였다.

### 3차: 폰트 CSS 비동기 로딩 (실패)

렌더링 차단을 없애기 위해 널리 쓰이는 방법을 적용했다. CSS를 `media="print"`로 받으면 브라우저는 "지금 화면에는 필요 없다"고 보고 그리기를 막지 않는다. 다 받은 뒤 `media`를 `all`로 바꿔 적용한다. `layout.tsx`만 바꿨다.

#### 측정 중 발견: PC 상태가 결과를 흔들었다

측정하던 중 Lighthouse 리포트의 `benchmarkIndex`(Lighthouse가 재는 PC 성능 지표)가 평소 약 3,400에서 약 2,000으로 떨어진 것을 봤다. PC가 느려진 상태에서 잰 결과는 이전 결과와 비교할 수 없다.

그래서 이때부터 측정 방법을 바꿨다.

| 이전 | 이후 |
|------|------|
| 버전 A를 5회 잰 뒤 코드를 바꾸고 버전 B를 5회 | 버전마다 빌드 결과를 별도 폴더에 두고 각각 다른 포트로 띄움 |
| 시간 차이가 나는 동안 PC 상태가 바뀌면 한쪽만 영향을 받음 | A, B, A, B… 번갈아 측정해서 PC 상태가 모든 버전에 똑같이 영향을 주게 함 |
| - | 리포트마다 `benchmarkIndex`를 확인 |

#### 결과: 숫자는 좋아졌는데 화면은 더 늦게 보였다

번갈아 5회씩 잰 결과(PC가 느린 상태), 로그인 FCP는 5.1 → 2.4s, LCP는 5.6 → 2.9s였다. 숫자만 보면 성공이었다. 그런데 필름스트립은 달랐다.

![실패한 실험 필름스트립. 기준 빌드는 5.5초에 로그인 화면이 보인다. 폰트 CSS 비동기만 적용한 빌드는 2.5초에 로고만 그려진 뒤 3~6.5초 동안 LOADING이 덮고, 6.7초에야 로그인 폼이 보인다]({{ site.baseurl }}/assets/img/keepsy-perf-font-async-fail.png)

LOADING 화면이 3초부터 6.5초까지 덮고 있었고, 로그인 폼은 약 7초에 보였다. 이전보다 늦다. TBT도 0.45 → 1.25s로 늘었다. Lighthouse는 덮개 아래의 첫 그림을 FCP·LCP로 잡았을 뿐, 사용자는 폼을 더 늦게 봤다. 그래서 적용하지 않았다.

#### 원인: 정적 HTML에 들어 있는 로딩 화면

`LoadingScreen`의 마크업은 정적 HTML에 이미 들어 있었고, CSS 애니메이션으로 0.7초 뒤에 나타나도록 되어 있었다.

```css
/* LoadingScreen.module.css (줄임) */
.screen {
  /* 0.7초 안에 걷히면 보이지 않는다 */
  animation:
    appear 300ms ease 700ms both,
    giveup 300ms ease 20s forwards;
}
```

원래 의도는 "JS가 0.7초 안에 조회를 끝내고 덮개를 걷으면 사용자는 덮개를 못 본다"였다. 그런데 폰트 차단이 없어져 화면이 일찍 그려지자 순서가 바뀌었다.

| 시점 | 폰트 CSS 차단 (기존) | 폰트 CSS 비동기 (3차) |
|------|-----------------------|------------------------|
| 첫 그림 | 약 3.5초 이후 | 약 2.5초 |
| CSS의 0.7초 지연 | 그리기가 늦게 시작해서 지연이 끝날 즈음 JS도 늦지 않게 따라옴 | JS가 hydration을 끝내기 전에 지연이 끝남 |
| 결과 | 덮개가 짧게 보이거나 안 보임 | JS가 걷을 때까지 덮개가 길게 보임 |

화면이 일찍 그려질수록 덮개가 더 길게 보이는 구조였다. 2차에서 남았던 "5회 중 1회 LOADING"도 같은 원인이라고 추정하지만, 직접 확인하지는 못했다.

### 4차: 로딩 화면은 hydration 뒤에만, 그리고 폰트 재시도

#### 로딩 화면을 정적 HTML에서 뺀다

덮개를 정적 HTML에 넣지 않고, hydration이 끝난 뒤에만 그리도록 바꿨다. `useSyncExternalStore`의 세 번째 인자(서버 스냅샷)는 정적 HTML을 만들 때와 hydration 때 쓰이고, 그 뒤에는 두 번째 인자(클라이언트 스냅샷)가 쓰인다. 이 차이를 "hydration이 끝났는가" 플래그로 썼다.

```tsx
// frontend/src/components/common/LoadingScreen.tsx (줄임)
const noSubscribe = () => () => {};

// 정적 HTML · hydration 때는 false, 그 뒤에는 true
const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);

if (phase === 'gone' || !hydrated) return null;
```

같은 프로젝트의 `LocaleRoot`도 `noSubscribe`와 서버 스냅샷으로 hydration 전후를 구분하는 같은 패턴을 쓴다.

이것만 적용했을 때는 거의 변화가 없었다. 폰트 CSS가 여전히 그리기를 막았기 때문이다. 3차의 폰트 비동기와 **함께** 적용했을 때 효과가 났다.

#### 폰트 CSS 비동기 코드

{% raw %}
```tsx
// frontend/src/app/layout.tsx (줄임)
// 글꼴 CSS를 다 받으면 적용한다. 스크립트보다 먼저 받았으면 바로 적용
const fontCssScript = `document.querySelectorAll('link[data-font-css]').forEach(function(l){function on(){l.media='all'}if(l.sheet)on();else l.addEventListener('load',on)})`;

{FONT_CSS.map((href) => (
  <link key={href} rel="stylesheet" href={href} media="print" data-font-css="" suppressHydrationWarning />
))}
<script dangerouslySetInnerHTML={{ __html: fontCssScript }} />
<noscript>
  {FONT_CSS.map((href) => (
    <link key={href} rel="stylesheet" href={href} />
  ))}
</noscript>
```
{% endraw %}

HTML에서 흔히 쓰는 `onload="this.media='all'"` 속성 대신, `data-font-css`가 붙은 링크를 찾아 바꾸는 작은 스크립트를 넣었다. 스크립트가 실행되기 전에 CSS를 이미 받았을 수도 있어서 `l.sheet`로 먼저 확인한다. JS가 꺼진 환경을 위해 `<noscript>`에 원래 방식의 링크를 남겼다. `suppressHydrationWarning`은 스크립트가 `media`를 바꿔서 생기는 hydration 경고를 막는다.

번갈아 3개 버전을 잰 결과(로그인은 PC 정상 상태)는 이랬다.

| 지표 (로그인, 중앙값) | 기준 | 로딩 화면 수정만 | 로딩 화면 수정 + 폰트 비동기 |
|------|------|------|------|
| 점수 | 72 | 71 | 86 |
| FCP | 4.51s | 4.24s | 2.06s |

#### next/font와 비교

Next.js에는 폰트를 빌드에 포함해 직접 서빙하는 `next/font`가 있다. 공식 문서가 폰트 최적화 방법으로 안내하는 기능이라 같이 비교했다.

적용하면서 헷갈렸던 점이 하나 있다. 처음에는 CSS에서 `"Noto Sans KR"` 같은 폰트 이름을 직접 쓰는 37개 파일, 109곳을 `next/font`가 만든 CSS 변수로 모두 바꿨다. 그런데 빌드 결과를 열어 보니, 이 빌드에서 `next/font`는 `@font-face`를 원래와 같은 family 이름(`"Noto Sans KR"` 등)으로 등록했다. 그래서 기존 이름을 그대로 둬도 동작했고, 일괄 변경은 되돌렸다.

빌드 결과에는 폰트 파일(woff2)이 252개(합계 약 9.9MB) 생겼다. 다만 브라우저는 `unicode-range`로 나뉜 조각 중 화면에 쓰인 글자가 있는 조각만 받는다. 폰트 CSS는 압축 전 약 300KB + 230KB였고, `@font-face` 규칙이 880여 개였다.

#### 최종 비교

PC 정상 상태(`benchmarkIndex` 약 3,600)에서 3개 버전을 번갈아 5회씩 잰 중앙값이다. 여기서 "출발점"은 1차와 2차를 적용한 상태다.

| 지표 | 출발점 | 로딩 화면 수정 + 폰트 CSS 비동기 | 로딩 화면 수정 + next/font |
|------|--------|------|------|
| 로그인 점수 | 76 | **93** | 91 |
| 로그인 FCP (= LCP) | 4.18s | 1.89s | 2.70s |
| 로그인 TBT | 3ms | 241ms | 99ms |
| 랜딩 점수 | 63 | 67 | 48 |
| 랜딩 FCP | 4.64s | 2.33s | 3.01s |
| 랜딩 LCP | 5.46s | 4.96s | 8.94s |
| 랜딩 Speed Index | 5.02s | 3.72s | 6.14s |
| 랜딩 TBT | 72ms | 437ms | 700ms |

![로그인 화면 필름스트립 3개 비교. 출발점은 4.5초, 로딩 화면 수정과 폰트 CSS 비동기를 적용한 최종 버전은 2.4초, next/font 버전은 2.8초에 로그인 폼이 보이고, 세 버전 모두 LOADING 화면이 없다]({{ site.baseurl }}/assets/img/keepsy-perf-final-login.png)

필름스트립에서도 로그인 폼이 보이는 시점이 4.5초 / 2.4초 / 2.8초였고, 세 버전 모두 LOADING이 나오지 않았다.

#### next/font는 왜 랜딩에서 졌을까

로그인에서는 두 방식이 비슷했지만, 랜딩에서는 next/font의 LCP가 8.94s로 출발점보다도 나빴다. 네트워크 기록을 보니 이유가 보였다.

| 항목 | 폰트 CSS 비동기 | next/font |
|------|------------------|-----------|
| 한글 폰트 조각 다운로드 시작 | 약 4.3초 (배경 이미지 뒤) | 약 0.65초 |
| 랜딩 배경 이미지(LCP 리소스) 로딩 시간 | 3.5초 | 6.8초 |

랜딩은 한글 폰트 조각을 약 700KB(27개 파일) 받는다. next/font는 폰트를 일찍 받기 시작하므로, LCP 요소인 배경 이미지와 Slow 4G의 좁은 대역폭을 나눠 쓴다. 그래서 이미지가 늦어졌다. 비동기 CSS 방식은 폰트를 이미지 뒤에 받으므로 이미지가 먼저 끝난다. 로컬 서버가 HTTP/1.1이라 연결 수 제한이 영향을 줬을 수도 있지만, Slow 4G 조건에서는 대역폭 경쟁이 주된 원인으로 본다.

"폰트를 빨리 받는 것"이 항상 좋은 것은 아니었다. 이 화면에서는 가장 큰 이미지를 먼저 받는 것이 더 중요했다.

## 결과 (Result)

**로딩 화면을 hydration 뒤에만 그리기 + 폰트 CSS 비동기** 조합을 골랐다. 바뀐 파일은 `layout.tsx`와 `LoadingScreen.tsx` 두 개다.

| 지표 (최종 비교, 중앙값) | 출발점 | 최종 |
|------|--------|------|
| 로그인 점수 | 76 | 93 |
| 로그인 FCP (= LCP) | 4.18s | 1.89s |
| 로그인 폼이 보이는 시점 (필름스트립) | 4.5s | 2.4s |
| 랜딩 FCP | 4.64s | 2.33s |
| 랜딩 Speed Index | 5.02s | 3.72s |

1차의 영어 사전 분리는 첫 JS 230.9KB → 203.9KB(−12%)로 별도의 성과로 남겼다. 각 단계는 측정한 PC 상태가 달라서, 단계별 숫자를 그대로 이어 붙여 비교하지 않았다.

### 남은 문제

| 문제 | 내용 |
|------|------|
| TBT 증가 | 로그인 3ms → 241ms, 랜딩 72ms → 437ms. 첫 그림이 빨라지면서 그 뒤의 JS 작업이 측정 구간 안으로 들어왔다 |
| FOUT | 기본 글꼴로 먼저 보였다가 웹 폰트로 바뀌는 모습(Flash of Unstyled Text)이 더 눈에 띈다 |
| 영어 모드 | 실제 브라우저에서 영어로 바꿔 확인하지 못했다 |
| 반영 | 변경은 아직 로컬에만 있고, PR을 나눠 올릴 예정이다 |

### 배운 점

1. **점수 하나를 믿지 않는다.** 측정 방식(simulated / devtools)만 바꿔도 결과의 방향이 뒤집혔다. 방식, 관측값, 측정 횟수를 함께 기록해야 한다.
2. **중앙값과 번갈아 측정을 쓴다.** 같은 코드도 LCP가 0.5초 흔들렸고, PC 상태(`benchmarkIndex`)가 측정 중에 바뀌었다. 버전을 번갈아 재야 공정하게 비교할 수 있다.
3. **숫자보다 필름스트립을 먼저 본다.** 3차 실험은 FCP가 절반으로 줄었는데 사용자는 폼을 더 늦게 봤다. 이번 병목은 JS 용량이 아니라 그리기였다.

## 더 학습하면 좋은 개념

- **Critical Rendering Path** — 브라우저가 HTML, CSS, JS를 받아 첫 화면을 그리기까지의 단계다. 왜 CSS가 그리기를 막는지, `media` 속성이 왜 차단을 풀어 주는지 설명해 준다.
- **LCP의 4가지 구성 요소** — TTFB, 리소스 로딩 지연, 리소스 로딩 시간, 요소 렌더링 지연. 이번처럼 어느 구간이 문제인지 나눠 보면 고칠 곳이 좁혀진다.
- **리소스 우선순위 (`fetchpriority`, `preload`)** — next/font가 랜딩에서 진 이유가 대역폭 경쟁이었다. LCP 이미지를 먼저 받도록 우선순위를 지정하는 방법을 알면 next/font를 다시 시도해 볼 수 있다.
- **`font-display`와 FOUT/FOIT** — 폰트를 기다리는 동안 무엇을 보여 줄지 정하는 속성이다. 남은 문제인 FOUT를 줄이려면 알아야 한다.
- **Lab 데이터와 Field 데이터** — Lighthouse는 실험실 측정이다. 실제 사용자 환경의 Core Web Vitals와는 다를 수 있다.

## 참고 자료

- [web.dev - Largest Contentful Paint (LCP)](https://web.dev/articles/lcp)
- [web.dev - Optimize Largest Contentful Paint](https://web.dev/articles/optimize-lcp)
- [web.dev - Web Vitals](https://web.dev/articles/vitals)
- [Lighthouse - Throttling 문서](https://github.com/GoogleChrome/lighthouse/blob/main/docs/throttling.md)
- [Next.js 공식 문서 - Lazy Loading](https://nextjs.org/docs/app/guides/lazy-loading)
- [Next.js 공식 문서 - Fonts](https://nextjs.org/docs/app/getting-started/fonts)
- [React 공식 문서 - useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore)
- [Chrome for Developers - Eliminate render-blocking resources](https://developer.chrome.com/docs/lighthouse/performance/render-blocking-resources)
- [React 공식 문서 - suppressHydrationWarning](https://react.dev/reference/react-dom/components/common)
- [MDN - Render-blocking](https://developer.mozilla.org/en-US/docs/Glossary/Render_blocking)
- [MDN - font-display](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@font-face/font-display)
