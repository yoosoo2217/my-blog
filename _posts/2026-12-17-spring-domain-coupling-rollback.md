---
title: "[Spring] 도메인 간 강한 결합과 트랜잭션 롤백"
date: 2026-12-17
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
  - JPA
---

## 학습 배경

결제는 끝났는데 알림 문자 하나 못 보냈다고 결제까지 취소된다면? 오늘 수업에서 실제로 이 상황을 만들어 봤다. 예제는 수강 신청 서비스(LMS)다. 수강생이 결제하면 수강이 승인되고 결제 완료 알림이 간다.

결제, 수강, 알림은 서로 다른 바운디드 컨텍스트(각자 자기 규칙과 데이터를 가진 업무 영역)다. 이벤트 스토밍 보드의 컨텍스트 맵에서도 "결제 → 수강 관리는 이벤트로 연결한다"고 정했다. 그런데 이번 실습은 일부러 이벤트 없이, 결제 코드가 수강과 알림을 **직접 호출**하게 만들었다. 이벤트가 왜 필요한지 먼저 몸으로 느껴 보기 위해서다.

> **TL;DR**
> - 결제 서비스가 수강 서비스와 알림 서비스를 필드로 주입받아 직접 호출하면, 세 컨텍스트의 로직이 **하나의 트랜잭션**에 묶인다.
> - 알림 하나가 실패해도 이미 끝난 결제 INSERT와 수강 승인까지 전부 롤백된다.
> - 결제 서비스는 결제 이후에 할 일이 늘어날 때마다 수정되어야 한다. 이 두 문제를 푸는 것이 다음 시간에 배울 스프링 이벤트다.

환경: Spring Boot 4.2.0, Java 21, Spring Data JPA, MySQL 8.0, IntelliJ HTTP Client(`.http` 파일)

## 개념 이해

### 도메인 간 강한 결합이란

![도메인 간의 강한 결합 시 문제 수업 슬라이드]({{ site.baseurl }}/assets/img/spring-event-coupling-problem.png)

수업 슬라이드를 문장으로 옮기면 이렇다.

> 하나의 트랜잭션에 각각의 바운디드 컨텍스트 도메인 로직들이 섞여 있기 때문에, 하나의 로직만 오류가 발생하더라도 정상적인 동작을 하는 로직도 전부 롤백이 된다.

여기서 "강한 결합"은 한 클래스가 다른 컨텍스트의 클래스를 직접 알고 호출하는 상태다. 이번 예제에서는 결제 서비스가 그렇다.

| 컨텍스트 | 클래스 | 하는 일 | DB 변경 |
|----------|--------|---------|---------|
| 결제 | `PaymentService` | 결제 저장 | `tbl_course_payment` INSERT |
| 수강 관리 | `EnrollmentService` | 수강 승인 | `tbl_enrollment` UPDATE |
| 알림 | `NotificationSender` | 결제 완료 알림 (가짜 알림 시스템) | 없음 |

결제 서비스가 나머지 둘을 모두 알고 있으니 생기는 문제는 두 가지다.

1. **장애 전파**: 알림이 실패하면 결제와 수강 승인까지 롤백된다.
2. **변경 전파**: 결제 후에 할 일(포인트 적립, 강사 알림 등)이 생길 때마다 결제 코드를 고쳐야 한다.

### 한 프로젝트 안의 결합, 여러 프로젝트로 나눈 MSA

![기존 프로젝트(모놀리식)와 MSA 구조 비교 판서]({{ site.baseurl }}/assets/img/spring-event-monolith-msa.png)

수업에서는 이 문제를 아키텍처 관점에서도 짚었다.

| 구분 | 기존 프로젝트 (하나의 Application) | MSA (도메인마다 Application) |
|------|-------------------------------------|------------------------------|
| 구조 | 회원, 재고, 예약, 수강이 패키지로 나뉜 하나의 프로젝트 | 회원, 재고, 예약, 수강이 각각 독립된 Application |
| 도메인 간 정보 교환 | 같은 프로젝트라 메서드 호출로 원활하다 | 프로젝트가 달라 직접 호출할 수 없다 → Event Server를 거친다 |
| 한 도메인의 오류 | 같은 트랜잭션이면 다른 도메인까지 롤백된다 | 다른 도메인으로 전파되지 않도록 끊어 낸다 |
| 필요한 시점 | 서비스 초기 | 실제 트래픽과 사용자가 많아져 더 안정적인 소프트웨어가 필요할 때 |

