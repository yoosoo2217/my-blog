---
title: "[Spring] Loki 로그 수집과 구조화"
date: 2026-12-24
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
---

## 학습 배경

결제 성공률이 떨어졌다는 사실은 메트릭이 알려 준다. 그런데 **어느 결제가 왜 실패했는지**는 숫자에 없다. 그 답은 로그에 있는데, 콘솔에 흘러가는 문장에서 원하는 한 줄을 찾기는 어렵다.

이번 수업은 로그를 Loki에 모으고, 나중에 찾고 셀 수 있는 모양으로 남기는 방법을 다뤘다.

> **TL;DR**
> - 로그의 값은 문장 속이 아니라 key-value 필드로 남긴다. 그래야 거르고 셀 수 있다.
> - 레벨은 "누가 움직여야 하는가"로 정한다. 결제 거절은 ERROR가 아니라 WARN이다.
> - Loki의 라벨에는 종류가 적은 값만 둔다. `paymentId` 같은 값은 본문 필드에 둔다.

환경: Windows 11, Spring Boot 4.2.0, Java 21, loki-logback-appender 2.1.1, Loki 3.7, MySQL. [Prometheus와 k6 글]({{ site.baseurl }}/spring-prometheus-k6-load-test.html)에서 이어지고, 모은 로그와 지표로 알람을 만드는 내용은 [Grafana Slack 알람 글]({{ site.baseurl }}/grafana-slack-alert.html)에 정리했다.

## 개념 이해

### 1. 문장으로 남긴 로그의 문제

![판서: "서비스 호출됨.. 매개변수 : " + a 로 남긴 로그를 테이블에 쌓으면 WHERE 조건을 쓰기 어렵다. key와 value로 나누면 JSON 필드가 된다]({{ site.baseurl }}/assets/img/observability-log-key-value.png)

판서는 로그를 DB 테이블에 비유했다. `"서비스 호출됨.. 매개변수 : " + a`로 남기면 값이 문장 안에 묻힌다. 매개변수가 "안녕"인 로그만 찾으려고 글자 검색을 하면 "안녕하세요"까지 걸린다.

값을 key와 value로 나누면 `parameter`가 정확히 "안녕"인 로그만 고를 수 있다. 이런 방식을 구조화 로깅(structured logging)이라고 한다.

### 2. 레벨은 중요도다

![판서: Log에는 Level이 있고 각 레벨은 로그의 중요도에 따라 달라진다. Trace, Warn, Debug, Info, Error]({{ site.baseurl }}/assets/img/observability-log-levels.png)

판서에는 순서 없이 적혀 있다. 낮은 것부터 늘어놓으면 `TRACE < DEBUG < INFO < WARN < ERROR`다. 기준 레벨을 정하면 그 이상만 남는다.

| 레벨 | 이 프로젝트의 기준 | 예시 |
|------|--------------------|------|
| ERROR | 우리 코드의 문제. 사람이 고쳐야 한다 | 비동기 큐가 넘쳐 500 응답 |
| WARN | 예상한 실패. 많아지면 문제다 | 결제 시스템의 거절 |
| INFO | 정상 업무 기록. 세어서 데이터로 쓴다 | 수강 신청, 결제 완료 |
| DEBUG | 개발 중에만 본다 | 결제 시스템 응답 상세 |

정원 초과(409)나 없는 강좌(404)는 정상적인 거절이라 ERROR로 남기지 않는다. 이런 것까지 ERROR면 진짜 장애가 그 사이에 묻힌다.

## 동작 원리

```mermaid
flowchart LR
    A[Spring 앱<br/>log.atInfo] --> B[Logback]
    B --> C[콘솔]
    B -->|1초마다 묶어서 push| D[(Loki 3100)]
    G[Grafana 3000] -->|LogQL| D
```

Prometheus는 앱에 와서 지표를 가져갔다(pull). Loki는 반대로 **앱이 로그를 보낸다(push)**. 그래서 Loki 주소를 앱의 Logback 설정에 적는다.

Loki는 로그 본문 전체를 색인하지 않고 **라벨만 색인**한다. 라벨 조합 하나가 로그 묶음 하나가 되고, 이것을 스트림(stream)이라고 한다. 조회할 때는 라벨로 스트림을 좁힌 뒤 본문을 읽으며 거른다.

## 코드로 이해하기

### 1. Loki로 보내기

`build.gradle`에 의존성을 추가한다.

```groovy
runtimeOnly 'com.github.loki4j:loki-logback-appender:2.1.1'
```

`logback-spring.xml`에 appender를 등록한다. 주석과 콘솔 설정은 줄였다.

