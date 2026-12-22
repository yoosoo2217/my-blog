---
title: "[Spring] 커스텀 메트릭으로 비즈니스 지표 수집하기"
date: 2026-12-22
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
---

## 학습 배경

[Actuator]({{ site.baseurl }}/spring-actuator-health-metrics.html)를 켜면 CPU와 메모리는 보인다. 하지만 "결제 도메인이 느린가?", "결제 성공률은 얼마인가?"에는 답하지 못한다. 우리 서비스에서 무엇이 중요한지는 프레임워크가 모르기 때문이다.

![금일 핵심 키워드 판서: 운영 위주의 개발자, actuator의 시스템 지표, 데이터 기반 의사결정을 위한 핵심 비즈니스 지표 설계, AOP와 Interceptor를 통한 모듈화, 커스텀 메트릭 구현]({{ site.baseurl }}/assets/img/observability-today-keywords.png)

> **TL;DR**
> - 데이터로 의사결정을 하려면 시스템 지표에 **비즈니스 지표**를 더해야 한다.
> - 측정 코드를 API마다 넣지 않고 Interceptor, AOP, `@RestControllerAdvice`로 모은다.
> - 결제 성공과 실패처럼 의미를 도메인만 아는 값은 도메인 코드에서 직접 센다.

환경: Spring Boot 4.2.0, Java 21, Micrometer, Spring AOP(`spring-boot-starter-aspectj`). 응답 예시는 실습 프로젝트를 실행해서 받은 값이다.

## 개념 이해

### 1. API마다 측정 코드를 넣으면 생기는 일

처음에는 `CourseController`에 `MeterRegistry`를 주입해 시간을 재려고 했다. `MeterRegistry`는 메트릭을 등록하고 보관하는 저장소다. 그런데 이 방식이면 API가 늘 때마다 같은 코드를 반복해야 한다. 조회 로직과 측정 로직도 섞인다. 그래서 측정만 하는 `metrics` 패키지를 따로 만들었다.

![metrics 패키지 구조: ApiExceptionHandler는 전역 예외처리, ApiMetricsInterceptor는 인터셉터, ExternalSystem은 커스텀 어노테이션, MetricsAspect는 AOP]({{ site.baseurl }}/assets/img/observability-metrics-package.png)

### 2. 무엇을 어디서 셀 것인가

| 세는 곳 | 메트릭 | 답하는 질문 |
|---------|--------|-------------|
| Interceptor | `lms.api` | 어느 도메인의 API가 느린가? |
| AOP (`*Service`) | `lms.command` | 어느 비즈니스 동작이 느린가? |
| AOP (`@ExternalSystem`) | `lms.external` | 외부 시스템이 느려졌는가? |
| `@RestControllerAdvice` | `lms.api.errors` | 어떤 오류가 얼마나 나는가? |
| 도메인 코드 | `lms.payment.results` | 결제가 얼마나 성공하는가? |

메트릭 종류는 두 가지를 썼다. **Counter**는 늘어나기만 하는 횟수이고, **Timer**는 횟수와 걸린 시간을 함께 기록한다.

## 동작 원리

![요청 흐름 판서: 요청은 Servlet Container의 Filter와 DispatcherServlet을 지나 IoC Container의 Interceptor, AOP, Controller, Service, Repository로 이어진다]({{ site.baseurl }}/assets/img/observability-filter-interceptor-aop.png)

요청은 Filter → DispatcherServlet → Interceptor → Controller → Service 순서로 들어간다. 판서에서 체크한 Interceptor와 AOP가 오늘 측정 코드를 넣은 자리다.

| 구분 | Interceptor | AOP |
|------|-------------|-----|
| 끼어드는 곳 | 컨트롤러 실행 전과 응답이 끝난 뒤 | 스프링 빈의 메서드 앞뒤 |
| 아는 것 | URL, HTTP 메서드, 상태 코드 | 클래스, 메서드, 예외 |
| 웹 요청이 아닌 실행 | 못 본다 | 본다 |
| 어울리는 일 | 모든 API에 똑같이 적용 | 골라낸 메서드에만 적용 |