판서의 MSA 설명은 "Application을 도메인 단위로 끊어서 하나의 도메인 오류가 다른 도메인으로 전파되는 것을 방지하는 아키텍처"였다. 오늘 실습은 왼쪽(하나의 프로젝트) 상태에서 그 오류 전파를 직접 확인하는 것이다.

## 동작 원리

`PaymentService.pay()`에 `@Transactional`이 붙어 있고, 안에서 호출하는 `EnrollmentService.approve()`에도 `@Transactional`이 붙어 있다. 전파 속성 기본값은 `REQUIRED`라서, 이미 진행 중인 트랜잭션이 있으면 **새로 만들지 않고 거기에 참여**한다. 결국 세 컨텍스트의 일이 트랜잭션 하나로 실행된다.

```mermaid
sequenceDiagram
    participant C as Client
    participant P as PaymentService<br/>(@Transactional)
    participant E as EnrollmentService<br/>(REQUIRED → 참여)
    participant N as NotificationSender
    participant DB as MySQL
    C->>P: POST /payments
    P->>DB: INSERT 결제
    P->>E: approve(enrollmentId)
    E->>E: 수강 상태 APPROVED (영속성 컨텍스트에서만 변경)
    P->>N: send(...)
    N--xP: IllegalStateException
    P->>DB: ROLLBACK (결제 INSERT 취소, 수강 UPDATE는 실행조차 안 됨)
    P-->>C: 500 Internal Server Error
```

롤백되는 이유는 예외의 종류에 있다. 스프링 선언적 트랜잭션은 기본적으로 **`RuntimeException`과 `Error`가 메서드 밖으로 던져지면 롤백**한다. `NotificationSender`가 던지는 `IllegalStateException`은 `RuntimeException`이므로 롤백 대상이다.

## 코드로 이해하기

### 결제 서비스가 다른 컨텍스트를 직접 호출하는 코드

```java
@Slf4j
@Service
@RequiredArgsConstructor
public class PaymentService {

    private final PaymentRepository paymentRepository;

    // 다른 컨텍스트에 대한 의존성
    private final EnrollmentService enrollmentService;
    private final NotificationSender notificationSender;

    @Transactional
    public Payment pay(Long enrollmentId, int amount) {
        Payment payment = paymentRepository.save(new Payment(enrollmentId, amount));
        log.info("[결제] 결제 완료됨 - paymentId={}", payment.getPaymentId());

        enrollmentService.approve(enrollmentId);                     // 수강 컨텍스트 직접 호출
        notificationSender.send(amount + "원 결제가 완료되었습니다.");   // 알림 컨텍스트 직접 호출
        return payment;
    }
}
```

알림 시스템은 진짜 외부 시스템 대신, 장애 모드를 켜면 예외를 던지는 가짜 클래스다.

```java
public void send(String message) {
    if (failMode) {
        throw new IllegalStateException("알림 시스템 장애로 알림을 보내지 못했습니다.");
    }
    log.info("[알림] {}", message);
}
```

### .http 파일로 시나리오 실행하기

![API Test 하는 방법 수업 슬라이드: Swagger, Postman, .http]({{ site.baseurl }}/assets/img/spring-event-api-test-tools.png)

API를 테스트하는 방법으로 Swagger, Postman, `.http` 파일 세 가지를 배웠다.

| 도구 | 실행 위치 | 특징 |
|------|-----------|------|
| Swagger (springdoc-openapi) | 브라우저 | 코드에서 API 문서를 만들고 화면에서 바로 호출한다. 의존성 추가가 필요하다 |
| Postman | 별도 프로그램 | 요청을 컬렉션으로 저장하고 팀과 공유한다 |
| `.http` 파일 | IntelliJ 편집기 | 요청을 텍스트 파일로 프로젝트에 함께 둔다. 실행 순서를 시나리오처럼 적을 수 있다 |

이번 실습은 "장애 모드 켜기 → 결제 → 결과 조회"처럼 **순서가 중요한 시나리오**라서 `.http` 파일이 잘 맞았다. 실행 전에 DB를 초기화하고 `Section01Application`을 먼저 띄운다.

