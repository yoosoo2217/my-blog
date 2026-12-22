---
title: "[Spring] Actuator로 서버 상태 확인하기"
date: 2026-12-22
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
---

## 학습 배경

서버가 느려졌다는 말을 들었을 때 "메모리가 부족한가?"를 감으로 답하면 엉뚱한 곳을 고치게 된다. 판단하려면 근거가 되는 숫자가 있어야 한다. 오늘 수업의 주제는 만드는 것보다 **만든 것을 어떻게 관리할까**였다.

![폭포수 모델 그림: 계획, 요구 분석, 설계, 구현, 테스트, 유지보수가 계단처럼 이어지고 단계마다 검증한다]({{ site.baseurl }}/assets/img/observability-waterfall-model.png)

개발 단계를 늘어놓으면 구현 뒤에도 테스트와 유지보수가 남는다. 서비스가 살아 있는 동안 이어지는 것은 마지막 단계인 유지보수, 곧 운영(Operations)이다. DevOps, LLMOps의 Ops도 이 말에서 왔다.

> **TL;DR**
> - Actuator는 서버 상태, 메트릭, 로그 레벨을 HTTP로 보여 준다. 의존성 하나로 60개쯤 되는 지표가 나온다.
> - 내부 정보가 나가는 창이므로 관리 포트를 분리하고, 필요한 엔드포인트만 연다.
> - 외부 결제 시스템처럼 Spring이 모르는 대상은 `HealthIndicator`를 구현해 health에 더한다.

환경: Spring Boot 4.2.0, Java 21, Spring Data JPA, MySQL. 응답 예시는 실습 프로젝트를 실행해서 받은 값이고, 길면 줄였다.

## 개념 이해

### 1. 왜 운영을 알아야 하는가

![IT 업계 판서: 외주 사업을 처리하는 SI, 자사 서비스를 개발하는 Service, SI와 이어진 SM/솔루션]({{ site.baseurl }}/assets/img/observability-it-industry.png)

수업에서는 IT 업계를 셋으로 나눠 설명했다. 회사마다 차이가 있으니 큰 그림으로만 정리한다.

| 구분 | 하는 일 | 주로 쌓는 경험 |
|------|---------|----------------|
| SI | 외주 사업을 맡아 개발 | 여러 프로젝트 |
| Service | 자사 서비스를 개발 | 유지보수, 아이디어, 빠른 개발 주기 |
| SM/솔루션 | 만들어진 시스템을 관리 | 디버깅, QA |

어느 쪽이든 이미 돌아가는 시스템을 들여다볼 일이 생긴다. 이때 지표가 있으면 필요한 곳에만 자원을 쓸 수 있다. 근거 없이 서버와 기능을 늘리는 것은 오버 엔지니어링이고, 인력 낭비로 이어진다.

### 2. Actuator가 보여 주는 것

Spring Boot Actuator는 실행 중인 애플리케이션의 내부 상태를 엔드포인트로 노출하는 모듈이다. 실습에서는 세 가지를 열었다.

| 엔드포인트 | 답하는 질문 |
|------------|-------------|
| `/actuator/health` | 서버와 연결된 시스템이 살아 있는가? |
| `/actuator/metrics` | 메모리, CPU, 요청 수는 얼마인가? |
| `/actuator/loggers` | 지금 로그 레벨은 무엇이고, 바꿀 수 있는가? |

## 동작 원리

### 지표가 화면까지 가는 길

![판서: App 8080에서 actuator를 활성화해 지표를 추가하고, 프로메테우스 서버를 거쳐 그라파나 서버의 화면으로 이어진다]({{ site.baseurl }}/assets/img/observability-prometheus-grafana-flow.png)

App은 지표를 노출하고, 프로메테우스(Prometheus)는 그 값을 모아 저장하며, 그라파나(Grafana)는 그래프로 그린다. 판서의 화살표는 데이터가 흐르는 방향이다. 요청은 반대로, 프로메테우스가 App에 주기적으로 보내 값을 가져온다.