세 번째 줄이 둘을 함께 쓴 이유다. 실습의 결제는 바로 202로 응답하고, 3초 뒤 `@Async` 스레드에서 완료 처리를 한다. 이때 웹 요청은 이미 끝나서 Interceptor가 관여할 수 없지만 AOP는 `finish()`를 잴 수 있다.

```mermaid
sequenceDiagram
    participant C as Client
    participant I as Interceptor
    participant S as PaymentService
    participant G as 결제 시스템
    C->>I: POST /payments
    I->>S: start() (AOP가 측정)
    S-->>I: 결제 시작됨
    I-->>C: 202 (lms.api 기록)
    Note over S,G: 여기부터 @Async 스레드
    G->>G: approve() 3초 (AOP가 측정)
    G->>S: finish() (AOP가 측정)
```

## 코드로 이해하기

### 1. Interceptor: 모든 API의 시간

`preHandle`에서 시작 시각을 요청에 담고, `afterCompletion`에서 꺼내 기록한다.

```java
@Override
public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
    request.setAttribute(SAMPLE, Timer.start(meterRegistry));
    return true;
}

@Override
public void afterCompletion(HttpServletRequest request, HttpServletResponse response, Object handler, Exception ex) {
    if (!(handler instanceof HandlerMethod method)) {
        return;
    }
    Timer timer = Timer.builder("lms.api")
            .tag("domain", StringUtils.unqualify(method.getBeanType().getPackageName()))
            .tag("api", request.getMethod() + " " + request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE))
            .tag("status", String.valueOf(response.getStatus()))
            .register(meterRegistry);
    ((Timer.Sample) request.getAttribute(SAMPLE)).stop(timer);
}
```

`afterCompletion`은 요청 처리가 모두 끝난 뒤 실행되므로, 예외 처리기가 정한 상태 코드까지 담을 수 있다. `domain` 태그는 컨트롤러의 패키지 이름(`course`, `enrollment`, `payment`)에서 꺼낸다. 도메인별로 패키지를 나눠 둔 덕분에 따로 적을 필요가 없다.

### 2. AOP: 서비스 메서드와 외부 호출

```java
@Around("within(com.wanted.lms..*Service)")
public Object command(ProceedingJoinPoint joinPoint) throws Throwable {
    String domain = StringUtils.unqualify(joinPoint.getSignature().getDeclaringType().getPackageName());
    return record(joinPoint, "lms.command", "domain", domain, "command", joinPoint.getSignature().getName());
}

@Around("@annotation(externalSystem)")
public Object external(ProceedingJoinPoint joinPoint, ExternalSystem externalSystem) throws Throwable {
    return record(joinPoint, "lms.external", "system", externalSystem.value());
}

private Object record(ProceedingJoinPoint joinPoint, String name, String... tags) throws Throwable {
    Timer.Sample sample = Timer.start(meterRegistry);
    String exception = "none";
    try {
        return joinPoint.proceed();
    } catch (Throwable e) {
        exception = e.getClass().getSimpleName();
        throw e; // 측정만 하고 예외는 그대로 넘긴다
    } finally {
        sample.stop(Timer.builder(name).tags(tags).tags("exception", exception).register(meterRegistry));
    }
}
```

첫 번째는 **이름 규칙**으로, 두 번째는 **어노테이션**으로 대상을 고른다. 외부 시스템 호출은 어느 클래스에 있을지 모르므로 `@ExternalSystem("payment-gateway")`를 만들어 붙였다. 다른 외부 시스템이 생겨도 어노테이션 한 줄이면 측정된다.

### 3. `@RestControllerAdvice`: 오류를 구분해서 세기

```java
HttpStatus status = switch (e) {
    case IllegalStateException ignored -> HttpStatus.CONFLICT;   // 정책이 막았다 (정원 초과)
    case NoSuchElementException ignored -> HttpStatus.NOT_FOUND; // 없는 강좌, 수강, 결제
    default -> HttpStatus.INTERNAL_SERVER_ERROR;                  // 진짜 서버 오류
};
meterRegistry.counter("lms.api.errors",
        "domain", domain,
        "status", String.valueOf(status.value()),
        "exception", e.getClass().getSimpleName()).increment();
return ProblemDetail.forStatusAndDetail(status, e.getMessage());
```