```http
### 1. 결제하기 (1번 수강, 15만원) -> 결제 완료됨 + 수강 승인됨 + 알림
POST http://localhost:8080/payments?enrollmentId=1&amount=150000

### 2. 알림 시스템 장애 모드 켜기
PUT http://localhost:8080/notification/fail-mode?enabled=true

### 3. 결제하기 (2번 수강) -> 500 : 알림 실패 때문에 결제까지 실패한다.
POST http://localhost:8080/payments?enrollmentId=2&amount=100000

### 4. 2번 결제는 저장되지 않았다. (롤백)
GET http://localhost:8080/payments

### 5. 2번 수강도 APPLIED 그대로이다. (롤백)
GET http://localhost:8080/enrollments
```

### 실행 결과

| 요청 | 상태 코드 | 결과 |
|------|-----------|------|
| 1. 1번 수강 결제 | 200 | `paymentId=1`, `COMPLETED` |
| 2. 장애 모드 켜기 | 200 | `알림 시스템 장애 모드 : true` |
| 3. 2번 수강 결제 | 500 | `Internal Server Error` |
| 4. 결제 목록 | 200 | 1번 결제 1건만 있다 |
| 5. 수강 목록 | 200 | 1번은 `APPROVED`, 2번은 `APPLIED` 그대로 |

3번 요청의 서버 로그를 보면 결제와 수강 승인은 **성공했다고 찍힌 뒤에** 알림에서 터진다.

```text
Hibernate: insert into tbl_course_payment (amount,enrollment_id,requested_at,status) values (?,?,?,?)
[nio-8080-exec-10] PaymentService    : [결제] 결제 완료됨 - paymentId=2
[nio-8080-exec-10] EnrollmentService : [수강] 수강 승인됨 - enrollmentId=2, 트랜잭션=com.wanted.event.section01.coupling.PaymentService.pay
java.lang.IllegalStateException: 알림 시스템 장애로 알림을 보내지 못했습니다.
```

- 수강 서비스 로그의 트랜잭션 이름이 `PaymentService.pay`다. 수강 승인이 결제 트랜잭션에 참여했다는 증거다.
- "결제 완료됨", "수강 승인됨" 로그는 찍혔지만 DB에는 남지 않았다. **로그가 찍혔다고 커밋된 것은 아니다.**

## 헷갈렸던 부분

### 로그의 paymentId=2는 어디로 갔을까

3번 요청 로그에 `paymentId=2`가 찍혔는데, 4번 조회에는 1번 결제만 있다. 처음에는 번호가 이상하다고 생각했다.

결제 엔티티는 `@GeneratedValue(strategy = GenerationType.IDENTITY)`를 쓴다. IDENTITY 방식은 DB가 INSERT를 해야 번호를 알 수 있어서, `save()` 시점에 INSERT가 바로 나간다. 그래서 번호 2는 이미 발급되었고, 그 행이 롤백으로 사라졌다. MySQL InnoDB는 롤백해도 AUTO_INCREMENT 번호를 되돌리지 않으므로 다음 결제는 3번을 받는다. 번호에 빈칸이 생기는 것은 정상이다.

### 수강 승인 UPDATE 쿼리는 왜 안 보일까

1번 요청 로그에는 `update tbl_enrollment ...`가 있는데, 3번 요청 로그에는 SELECT만 있고 UPDATE가 없다. JPA는 엔티티 값을 바꿔도 바로 UPDATE를 보내지 않고, 커밋 직전 플러시 때 변경을 모아서 보낸다(변경 감지). 3번은 커밋 전에 예외가 났으니 UPDATE가 DB로 나가지도 않았다.

| 쿼리 | 나가는 시점 | 3번 요청에서 |
|------|-------------|--------------|
| 결제 INSERT (IDENTITY) | `save()` 호출 즉시 | 실행됨 → 롤백으로 취소 |
| 수강 UPDATE (변경 감지) | 커밋 직전 플러시 | 실행되지 않음 |

### 삽질 기록 1: Connection refused

`.http`로 첫 요청을 보내자 이런 에러가 났다.

```text
io.netty.channel.AbstractChannel$AnnotatedConnectException: Connection refused: getsockopt: localhost/[0:0:0:0:0:0:0:1]:8080
```

