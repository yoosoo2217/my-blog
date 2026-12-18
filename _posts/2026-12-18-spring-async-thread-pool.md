---
title: "[Spring] @Async 비동기 처리와 스레드 풀"
date: 2026-12-18
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
---

## 학습 배경

상인회가 쿠폰을 발급하면 회원 2만 명에게 알림이 나간다. 알림 하나에 0.1초만 걸려도 2만 건이면 2,000초, 약 33분이다. 쿠폰 발급 버튼을 누른 상인은 알림이 다 나갈 때까지 응답을 기다려야 한다.

쿠폰 발급이 **메인 프로세스**라면 알림은 **부가 프로세스**다. 부가 작업 때문에 메인 작업의 응답이 늦어지는 문제를 Spring의 `@Async`로 풀어 보는 것이 이번 수업 내용이다.

> **TL;DR**
> - `@EnableAsync` + `@Async`를 붙이면 그 메서드는 요청 스레드가 아니라 스레드 풀의 다른 스레드에서 실행되고, 호출한 쪽은 기다리지 않고 바로 돌아간다.
> - 결과가 필요하면 반환 타입을 `CompletableFuture`로 하고 `join()`이나 `thenAccept()`로 받는다.
> - 비동기 작업은 성공했는지 바로 알 수 없다. 예외 처리와 재시도 정책을 함께 설계해야 한다.

환경: Spring Boot 4.2.0, Java 21, Spring Data JPA, MySQL 8.0, IntelliJ HTTP Client(`.http` 파일)

## 개념 이해

### 동기 방식의 한계

![동기 방식의 한계 수업 슬라이드]({{ site.baseurl }}/assets/img/spring-async-sync-limit.png)

동기 방식은 코드가 위에서 아래로 한 줄씩 흘러간다. 앞 줄이 끝나야 다음 줄이 실행된다.

```java
// 예시 코드 (수업 슬라이드)
public void 쿠폰발급() {
    쿠폰발급(); // 1줄
    알림발송(); // 2줄 -> 회원이 1억 명이라면?
}
```

2줄의 알림 발송이 오래 걸리면 쿠폰 발급 기능 전체가 느려진다. 수업에서는 해결 방향을 두 가지로 나눴다.

| 방향 | 하는 일 | 다루는 수업 |
|------|---------|-------------|
| 1) 이벤트로 분리 | 쿠폰 도메인이 알림 도메인을 직접 호출하지 않게 해서 결합도를 낮춘다 | 스프링 이벤트 ([도메인 간 강한 결합과 트랜잭션 롤백]({{ site.baseurl }}/2026-12-17-spring-domain-coupling-rollback.html)) |
| 2) 별도 스레드로 분리 | 알림 발송을 다른 스레드에 맡겨서 요청 스레드가 기다리지 않게 한다 | 이번 글 (`@Async`) |

### 프로세스와 스레드

![프로세스와 쓰레드 판서: Spring 앱을 run 하면 8080 프로세스 안에서 쓰레드(일꾼)들이 일한다]({{ site.baseurl }}/assets/img/spring-async-process-thread.png)

- **프로세스**: 실행 중인 프로그램. IntelliJ에서 Spring 앱의 run 버튼을 누르면 8080 포트를 쓰는 프로세스 하나가 뜬다.
- **스레드**: 프로세스 안에서 실제로 코드를 실행하는 일꾼. 한 프로세스 안에 여러 명이 있을 수 있다.

요청이 들어오면 톰캣의 요청 스레드(로그에 `nio-8080-exec-N`으로 찍힌다)가 컨트롤러부터 서비스까지 코드를 실행한다. 동기 방식에서는 이 일꾼 한 명이 알림까지 다 보내야 응답할 수 있다. 비동기 방식은 알림을 다른 일꾼(`async-N`)에게 넘기고 요청 스레드는 바로 응답한다.

## 동작 원리

`@Async`는 프록시(진짜 객체 앞에서 호출을 대신 받는 객체)로 동작한다.

```mermaid
sequenceDiagram
    participant C as Controller<br/>(nio-8080-exec-1)
    participant P as NotificationService 프록시
    participant E as 스레드 풀<br/>(ThreadPoolTaskExecutor)
    participant S as NotificationService<br/>(async-1)
    C->>P: sendAsync("홍길동")
    P->>E: 작업 제출
    P-->>C: 바로 반환
    C-->>C: 응답 (수 ms)
    E->>S: sendAsync("홍길동") 실행
    S-->>S: 2초 뒤 발송 완료 로그
```