같은 요청을 적용 전(모듈 1)과 후(모듈 2)에 보낸 결과다.

| 요청 | 적용 전 | 적용 후 |
|------|---------|---------|
| 정원이 찬 강좌 신청 | 500 | 409 |
| 없는 수강을 결제 | 500 | 404 |
| 서버 오류(5xx)로 세어진 수 | 2 | 0 |

서버 오류율은 `5xx 수 ÷ 전체 요청 수`다. 정상적인 거절이 빠져야 이 비율이 올랐을 때 진짜 장애라고 볼 수 있다.

### 4. 도메인 코드: 결제 성공과 실패

```java
meterRegistry.counter("lms.payment.results", "result", approved ? "completed" : "failed").increment();
```

이 한 줄은 `PaymentService.finish()` 안에 있다. 결제 시스템이 결제를 거절해도 API는 이미 202로 성공했고, 예외도 나지 않는다. Interceptor와 Advice가 보기에는 아무 문제가 없다. **무엇이 실패인지는 도메인만 알기 때문에** 여기서는 직접 센다.

```text
결제 성공률 = completed ÷ (completed + failed)
```

## 헷갈렸던 부분

### 태그에 실제 id를 넣으면 안 된다

`api` 태그에 `/payments/1`이 아니라 `/payments/{paymentId}`를 넣었다. 메트릭은 태그 값의 조합마다 따로 저장된다. id를 그대로 넣으면 결제 건수만큼 시계열이 생겨 메모리를 계속 차지한다. Micrometer 문서도 사용자 입력에서 온 태그 값이 이런 폭증을 일으킬 수 있다고 경고한다.

### 메트릭 조회가 404라고 고장은 아니다

`lms.api.errors?tag=status:500`을 조회하니 404가 나왔다. 주소가 틀린 것이 아니라 500 오류가 한 번도 없어서였다. 이 코드의 Counter와 Timer는 처음 기록할 때 만들어진다.

### 예외가 났다고 모두 같은 실패가 아니다

| 상황 | API 응답 | 잡는 곳 |
|------|----------|---------|
| 정원 초과 | 409 | Advice, Interceptor, AOP |
| 처리하지 못한 예외 | 500 | Advice, Interceptor |
| 결제 거절 | 202 | 도메인 코드 |

### 같은 클래스 안의 호출은 AOP가 못 본다

Spring AOP는 프록시로 동작한다. 서비스 메서드가 `this`로 자기 메서드를 부르면 프록시를 거치지 않아 측정되지 않는다. 지표에 빠진 메서드가 있다면 먼저 확인할 부분이다.

## 핵심 정리

- 시스템 지표는 서버가 건강한지를, 비즈니스 지표는 서비스가 제 역할을 하는지를 알려 준다.
- 모든 API에 공통이면 Interceptor, 골라낸 메서드면 AOP, 오류 분류는 Advice, 의미가 필요한 값은 도메인 코드에서 센다.
- 상태 코드를 바르게 나눠야 오류율을 믿을 수 있다.
- 태그에는 값의 종류가 정해진 것만 넣는다.

**더 학습하면 좋은 개념**

- **Prometheus의 `histogram_quantile`**: 구간별 개수로 p95를 계산한다. 실습 설정의 `percentiles-histogram`이 이를 위한 준비다.
- **알람 기준 설계**: 결제 성공률이 몇 % 아래면 알릴지 정해야 지표가 행동으로 이어진다.
- **SLI와 SLO**: 측정하는 값과 목표치를 구분하는 개념이다. 핵심 지표를 고르는 기준이 된다.
- **부하 테스트(k6)**: 트래픽을 만들어 지표가 어떻게 변하는지 미리 확인할 수 있다.

## 참고 자료

- [Spring Framework - Interception](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-servlet/handlermapping-interceptor.html)
- [Spring Framework - Proxying Mechanisms](https://docs.spring.io/spring-framework/reference/core/aop/proxying.html)
- [Spring Boot - Metrics](https://docs.spring.io/spring-boot/reference/actuator/metrics.html)
- [Micrometer - Naming Meters](https://docs.micrometer.io/micrometer/reference/concepts/naming.html)
- [Micrometer - Timers](https://docs.micrometer.io/micrometer/reference/concepts/timers.html)