```xml
<springProperty name="appName" source="spring.application.name"/>
<springProperty name="managementPort" source="management.server.port"/>

<appender name="LOKI" class="com.github.loki4j.logback.Loki4jAppender">
    <http>
        <url>http://localhost:3100/loki/api/v1/push</url>
    </http>
    <batch>
        <timeoutMs>1000</timeoutMs>
    </batch>
    <labels>
        app=${appName}
        instance=localhost:${managementPort}
        level=%level
    </labels>
    <structuredMetadata>off</structuredMetadata>
    <message class="com.github.loki4j.logback.JsonLayout">
        <kvp><noPrefix>true</noPrefix></kvp>
        <mdc><noPrefix>true</noPrefix></mdc>
    </message>
</appender>

<root level="INFO">
    <appender-ref ref="CONSOLE"/>
    <appender-ref ref="LOKI"/>
</root>
```

라벨은 `app`, `instance`, `level` 세 개뿐이다. `paymentId`를 라벨로 쓰면 결제마다 스트림이 하나씩 생긴다. Prometheus 라벨에 유저 id를 넣으면 안 되는 것과 같은 이유다.

### 2. 값을 필드로 남기기

SLF4J 2의 `addKeyValue`를 쓴다. 결제 결과를 남기는 코드다.

```java
String event = approved ? "결제 완료됨" : "결제 실패됨";
log.atLevel(approved ? Level.INFO : Level.WARN)
        .addKeyValue("event", event)
        .addKeyValue("paymentId", paymentId)
        .addKeyValue("enrollmentId", payment.getEnrollmentId())
        .addKeyValue("courseId", enrollment.getCourseId())
        .addKeyValue("amount", payment.getAmount())
        .log("[결제] {} - paymentId={}", event, paymentId);
```

`JsonLayout`이 이 값을 JSON 필드로 바꾼다. 아래는 필드 모양을 보여 주려고 줄인 예시다.

```json
{"level":"WARN","message":"[결제] 결제 실패됨 - paymentId=2","event":"결제 실패됨","paymentId":2,"enrollmentId":9,"courseId":7,"amount":70000}
```

### 3. 요청 하나를 끝까지 따라가기

여러 사람의 로그가 섞이면 어떤 줄이 같은 요청인지 알 수 없다. 인터셉터에서 요청마다 식별자를 만들어 MDC(Mapped Diagnostic Context)에 넣는다. MDC는 스레드마다 따로 있는 저장소이고, 여기 넣은 값은 그 스레드의 모든 로그에 붙는다.

```java
@Override
public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
    String requestId = UUID.randomUUID().toString();
    MDC.put("requestId", requestId);
    response.setHeader("X-Request-Id", requestId);
    MDC.put("userId", currentUserId(request));
    return true;
}

@Override
public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
    MDC.remove("requestId");
    MDC.remove("userId");
}
```

요청 스레드는 다음 요청에 다시 쓰인다. `afterCompletion`에서 지우지 않으면 다른 사람의 로그에 앞사람의 식별자가 남을 수 있다.

| 식별자 | 범위 | 쓰임 |
|--------|------|------|
| `requestId` | 요청 하나 | "방금 결제가 이상해요"라는 문의 추적 |
| `userId` | 사람 한 명 | 어떤 강좌를 보고 신청했는지 행동 분석 |

`userId`에는 이름이나 이메일 대신 가명 ID만 넣는다. 수업에서는 로그인 기능이 없어 `X-User-Id` 헤더로 흉내 냈다. 실제 서비스에서는 클라이언트가 보낸 값을 믿지 말고 서버가 인증 정보에서 꺼내야 한다.

### 4. `@Async`로 넘어가면 사라지는 MDC

결제 승인은 `@Async` 스레드에서 처리한다. MDC는 스레드마다 따로라서, 그대로 두면 "결제 완료됨" 로그에 `requestId`가 없다. 작업을 넘길 때 복사해 준다.

```java
@Bean
public TaskDecorator mdcTaskDecorator() {
    return task -> {
        Map<String, String> mdc = MDC.getCopyOfContextMap();   // 요청 스레드에서 실행
        return () -> {                                         // @Async 스레드에서 실행
            if (mdc != null) {
                MDC.setContextMap(mdc);
            }
            try {
                task.run();
            } finally {
                MDC.clear();
            }
        };
    };
}
```

복사하는 줄이 안쪽 람다가 아니라 **바깥**에 있어야 한다. 안쪽은 이미 다른 스레드라서 복사할 값이 없다. Spring Boot는 `TaskDecorator` 빈을 자동 구성한 비동기 실행기에 적용한다.

### 5. LogQL로 찾고 세기

LogQL은 Loki의 조회 언어다. 중괄호로 라벨을 고르고, `| json` 뒤에서 필드로 거른다.

```text
# 실패한 결제 찾기
{app="lms", level="WARN"}

# 요청 하나의 흐름 따라가기
{app="lms"} | json | requestId="응답 헤더의 X-Request-Id 값"

# 최근 1시간 동안 많이 본 강좌 3개
topk(3, sum by (courseId) (count_over_time({app="lms"} | json | event="강좌 조회됨" [1h])))

# 최근 1시간 동안 결제 실패로 놓친 금액
sum(sum_over_time({app="lms"} | json | event="결제 실패됨" | unwrap amount [1h]))
```