1. 컨트롤러는 진짜 서비스가 아니라 스프링이 만든 프록시를 주입받는다.
2. 프록시는 `@Async` 메서드 호출을 가로채서 스레드 풀에 작업으로 넘기고 바로 돌아간다.
3. 스레드 풀의 스레드가 진짜 메서드를 실행한다.

이 기능은 `@EnableAsync`를 붙여야 켜진다. 빠뜨리면 `@Async`가 아무 일도 하지 않고, 메서드는 그냥 동기로 실행된다.

## 코드로 이해하기

![API 테스트 방식 3가지: swagger, postman, .http]({{ site.baseurl }}/assets/img/spring-async-api-test-tools.png)

API는 IntelliJ의 `.http` 파일로 테스트했다. 응답에 걸린 시간과 콘솔의 스레드 이름을 같이 비교하는 것이 핵심이다.

### 1. 동기와 비동기 비교

```java
@SpringBootApplication
@EnableAsync   // @Async 기능을 켠다
public class Section01Application {
    public static void main(String[] args) {
        SpringApplication.run(Section01Application.class, args);
    }
}
```

```java
@Slf4j
@Service
public class NotificationService {

    public void sendSync(String to) {
        sleep(2000);   // 알림 발송에 2초가 걸린다고 가정
        log.info("[알림] {} 에게 발송 완료", to);
    }

    @Async
    public void sendAsync(String to) {
        sleep(2000);
        log.info("[알림] {} 에게 발송 완료", to);
    }
    // ... 생략
}
```

```http
### 동기 : 응답까지 2초 (요청 스레드가 알림을 직접 보낸다.)
POST http://localhost:8080/notifications/sync?to=홍길동

### 비동기 : 응답까지 수 ms (알림은 async-N 스레드가 보낸다.)
POST http://localhost:8080/notifications/async?to=홍길동
```

| 요청 | 응답 시간 | 알림을 보낸 스레드 |
|------|-----------|--------------------|
| `/notifications/sync` | 약 2,000ms | `nio-8080-exec-N` (요청 스레드) |
| `/notifications/async` | 수 ms | `async-N` (스레드 풀) |

메서드 코드는 똑같고 `@Async` 한 줄만 다르다. 알림이 늦게 끝나는 것은 같지만, 사용자가 기다리는 시간은 2초에서 수 ms로 줄어든다.

### 2. 결과가 필요할 때: CompletableFuture

`void` 메서드는 결과를 돌려줄 수 없다. 비동기 작업의 결과가 필요하면 반환 타입을 `CompletableFuture<T>`로 한다. 지금은 비어 있지만, 작업이 끝나면 결과가 채워지는 상자라고 보면 된다.

```java
@Async
public CompletableFuture<String> send(String channel, String to) {
    sleep(2000);
    log.info("[알림] {} 에게 {} 발송 완료", to, channel);
    return CompletableFuture.completedFuture(channel + " 발송 완료");
}
```

```java
@PostMapping("/parallel")
public String parallel(@RequestParam String to) {
    long start = System.currentTimeMillis();
    CompletableFuture<String> email = notificationService.send("이메일", to);
    CompletableFuture<String> sms = notificationService.send("문자", to);
    String result = email.join() + ", " + sms.join();   // 둘 다 끝날 때까지 기다린다
    return result + " : 응답까지 " + (System.currentTimeMillis() - start) + "ms";
}
```

이메일과 문자가 서로 다른 스레드에서 동시에 실행되므로 2초 + 2초 = 4초가 아니라 약 2초에 응답한다. `join()`은 결과가 들어올 때까지 호출한 스레드를 멈춰 세운다. 그래서 이 API의 응답은 즉시 오지 않고 약 2초 뒤에 온다.

### 3. 외부 결제 시스템 호출

![결제 시스템과 우리 시스템 판서: 외부 시스템은 우리가 컨트롤할 수 없다]({{ site.baseurl }}/assets/img/spring-async-payment-system.png)

결제는 외부 결제 시스템에 요청(req)을 보내고 응답(res)을 받아야 끝난다. 이 구조에서 고민할 문제는 세 가지다.

1. 외부 시스템은 우리가 컨트롤할 수 없다.
2. 외부 시스템이 다운되면?
3. 외부 시스템에 요청이 몰려 응답이 늦어지면?

수업 예제의 가짜 결제 시스템은 응답에 3초가 걸린다. 수강생을 3초 동안 기다리게 하지 않으려고 흐름을 이렇게 나눴다.