이번 모듈은 맨 왼쪽 App까지다. `/actuator/metrics`는 지금 값을 확인하는 진단용이라 시간에 따른 변화는 보여 주지 않는다. 그래서 뒤의 두 서버가 필요하다.

### 하나라도 DOWN이면 전체가 DOWN

```mermaid
flowchart LR
    DB[db UP] --> H{상태 합치기}
    DISK[diskSpace UP] --> H
    PAY[paymentGateway DOWN] --> H
    H --> R[전체 DOWN / HTTP 503]
```

health는 항목별 상태를 모아 전체 상태를 정한다. DOWN은 HTTP 503으로 응답하므로, 모니터링 도구는 본문을 읽지 않고 상태 코드만 봐도 이상을 알 수 있다.

## 코드로 이해하기

### 1. 의존성과 노출 범위 설정

```groovy
implementation 'org.springframework.boot:spring-boot-starter-actuator'
```

```yaml
management:
  server:
    port: 8081            # Actuator는 관리 포트에만 연다
  endpoints:
    web:
      exposure:
        include: health, metrics, loggers
  endpoint:
    health:
      show-details: always # 기본값은 never
```

웹에는 기본으로 `health`만 열려 있다. `heapdump`처럼 메모리 내용이 통째로 나가는 엔드포인트도 있어서, `*`로 다 열지 않고 쓸 것만 적었다.

포트를 나눈 이유도 같다. API 포트 8080은 사용자에게, 관리 포트 8081은 운영자와 모니터링 도구에게만 연다. 실제로 8080에서 `/actuator/health`를 부르면 404가 나온다. 단, 포트를 나누는 것만으로 접근이 막히지는 않는다. 방화벽 같은 네트워크 설정으로 8081을 밖에서 못 들어오게 해야 의미가 있다.

### 2. 결제 시스템을 health에 더하기

DB와 디스크는 Actuator가 알아서 확인하지만, 외부 결제 시스템은 모른다. 결제가 막혔는데 health가 UP이면 장애를 놓친다.

```java
@Component
@RequiredArgsConstructor
public class PaymentGatewayHealthIndicator implements HealthIndicator {

    private final PaymentGateway paymentGateway; // 외부 결제 시스템이라고 가정

    @Override
    public Health health() {
        return paymentGateway.isFailMode()
                ? Health.down().withDetail("message", "외부 결제 시스템 거부").build()
                : Health.up().build();
    }
}
```

빈 이름 `paymentGatewayHealthIndicator`에서 `HealthIndicator`를 뺀 `paymentGateway`가 항목 이름이 된다. 거절 모드를 켜고 health를 부르면 503과 함께 이렇게 나온다.

```json
{
  "status": "DOWN",
  "components": {
    "db": { "status": "UP" },
    "paymentGateway": {
      "status": "DOWN",
      "details": { "message": "외부 결제 시스템 거부" }
    }
  }
}
```

### 3. 메트릭 읽기

`/actuator/metrics`는 이름 목록을, 뒤에 이름을 붙이면 값을 준다. 태그로 범위를 좁힐 수도 있다.

```http
GET http://localhost:8081/actuator/metrics/http.server.requests?tag=uri:/courses
```

강좌 목록을 세 번 조회한 뒤의 결과다.

| 항목 | 값 | 뜻 |
|------|----|----|
| `COUNT` | 3 | 요청 수 |
| `TOTAL_TIME` | 약 0.213초 | 걸린 시간의 합 |
| `MAX` | 약 0.199초 | 가장 느린 한 번 |

평균은 0.213 ÷ 3으로 약 71ms다. 그런데 가장 느린 한 번이 199ms이니 나머지 두 번은 합쳐서 14ms쯤이다. 서버를 막 켠 뒤라 첫 요청이 느렸던 것으로 보인다. 평균만 보면 이런 차이가 가려진다.

