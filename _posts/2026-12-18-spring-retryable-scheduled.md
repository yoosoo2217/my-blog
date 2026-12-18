---
title: "[Spring] @Retryable 재시도와 @Scheduled 재확인"
date: 2026-12-18
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
---

## 학습 배경

[@Async 비동기 처리와 스레드 풀]({{ site.baseurl }}/2026-12-18-spring-async-thread-pool.html)을 정리하면서 마지막에 "비동기 작업에는 예외 처리와 재시도 정책이 필요하다"고 적었다. 그런데 정작 재시도를 **어떻게** 하는지는 수업 범위(2교시)를 넘어서 적지 못했다.

그래서 수업 저장소의 section03 코드와 비동기 학습 노트를 따로 읽으며 혼자 정리했다. 질문은 하나다. 외부 결제 시스템이 응답을 안 주면, 결제는 어떻게 끝을 내야 할까?

> **TL;DR**
> - 일시적 장애(응답 시간 초과)는 `@Retryable`로 **지금** 몇 번 더 시도한다. 업무상 거절(카드 한도 초과)은 재시도하지 않는다.
> - 재시도를 다 써도 응답이 없으면 실패로 단정하지 않고 `REQUESTED`로 남긴다. `@Scheduled` 스케줄러가 **나중에** 결과를 조회해서 마무리한다.
> - 같은 결제가 두 번 반영되지 않도록 결제 시스템과 우리 쪽 모두 멱등하게 만든다.

환경: Spring Boot 4.2.0 (Spring Framework 7), Java 21, Spring Data JPA, MySQL 8.0

## 개념 이해

### 응답 시간 초과는 "실패"가 아니라 "모름"이다

가장 먼저 바뀐 생각이 이것이다. 처음에는 결제 시스템이 응답을 안 주면 결제가 실패한 것이라고 생각했다. 하지만 요청은 결제 시스템에 도착해서 이미 승인됐는데, 응답만 돌아오지 못했을 수도 있다.

| 실패 종류 | 예 | 다시 하면? | 재시도 |
|-----------|----|------------|--------|
| 일시적 장애 | 응답 시간 초과, 연결 끊김 | 잠시 뒤에 성공할 수 있다 | O |
| 업무상 거절 | 카드 한도 초과 | 몇 번을 해도 결과가 같다 | X |

그래서 재시도 정책은 두 겹으로 나뉜다.

| 구분 | 도구 | 언제 | 실행 스레드 |
|------|------|------|-------------|
| 바로 재시도 | `@Retryable` | 지금, 몇 초 안에 | `async-N` |
| 나중에 재확인 | `@Scheduled` | 재시도를 다 써도 안 될 때, 서버가 꺼졌다 켜졌을 때 | `scheduling-1` |

### 멱등성 (Idempotency)

같은 요청을 여러 번 보내도 한 번 보낸 것과 결과가 같은 성질이다. 응답 시간 초과 뒤에 재시도하면, 이미 승인된 결제를 한 번 더 요청하게 된다. 멱등하지 않으면 **두 번 결제**된다.

그래서 `paymentId`를 멱등 키로 보낸다. 결제 시스템은 이미 처리한 `paymentId`라면 다시 결제하지 않고 처음 결과를 그대로 돌려준다.

## 동작 원리

```mermaid
flowchart TD
    A[POST /payments] --> B[결제 INSERT REQUESTED, 커밋]
    B --> C[202 Accepted 응답]
    B --> D[approve 비동기 호출]
    D --> E{응답 시간 초과?}
    E -->|No| F[finish: COMPLETED 또는 FAILED]
    E -->|Yes| G{재시도 남음? 최대 3번}
    G -->|Yes| H[0.5초, 1초, 2초 기다렸다 다시 호출] --> E
    G -->|No| I[REQUESTED 로 남김]
    I --> J[스케줄러: 5초마다 15초 넘은 REQUESTED 조회]
    J --> K[결제 시스템에 결과 조회 후 finish]
```

## 코드로 이해하기

### 1. 기능 켜기

```java
@EnableAsync
@EnableScheduling          // @Scheduled
@EnableResilientMethods    // @Retryable
@SpringBootApplication
public class Section03Application {
    public static void main(String[] args) {
        SpringApplication.run(Section03Application.class, args);
    }
}
```