```mermaid
sequenceDiagram
    participant U as 수강생
    participant C as PaymentController
    participant S as PaymentService
    participant G as PaymentGateway<br/>(async-N)
    U->>C: POST /payments
    C->>S: start() : 결제 INSERT (REQUESTED), 커밋
    C->>G: approve() 비동기 호출
    C-->>U: 202 Accepted (REQUESTED)
    G-->>G: 3초 대기
    G->>S: thenAccept → finish() : COMPLETED / FAILED
    U->>C: GET /payments/{paymentId} 로 결과 확인
```

```java
@PostMapping
@ResponseStatus(HttpStatus.ACCEPTED)
public Payment pay(@RequestParam Long enrollmentId, @RequestParam int amount) {
    Payment payment = paymentService.start(enrollmentId, amount);   // 결제 시작됨 (커밋까지 끝남)

    paymentGateway.approve(payment.getPaymentId(), payment.getAmount())
            // 비동기 작업이 끝나면 전달된 true/false 로 결제 상태를 UPDATE 한다
            .thenAccept(approved -> paymentService.finish(payment.getPaymentId(), approved));

    return payment;   // 결제 시스템을 기다리지 않고 바로 응답
}
```

```java
@Async
public CompletableFuture<Boolean> approve(Long paymentId, int amount) {
    log.info("[결제 시스템] 승인 요청 - paymentId={}, amount={} (3초 소요)", paymentId, amount);
    try {
        Thread.sleep(3000);   // 3초 간의 지연을 의도적으로 발생
    } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
    }
    return CompletableFuture.completedFuture(!failMode);
}
```

여기서는 `join()` 대신 `thenAccept()`를 썼다. `join()`은 결과를 기다리지만 `thenAccept()`는 "결과가 오면 이걸 해 줘"라고 예약만 하고 바로 넘어간다. 덕분에 컨트롤러는 즉시 `202 Accepted`를 돌려주고, 결과 반영(`finish()`)은 3초 뒤 비동기 스레드에서 일어난다.

| 순서 | 요청 | 결과 |
|------|------|------|
| 1 | `POST /payments?enrollmentId=1&amount=100000` | 202, `REQUESTED` |
| 2 | 3초 뒤 `GET /payments/{paymentId}` | `COMPLETED` |
| 3 | `PUT /payment-gateway/fail-mode?enabled=true` 후 다시 결제 | 3초 뒤 조회하면 `FAILED` |

`start()`의 트랜잭션이 커밋된 뒤에 결제 시스템을 호출하는 순서도 중요하다. 커밋 전에 다른 스레드가 결제를 조회하면 아직 저장되지 않은 데이터라 찾을 수 없다.

### 4. 스레드 풀 설정

`@Async` 작업을 실행하는 스레드는 스프링 부트가 만들어 주는 `ThreadPoolTaskExecutor`에서 나온다. 수업에서는 동작을 눈으로 보려고 풀을 일부러 작게 잡았다.

```yaml
spring:
  task:
    execution:
      thread-name-prefix: async-
      pool:
        core-size: 2
        queue-capacity: 10
        max-size: 4
```

```mermaid
flowchart LR
    A[작업 도착] --> B{실행 중 스레드 < core-size 2?}
    B -->|Yes| C[새 스레드로 실행]
    B -->|No| D{큐에 자리 있음? 10칸}
    D -->|Yes| E[큐에서 대기]
    D -->|No| F{스레드 < max-size 4?}
    F -->|Yes| G[스레드 추가해 실행]
    F -->|No| H[거절 TaskRejectedException]
```

| 요청 | 처리 |
|------|------|
| `/notifications/bulk?count=10` | 스레드 2개가 실행, 8건은 큐에서 대기. 콘솔에 `async-1`, `async-2`만 보인다 |
| `/notifications/bulk?count=20` | 2건 실행 + 10건 큐 대기 → 큐가 차서 스레드를 4개까지 늘려 2건 더 실행 → 남은 6건은 거절 |

