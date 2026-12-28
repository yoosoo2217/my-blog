---
title: "[Spring] 포트와 어댑터로 컨텍스트 분리"
date: 2026-12-28
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
---

## 학습 배경

수강 신청을 받으려면 강좌의 정원부터 확인해야 한다. 가장 빠른 방법은 수강 서비스에 `CourseRepository`를 주입받는 것이다. 그런데 수강과 강좌는 서로 다른 바운디드 컨텍스트(각자 자기 규칙과 데이터를 가진 업무 영역)다. 이렇게 직접 의존하면 나중에 강좌를 다른 서버로 떼어 낼 때 수강 코드까지 뜯어고쳐야 한다.

[도메인 간 강한 결합 글]({{ site.baseurl }}/spring-domain-coupling-rollback.html)에서는 결제가 수강을 직접 호출할 때 생기는 문제를 봤다. 이번 수업에서는 그 결합을 **포트와 어댑터, 이벤트**로 끊었다.

> **TL;DR**
> - 필요한 것을 내 쪽 인터페이스(포트)로 적고, 상대를 부르는 일은 바깥의 구현체(어댑터)에 맡긴다.
> - 바로 답이 필요하면 포트로 묻고, 이미 끝난 일을 알릴 때는 이벤트로 보낸다.
> - "의존은 안쪽으로만"이라는 약속은 ArchUnit 테스트로 지킨다.

환경: Windows 11, Spring Boot 4.2.0, Java 21, Spring Data JPA, MySQL, ArchUnit 1.3.0

## 개념 이해

### 1. 포트와 어댑터

포트는 안쪽 코드가 정한 인터페이스이고, 어댑터는 그 인터페이스를 바깥 기술에 연결하는 클래스다. 방향에 따라 둘로 나뉜다.

| 방향 | 포트 | 어댑터 |
|------|------|--------|
| 들어오는 쪽 | `EnrollmentCommandUseCase` | `EnrollmentController`, `PaymentResultListener` |
| 나가는 쪽 (다른 컨텍스트) | `CoursePort` | `CourseAdapter` |
| 나가는 쪽 (DB) | `EnrollmentRepository` | `EnrollmentRepositoryAdapter` |
| 나가는 쪽 (외부 시스템) | `PaymentGatewayPort` | `FakePaymentGatewayAdapter` |

컨트롤러는 HTTP 요청을, 리스너는 이벤트를 유스케이스 호출로 바꾼다. 입구의 모양만 다를 뿐 둘 다 들어오는 쪽 어댑터다.

### 2. 패키지 구조

강좌(`course`), 수강(`enrollment`), 결제(`payment`)가 같은 네 계층을 가진다.

| 패키지 | 하는 일 | 알면 안 되는 것 |
|--------|---------|-----------------|
| `domain` | 업무 규칙 | Spring, JPA, 바깥 계층 |
| `application` | 유스케이스의 순서와 트랜잭션 | 어댑터, JPA |
| `infrastructure` | DB, 이벤트, 다른 컨텍스트 연결 | - |
| `presentation` | HTTP 요청과 응답 | 도메인 모델, 저장소 |

## 동작 원리

```mermaid
flowchart LR
    subgraph E[수강 컨텍스트]
        S[EnrollmentCommandService] --> P[CoursePort<br/>인터페이스]
        A[CourseAdapter] -.->|구현| P
        L[PaymentResultListener] --> S
    end
    subgraph C[강좌 컨텍스트]
        U[CourseCommandUseCase]
    end
    subgraph Y[결제 컨텍스트]
        V[PaymentCompletedEvent]
    end
    A --> U
    V -->|커밋 후 전달| L
```

실행할 때는 서비스가 어댑터를 거쳐 강좌를 부른다. 하지만 **소스 코드의 의존 방향은 어댑터에서 포트로** 향한다. 서비스가 아는 것은 같은 컨텍스트에 있는 `CoursePort`뿐이다. 이렇게 의존 방향을 뒤집는 것이 의존성 역전(DIP, Dependency Inversion Principle)이다.

## 코드로 이해하기

아래 코드는 실습 프로젝트에서 가져왔고, import와 주석은 줄였다.

### 1. 포트에는 필요한 만큼만 적기

```java
public interface CoursePort {

    void reserveSeat(Long courseId);

    void releaseSeat(Long courseId);

    List<CourseInfo> findCourses(Collection<Long> courseIds);
}
```

이 인터페이스는 강좌가 아니라 **수강 패키지**에 있다. 강좌가 제공하는 기능 목록이 아니라 수강이 바라는 것의 목록이기 때문이다. `CourseInfo`에도 정원이나 남은 자리는 없다. 그것은 강좌가 판단할 일이다.

### 2. 서비스는 순서만 정하기

```java
@Service
@Transactional
@RequiredArgsConstructor
public class EnrollmentCommandService implements EnrollmentCommandUseCase {

    private final CoursePort coursePort;
    private final EnrollmentRepository enrollmentRepository;
    private final Clock clock;

    @Override
    public Long apply(ApplyEnrollmentCommand command) {
        coursePort.reserveSeat(command.courseId());
        Enrollment enrollment = Enrollment.apply(command.courseId(), command.studentId(), clock.instant());
        return enrollmentRepository.save(enrollment).getId();
    }
    // ... 생략
}
```

자리 잡기와 수강 저장은 한 트랜잭션이라 함께 성공하거나 함께 실패한다. 정원이 찼는지는 `Course.reserveSeat()`이 판단한다.

### 3. 어댑터가 상대를 부르기