`@Retryable`은 Spring Framework 7에서 코어에 들어온 기능이다(`org.springframework.resilience.annotation`). 예전처럼 별도 라이브러리인 Spring Retry를 추가하지 않아도 된다. `@Async`와 마찬가지로 `@Enable...`을 빠뜨리면 오류 없이 그냥 동작하지 않는다.

### 2. 바로 재시도: @Retryable

```java
@Async
@Retryable(includes = GatewayTimeoutException.class, maxRetries = 3, delay = 500, multiplier = 2)
public CompletableFuture<Boolean> approve(Long paymentId, int amount) {
    log.info("[결제 시스템] 승인 요청 - paymentId={}", paymentId);
    sleep(1000);

    // 같은 paymentId 는 한 번만 처리한다 (멱등)
    boolean approved = results.computeIfAbsent(paymentId, id -> !rejectMode);

    if (timeoutCount.getAndUpdate(n -> Math.max(0, n - 1)) > 0) {
        throw new GatewayTimeoutException(paymentId);
    }
    return CompletableFuture.completedFuture(approved);
}
```

| 속성 | 값 | 의미 |
|------|----|------|
| `includes` | `GatewayTimeoutException.class` | 이 예외일 때만 재시도한다. 다른 예외는 바로 실패한다 |
| `maxRetries` | `3` | 재시도 횟수. 첫 호출은 세지 않으므로 최대 4번 호출된다 |
| `delay` | `500` | 첫 재시도 전 0.5초 기다린다 |
| `multiplier` | `2` | 기다리는 시간을 0.5초 → 1초 → 2초로 늘린다 (지수 백오프) |

간격을 늘리는 이유는 장애가 난 시스템에 요청을 쏟아부어 더 힘들게 만들지 않기 위해서다. `jitter`를 주면 간격을 조금씩 흩뜨려서 여러 요청이 같은 순간에 몰려 재시도하는 것도 막을 수 있다.

`@Async`와 함께 썼기 때문에 재시도도 비동기 스레드 안에서 일어난다. 사용자는 이미 202를 받았으니 기다리지 않는다. 대신 재시도하는 몇 초 동안 `async` 스레드 하나를 계속 붙잡고 있다. 지난 글에서 스레드 풀을 2~4개로 잡았던 것을 생각하면 가볍게 볼 비용이 아니다.

응답 시간 초과를 2번 걸고 결제했을 때 콘솔에는 `async-1` 스레드 하나에서 "승인 요청"이 3번 찍히고, "결제 처리"는 한 번만 찍힌다. 멱등 키 덕분이다.

### 3. 재시도를 다 썼을 때: 실패로 단정하지 않기

```java
paymentGateway.approve(paymentId, payment.getAmount())
        .thenAccept(approved -> paymentService.finish(paymentId, approved))
        .exceptionally(e -> {
            // 재시도를 다 써도 응답이 없다 = 결과를 모른다 -> REQUESTED 로 남긴다
            log.warn("[결제] 재시도 모두 실패 ({}) -> 스케줄러가 다시 확인한다.", e.getCause().getMessage());
            return null;
        });
```

`exceptionally()`는 지난 글에서 "예외를 받을 수 있다"고만 적고 넘어간 메서드다. 여기서는 예외를 받아도 `FAILED`로 바꾸지 않는다는 점이 핵심이다. 응답이 없었을 뿐 결제 시스템은 승인했을 수 있기 때문이다.

### 4. 우리 쪽도 멱등하게

```java
public void finish(boolean approved) {
    if (status != Status.REQUESTED) {
        return;   // 이미 마무리된 결제는 바꾸지 않는다
    }
    this.status = approved ? Status.COMPLETED : Status.FAILED;
}
```

재시도와 스케줄러가 같은 결제를 두 번 반영해도 결과가 바뀌지 않는다. 결제 시스템(멱등 키)과 우리 엔티티(상태 확인) 양쪽에서 중복을 막는 구조다.

### 5. 나중에 재확인: @Scheduled

```java
@Scheduled(fixedDelay = 5000)
@Transactional
public void recheckRequestedPayments() {
    List<Payment> payments = paymentRepository.findByStatusAndRequestedAtBefore(
            Payment.Status.REQUESTED, LocalDateTime.now().minusSeconds(15));

    for (Payment payment : payments) {
        Boolean approved = paymentGateway.findResult(payment.getPaymentId());
        // 결제 시스템에 기록이 없다 = 요청이 도착하지 않았다 = 돈이 빠져나가지 않았다 -> 실패
        payment.finish(Boolean.TRUE.equals(approved));
    }
}
```