설정하지 않으면 core 8개에 큐가 무제한이다. 큐가 끝없이 받아 주니 max-size까지 스레드가 늘어날 일도 없고, 작업이 쌓이기만 한다. ([Spring Boot - Task Execution and Scheduling](https://docs.spring.io/spring-boot/reference/features/task-execution-and-scheduling.html))

## 헷갈렸던 부분

![비동기 작업에서 가장 유의해야 할 점 슬라이드: 일꾼이 농땡이를 피우는지 감시할 수 없다]({{ site.baseurl }}/assets/img/spring-async-caution-workers.png)

처음에는 "일꾼한테 나눠 주면 무조건 빨라지니 좋은 기술"이라고만 생각했다. 그런데 작업을 넘긴다는 것은 그 일꾼이 제대로 일했는지 바로 확인할 수 없다는 뜻이기도 하다.

### void 비동기 메서드의 예외는 호출한 쪽에 오지 않는다

```java
@Async
public void sendWithError(String to) {
    sleep(500);
    throw new IllegalStateException(to + " 에게 알림 발송 실패");
}
```

이 메서드를 호출한 API는 **성공 응답**을 받는다. 예외는 이미 응답이 끝난 뒤 다른 스레드에서 터지기 때문이다. 콘솔에 `Unexpected exception occurred invoking async method` 로그만 남는다. 반환 타입이 `CompletableFuture`라면 예외가 그 안에 담겨 `join()`이나 `exceptionally()`로 받을 수 있다.

### 같은 클래스 안에서 부르면 @Async가 동작하지 않는다 (self-invocation)

```java
public void sendTwice(String to) {
    sendAsync(to);   // this.sendAsync() : 프록시를 거치지 않는다
    sendAsync(to);
}
```

`@Async`는 프록시가 호출을 가로채야 동작한다. 같은 클래스 안에서 `this.sendAsync()`로 부르면 프록시를 건너뛰므로 요청 스레드에서 2초씩 두 번, 약 4초가 걸린다. `@Transactional`이 같은 클래스 내부 호출에서 적용되지 않는 것과 같은 이유다.

| 구분 | 컨트롤러 → `sendAsync()` | 서비스 내부 `sendTwice()` → `sendAsync()` |
|------|--------------------------|--------------------------------------------|
| 프록시 경유 | O | X |
| 실행 스레드 | `async-N` | `nio-8080-exec-N` |
| 응답 시간 | 수 ms | 약 4,000ms |

### 그래서 비동기 작업에 필요한 것

![비동기 작업 유의점 슬라이드: 1. 예외처리 2. 재시도 정책]({{ site.baseurl }}/assets/img/spring-async-caution-retry.png)

비동기 작업은 성공 여부를 확실하게 알 수 없다. 그래서 두 가지를 함께 설계해야 한다.

1. **예외 처리**: 실패를 로그로만 흘려보내지 않고 상태(`FAILED`)로 남긴다.
2. **재시도 정책**: 결제 시스템 응답을 기다리는 중에 서버가 꺼지면, 메모리에서 기다리던 작업은 사라지고 결제는 `REQUESTED`로 남는다. 일정 시간 이상 `REQUESTED`로 남은 결제를 스케줄러가 다시 확인해서 보완한다. (다음 수업 section03에서 다룬다)

## 핵심 정리

- `@EnableAsync`로 기능을 켜고 `@Async`를 붙이면 메서드가 스레드 풀의 다른 스레드에서 실행된다. 요청 스레드는 기다리지 않는다.
- 결과가 필요하면 `CompletableFuture`를 반환한다. 기다려야 하면 `join()`, 결과가 오면 처리만 하면 되면 `thenAccept()`를 쓴다.
- `@Async`는 프록시 기반이라 같은 클래스 안에서 부르면 동작하지 않는다.
- 스레드 풀은 core → 큐 → max → 거절 순으로 작업을 받는다. 기본값은 큐가 무제한이라 직접 설정하는 편이 안전하다.
- 비동기 작업은 실패를 바로 알 수 없으므로 예외 처리와 재시도 정책이 함께 필요하다.

**더 학습하면 좋은 개념**

- **`AsyncUncaughtExceptionHandler`**: `void` 비동기 메서드에서 난 예외를 로그 대신 직접 처리하는 방법. 알림 실패를 기록하거나 재시도하려면 필요하다.
- **`@TransactionalEventListener` + `@Async`**: 이벤트로 도메인을 나누고(방향 1) 비동기로 실행(방향 2)하는 조합. 오늘 수업 두 방향이 합쳐지는 지점이다.
- **`@Scheduled`**: `REQUESTED`로 남은 결제를 주기적으로 확인하는 스케줄러의 기반 기능. 재시도 정책을 구현할 때 쓴다.
- **가상 스레드(Virtual Thread)**: Java 21부터 쓸 수 있는 가벼운 스레드. Spring Boot에서 켜면 `@Async` 실행기가 바뀌므로, 스레드 풀 설정과 어떻게 다른지 알아 둘 만하다.

## 참고 자료

- [Spring Framework - Annotation Support for Scheduling and Asynchronous Execution](https://docs.spring.io/spring-framework/reference/integration/scheduling.html#scheduling-annotation-support)
- [Spring Boot - Task Execution and Scheduling](https://docs.spring.io/spring-boot/reference/features/task-execution-and-scheduling.html)
- [Java SE 21 - CompletableFuture](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/concurrent/CompletableFuture.html)