자주 볼 지표는 다음과 같다.

| 메트릭 | 확인할 것 |
|--------|-----------|
| `jvm.memory.used` | GC 뒤에도 계속 오르기만 하면 메모리 누수를 의심한다 |
| `process.cpu.usage` | 이 서버 프로세스의 CPU 사용률. 0~1 사이이고 0.05면 5%다 |
| `hikaricp.connections.active` | 사용 중인 DB 커넥션 수 |
| `executor.active` | 일하고 있는 `@Async` 스레드 수 |
| `process.uptime` | 갑자기 작아졌다면 서버가 재시작한 것이다 |

### 4. 재시작 없이 로그 레벨 바꾸기

```http
POST http://localhost:8081/actuator/loggers/com.wanted.lms.payment
Content-Type: application/json

{"configuredLevel": "DEBUG"}
```

204가 오면 바로 적용된다. 다시 조회하니 `effectiveLevel`이 INFO에서 DEBUG로 바뀌었다. 운영 중에 재시작하면 문제 상황이 사라질 수 있는데, 이 방법이면 그대로 두고 자세한 로그를 볼 수 있다. DEBUG 로그는 양이 많으니 조사가 끝나면 `{"configuredLevel": null}`로 되돌린다.

## 헷갈렸던 부분

### 정상적인 거절도 500으로 세어진다

정원이 찬 강좌를 신청하면 `IllegalStateException`이 나고, 처리하는 곳이 없어 500으로 응답한다. `http.server.requests?tag=status:500`에도 그대로 잡힌다. 서버는 정책대로 거절했을 뿐인데 지표에는 서버 장애로 남는 것이다. 메트릭은 응답 코드를 믿고 세므로, 응답 코드가 틀리면 지표도 틀린다. 이 문제는 [커스텀 메트릭 글]({{ site.baseurl }}/spring-custom-metrics-interceptor-aop.html)에서 409로 고친다.

### `configuredLevel`과 `effectiveLevel`

| 구분 | `configuredLevel` | `effectiveLevel` |
|------|-------------------|------------------|
| 뜻 | 그 로거에 직접 정한 레벨 | 실제로 적용되는 레벨 |
| 직접 정하지 않았을 때 | 응답에 없다 | 상위 패키지의 레벨을 물려받는다 |

## 핵심 정리

- 운영은 감이 아니라 지표로 판단한다. Actuator는 그 지표를 꺼내는 첫 단계다.
- 엔드포인트는 필요한 것만 열고, 관리 포트는 외부에서 접근하지 못하게 한다.
- 서비스가 의존하는 외부 시스템은 `HealthIndicator`로 직접 더한다.
- 기본 메트릭은 응답 코드를 기준으로 센다. 상태 코드를 바르게 주는 것도 관측의 일부다.

**더 학습하면 좋은 개념**

- **Liveness / Readiness**: 살아 있는지와 요청을 받을 준비가 됐는지를 나눈 상태다. 외부 시스템 장애 때문에 멀쩡한 서버까지 재시작하지 않으려면 구분해야 한다.
- **Prometheus와 Grafana**: 지표를 시간순으로 저장하고 그래프로 보여 준다. 지금 값만으로는 추세를 알 수 없다.
- **백분위 응답 시간(p95, p99)**: 평균에 가려지는 느린 요청을 드러낸다.
- **로그, 메트릭, 트레이스**: 관측 가능성(Observability)을 이루는 세 신호다. 메트릭으로 이상을 알아채고 나머지로 원인을 좁힌다.

## 참고 자료

- [Spring Boot - Actuator Endpoints](https://docs.spring.io/spring-boot/reference/actuator/endpoints.html)
- [Spring Boot - Monitoring and Management Over HTTP](https://docs.spring.io/spring-boot/reference/actuator/monitoring.html)
- [Spring Boot - Metrics](https://docs.spring.io/spring-boot/reference/actuator/metrics.html)