코드 문제가 아니라 **8080 포트에서 요청을 받는 서버가 없다**는 뜻이었다. 서버를 실행하기 전이거나, 실행하다 죽은 상태다. `Started Section01Application` 로그를 확인한 뒤에 요청을 보내니 해결됐다.

### 삽질 기록 2: Port 8080 was already in use

서버를 다시 띄우려고 실행 버튼을 누르자 이번에는 시작 자체가 실패했다.

```text
Web server failed to start. Port 8080 was already in use.
```

이전에 띄운 `Section01Application`이 꺼지지 않은 채 하나를 더 실행했기 때문이다. 섹션마다 실행 클래스가 따로 있어서, 다른 섹션으로 넘어갈 때도 같은 일이 생길 수 있다. IntelliJ Run 탭에서 실행 중인 앱을 먼저 멈추거나(Stop), 재실행 버튼으로 끄고 다시 켜면 된다.

### 삽질 기록 3: 롤백돼야 할 결제가 COMPLETED

한 번은 2번 수강 결제가 500이 아니라 `COMPLETED`로 저장되어 있었다. DB에 이전 실행의 결제가 쌓여 있었고, 장애 모드를 켜는 2번 요청도 적용되지 않은 상태였던 것으로 보인다. 두 가지를 지키고 나서 다시 실행하니 위 표처럼 예상대로 나왔다.

- 실습 전에 `sql/lms-script.sql`로 DB를 초기화한다.
- 장애 모드는 DB가 아니라 서버 메모리에 있으므로, 서버를 재시작해서 꺼진 상태로 시작한다. 그리고 요청은 1번부터 순서대로 보낸다.

## 핵심 정리

- 결제 서비스가 수강, 알림 서비스를 직접 호출하면 세 컨텍스트가 **하나의 트랜잭션**에 묶인다. `@Transactional`의 기본 전파 속성 `REQUIRED`가 기존 트랜잭션에 참여하기 때문이다.
- 알림에서 `RuntimeException`이 나면 결제 INSERT와 수강 승인까지 모두 롤백된다. 정상 동작한 로직도 함께 사라진다.
- 결제 서비스는 결제 이후의 일이 늘 때마다 수정되어야 한다. 이 결합을 끊는 방법이 다음 섹션의 스프링 이벤트(`ApplicationEventPublisher`, `@EventListener`, `@TransactionalEventListener`)다.
- 로그가 찍혔다고 DB에 반영된 것은 아니다. 최종 결과는 커밋 이후에 조회해서 확인한다.

## 더 학습하면 좋은 개념

- **스프링 애플리케이션 이벤트** — 결제는 "결제 완료됨" 이벤트만 발행하고 수강, 알림이 구독하게 바꾸면 결제 코드가 다른 컨텍스트를 몰라도 된다. 다음 실습 주제다.
- **`@TransactionalEventListener`와 AFTER_COMMIT** — 이벤트를 써도 같은 트랜잭션에서 동기로 실행하면 롤백 문제는 그대로다. 커밋 이후에 리스너를 실행해야 장애 전파가 끊긴다.
- **트랜잭션 전파 속성 (`REQUIRED`, `REQUIRES_NEW`)** — 오늘 롤백이 번진 직접적인 이유가 `REQUIRED`다. 새 트랜잭션을 여는 `REQUIRES_NEW`와 비교해 보면 좋다.
- **Transactional Outbox 패턴** — MSA처럼 프로젝트가 나뉘면 DB 커밋과 이벤트 발행을 함께 보장하기 어렵다. 이 문제를 푸는 대표적인 방법이다.

## 참고 자료

- [Spring Framework 공식 문서 - Rolling Back a Declarative Transaction](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/rolling-back.html)
- [Spring Framework 공식 문서 - Transaction Propagation](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/tx-propagation.html)
- [Spring Framework 공식 문서 - Standard and Custom Events](https://docs.spring.io/spring-framework/reference/core/beans/context-introduction.html#context-functionality-events)
- [MySQL 8.0 공식 문서 - AUTO_INCREMENT Handling in InnoDB](https://dev.mysql.com/doc/refman/8.0/en/innodb-auto-increment-handling.html)
- [IntelliJ IDEA 공식 문서 - HTTP Client](https://www.jetbrains.com/help/idea/http-client-in-product-code-editor.html)