마지막 쿼리의 `unwrap`은 로그의 숫자 필드를 계산할 값으로 꺼낸다. "결제가 몇 건 실패했다"보다 "얼마를 놓쳤다"가 우선순위를 정하기 쉽다.

### 6. 실행 결과

k6로 트래픽을 보내고, 중간에 결제 시스템이 거절하도록 만들었다. 앱이 내보낸 지표를 확인한 값이다.

| 항목 | 값 |
|------|----|
| 결제 요청 | 374건 |
| 결제 완료 | 240건 |
| 결제 실패 | 134건 |
| WARN 로그 | 134건 |
| ERROR 로그 | 0건 |

**실패한 결제 수와 WARN 로그 수가 134건으로 같다.** 거절이 134번 일어나는 동안 ERROR는 한 건도 없었다. 정한 레벨 기준대로 로그가 남았다는 뜻이다.

## 헷갈렸던 부분

### 띄어쓰기 하나로 빠지는 로그

수강 신청 로그의 `event` 값을 나는 이렇게 적었다.

```java
log.atInfo().addKeyValue("event", "수강신청됨")
```

그런데 대시보드의 쿼리는 `수강 신청됨`으로 띄어 쓴다. 필드 비교는 글자가 정확히 같아야 하므로, 신청 374건의 로그는 이 쿼리에 걸리지 않는다. 컴파일도 되고 로그도 남아서 **오류 없이 숫자만 빠진다**.

이벤트 이름은 사람이 읽는 문장이 아니라 쿼리와 맺은 약속이다. 이런 값은 상수나 enum 한곳에 모아 두는 편이 안전하다.

### 라벨과 필드

| 구분 | 라벨 | 본문 필드 |
|------|------|-----------|
| 색인 | 된다 | 안 된다 |
| 맞는 값 | 종류가 적은 값 (`app`, `level`) | 종류가 많은 값 (`paymentId`, `userId`) |
| 쓰는 위치 | 중괄호 안 `{level="WARN"}` | `json` 단계 뒤 `paymentId="2"` |

### 로그 레벨을 정하는 두 곳

`logback-spring.xml`에는 root가 `INFO`인데 `application.yaml`에는 `warn`으로 적혀 있다. Spring Boot는 `logging.level` 값을 로깅 시스템에 적용하므로 실제 기준은 `application.yaml` 쪽이다.

```yaml
logging:
  level:
    root: warn          # 라이브러리는 경고 이상만
    com.wanted: info    # 우리 코드는 INFO부터
```

## 핵심 정리

- 메트릭은 "얼마나", 로그는 "왜, 어느 것이"에 답한다.
- 로그를 남기기 전에 레벨, key 이름, 거를 방법을 먼저 정한다.
- 비동기로 넘어가는 곳에서는 MDC를 직접 옮겨야 요청이 끊기지 않는다.

![판서: 프로젝트에 적용할 질문. 어떤 로그를 수집할지, 어떤 레벨로 수집할지, 나중에 어떻게 쓸지, 데이터 기반 의사결정을 어떻게 할지]({{ site.baseurl }}/assets/img/observability-log-questions.png)

내 프로젝트에 로그를 넣을 때는 판서의 네 질문부터 답해 보려고 한다. 어떤 로그를, 어떤 레벨로 모으고, 나중에 어떻게 쓰고, 어떤 결정에 쓸 것인가?

**더 학습하면 좋은 개념**

- **분산 추적(OpenTelemetry)**: `requestId`는 서버 하나 안에서만 이어진다. 서버가 여러 대가 되면 trace id를 서버 사이로 전달해야 한다.
- **로그 보존 기간(retention)**: 로그는 계속 쌓인다. 얼마나 오래 둘지 정해야 저장 비용을 관리할 수 있다.
- **개인정보 마스킹**: 로그는 여러 사람이 보고 지우기 어렵다. 남기기 전에 거르는 방법을 알아야 한다.

## 참고 자료

- [Grafana Loki - Labels](https://grafana.com/docs/loki/latest/get-started/labels/)
- [Grafana Loki - LogQL](https://grafana.com/docs/loki/latest/query/)
- [Loki4j Logback Appender](https://loki4j.github.io/loki-logback-appender/)
- [SLF4J 사용 설명서 - Fluent Logging API](https://www.slf4j.org/manual.html)
- [Logback - Mapped Diagnostic Context](https://logback.qos.ch/manual/mdc.html)
- [Spring Boot - Logging](https://docs.spring.io/spring-boot/reference/features/logging.html)
- [Spring Boot - Task Execution and Scheduling](https://docs.spring.io/spring-boot/reference/features/task-execution-and-scheduling.html)