15초는 재시도에 걸리는 최대 시간(호출 4번 × 1초 + 대기 3.5초 ≈ 7.5초)보다 넉넉하게 잡은 값이다. 아직 재시도 중인 결제를 스케줄러가 건드리지 않게 하려는 것이다.

| 옵션 | 동작 | 언제 쓰나 |
|------|------|-----------|
| `fixedDelay = 5000` | 이전 실행이 **끝나고** 5초 뒤 | 작업이 길어져도 겹치면 안 될 때 |
| `fixedRate = 5000` | 이전 실행이 **시작하고** 5초마다 | 일정한 주기가 중요할 때 |
| `cron = "0 0 3 * * *"` | 정해진 시각 (초 분 시 일 월 요일) | 매일 새벽 3시 정산처럼 시각이 정해진 작업 |

## 헷갈렸던 부분

### `Boolean` null을 `boolean`에 넘기면 NPE

처음 코드를 읽을 때 스케줄러 부분이 `payment.finish(approved)`로 되어 있었다. 주석은 "기록이 없으면(null) 실패로 처리한다"인데, `finish()`의 파라미터는 기본형 `boolean`이다. `null`인 `Boolean`을 넘기면 언박싱 과정에서 `NullPointerException`이 난다.

더 곤란한 점은 이 메서드에 `@Transactional`이 붙어 있다는 것이다. 한 건에서 예외가 나면 그 회차에 처리한 다른 결제까지 전부 롤백되고, 5초 뒤 같은 결제에서 또 터진다. 그래서 위 코드처럼 `Boolean.TRUE.equals(approved)`로 바꿔 null을 `false`로 다루게 했다. 지난 글의 "비동기 작업은 실패를 바로 알 수 없다"는 말이 스케줄러에도 그대로 적용된다. 이 예외는 응답이 아니라 `scheduling-1` 스레드 로그에만 남는다.

### 스케줄러의 한계

- 스케줄러 스레드는 기본 1개(`scheduling-1`)다. 작업 하나가 오래 걸리면 다른 `@Scheduled` 작업도 밀린다. `spring.task.scheduling.pool.size`로 늘릴 수 있다.
- 서버를 여러 대 띄우면 모든 서버에서 동시에 실행된다. 실무에서는 ShedLock 같은 도구로 한 서버만 실행하게 한다.
- 서버가 꺼졌다 켜지는 경우도 이 스케줄러가 정리한다. 메모리에서 기다리던 비동기 작업은 사라지지만, DB에 `REQUESTED`로 남은 결제는 재시작 뒤에 다시 조회된다.

## 핵심 정리

- 재시도할 실패(일시적 장애)와 재시도하지 않을 실패(업무상 거절)를 먼저 나눈다.
- `@Retryable`은 지금 다시 시도하고, `@Scheduled`는 나중에 결과를 조회해서 마무리한다. 둘은 대체 관계가 아니라 이어지는 단계다.
- 응답 시간 초과는 "모름"이다. 실패로 단정하지 말고, 재시도 전에 멱등성부터 확보한다.

**더 학습하면 좋은 개념**

- **서킷 브레이커(Circuit Breaker)**: 장애가 계속되면 재시도조차 멈추는 패턴. 지수 백오프의 다음 단계다. Spring Framework 7의 `@ConcurrencyLimit`, Resilience4j와 함께 보면 좋다.
- **멱등 키(Idempotency-Key) 헤더**: 실제 PG사 API가 중복 결제를 막는 방식. 이번 예제의 `paymentId`가 맡은 역할이다.
- **ShedLock**: 여러 서버에서 같은 스케줄러가 동시에 도는 것을 막는 분산 락 라이브러리.
- **트랜잭셔널 아웃박스 패턴**: "DB 저장"과 "외부 호출"을 안전하게 잇는 방법. 서버가 꺼져도 보낼 일을 잃지 않는다.

## 참고 자료

- [Spring Framework - Resilience Features (@Retryable)](https://docs.spring.io/spring-framework/reference/core/resilience.html)
- [Spring Framework - Annotation Support for Scheduling and Asynchronous Execution](https://docs.spring.io/spring-framework/reference/integration/scheduling.html#scheduling-annotation-support)
- [Spring Boot - Task Execution and Scheduling](https://docs.spring.io/spring-boot/reference/features/task-execution-and-scheduling.html)