```java
@Component
@RequiredArgsConstructor
public class CourseAdapter implements CoursePort {

    private final CourseCommandUseCase courseCommandUseCase;
    private final CourseQueryUseCase courseQueryUseCase;

    @Override
    public void reserveSeat(Long courseId) {
        courseCommandUseCase.reserveSeat(courseId);
    }
    // ... 생략
}
```

어댑터도 강좌의 저장소가 아니라 **공개된 유스케이스**만 부른다. 강좌가 다른 서버로 나가면 이 클래스를 HTTP 호출로 바꾼다.

결제가 수강을 조회하는 `EnrollmentAdapter`는 번역도 맡는다. 수강의 `"APPLIED"` 상태를 결제가 쓰는 `payable`(결제할 수 있는가)로 바꾼다. 상대의 모델이 내 쪽으로 번지지 않게 막는 이런 번역층을 ACL(Anti-Corruption Layer)이라고 한다.

### 4. 끝난 일은 이벤트로 알리기

결제가 끝나면 수강을 승인해야 한다. 결제는 수강을 부르지 않고 "결제 완료됨"만 발행한다. 수강 쪽 리스너가 이 이벤트를 듣는다.

```java
@Async
@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
public void on(PaymentCompletedEvent event) {
    enrollmentCommandUseCase.approve(event.enrollmentId());
}
```

`AFTER_COMMIT`이라서 롤백된 결제에는 반응하지 않는다. `@Async`로 다른 스레드에서 실행되므로 수강 승인이 실패해도 이미 커밋된 결제는 그대로다.

### 5. 약속을 테스트로 지키기

패키지를 나눠도 누군가 `import` 한 줄을 추가하면 경계는 무너진다. 컴파일도 잘 된다. ArchUnit은 컴파일된 클래스의 의존 관계를 읽어 이런 코드를 테스트 실패로 만든다.

```java
@ArchTest
static final ArchRule 수강의_안쪽은_다른_컨텍스트를_모른다 = noClasses()
        .that().resideInAnyPackage("..enrollment.domain..", "..enrollment.application..")
        .should().dependOnClassesThat().resideInAnyPackage("..course..", "..payment..");
```

정말 막아 주는지 보려고 `EnrollmentCommandService`에 `CourseRepository` 필드를 일부러 추가했다.

| 상태 | 컴파일 | 테스트 결과 |
|------|--------|-------------|
| 원래 코드 | 성공 | 19개 모두 통과 (아키텍처 10개, 도메인 9개) |
| `CourseRepository` 직접 주입 | 성공 | 19개 중 2개 실패 |

```text
ArchitectureTest > 수강의_안쪽은_다른_컨텍스트를_모른다 FAILED
ArchitectureTest > 수강은_강좌의_공개_UseCase_만_안다 FAILED

19 tests completed, 2 failed
```

이 테스트는 DB와 Spring 없이 돈다. 도메인이 순수 Java 클래스라서 가능한 일이다.

## 헷갈리기 쉬운 부분

### 포트와 이벤트를 고르는 기준

둘 다 결합을 낮추지만 쓰는 상황이 다르다.

| 구분 | 포트와 어댑터 | 이벤트 |
|------|---------------|--------|
| 의미 | 해 달라는 요청, 질문 | 이미 일어난 사실 |
| 답 | 바로 받는다 | 받지 않는다 |
| 이 프로젝트의 트랜잭션 | 호출한 쪽과 같다 | 커밋 후 따로 |
| 예시 | 정원 확인, 결제 금액 조회 | 결제 완료됨 → 수강 승인 |

정원 확인은 답을 모르면 신청을 진행할 수 없으니 포트가 맞다. 수강 승인은 결제가 기다릴 필요가 없으니 이벤트가 맞다.

### 이벤트로 나누면 생기는 빈틈

결제가 커밋된 뒤 수강 승인이 실패하면 **결제는 완료인데 수강은 신청 상태**로 남는다. 지금 코드에는 재시도가 없다. 장애 전파를 끊은 대신, 두 상태를 나중에 맞추는 장치가 따로 필요해진다.

### 클래스가 늘어나는 비용

강좌를 한 번 부르려고 포트, 어댑터, 전달용 record가 생겼다. JPA 엔티티와 도메인 모델도 따로 두고 서로 변환한다. 규칙이 거의 없는 작은 CRUD라면 이 비용이 이득보다 클 수 있다.

## 핵심 정리

- 포트는 **필요한 쪽**이 정하고, 어댑터는 바깥에서 그 포트를 구현한다.
- 답이 필요하면 포트, 끝난 사실을 알리면 이벤트를 쓴다.
- 구조에 대한 약속은 테스트로 만들어야 `import` 한 줄에 무너지지 않는다.

**더 학습하면 좋은 개념**

- **Transactional Outbox 패턴**: 이벤트를 DB에 함께 저장해 두면 서버가 죽어도 다시 보낼 수 있다. 위에서 본 빈틈을 메우는 방법이다.
- **멱등성(Idempotency)**: 이벤트를 재시도하면 같은 이벤트가 두 번 올 수 있다. 두 번 처리해도 결과가 같아야 한다.
- **Saga 패턴**: 서버가 나뉘면 한 트랜잭션으로 묶을 수 없다. 실패했을 때 앞 단계를 되돌리는 흐름을 배워야 한다.

## 참고 자료

- [Alistair Cockburn - Hexagonal Architecture](https://alistair.cockburn.us/hexagonal-architecture/)
- [Spring Framework - Transaction-bound Events](https://docs.spring.io/spring-framework/reference/data-access/transaction/event.html)
- [Microsoft Learn - Anti-corruption Layer pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/anti-corruption-layer)
- [ArchUnit User Guide](https://www.archunit.org/userguide/html/000_Index.html)
