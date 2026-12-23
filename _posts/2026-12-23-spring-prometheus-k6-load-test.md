---
title: "[Spring] Prometheus 지표 수집과 k6 부하 테스트"
date: 2026-12-23
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
---

## 학습 배경

"메뉴 조회에 캐시를 써서 성능을 개선했습니다." 발표에서 이렇게 말하면 바로 두 가지 질문이 돌아온다. 캐시를 왜 썼는가? 이전 성능이 어땠길래 도입했는가?

![판서: 메뉴 조회 시 Cache를 사용해서 성능을 개선했다는 발표에, 캐시를 왜 썼는지와 이전 성능이 어땠는지를 되묻는다]({{ site.baseurl }}/assets/img/observability-cache-why.png)

답하려면 개선하기 전의 숫자가 있어야 한다. 이번 수업은 그 숫자를 **계속 모으는 방법**과, 아직 유저가 없을 때 **숫자를 만들어 내는 방법**을 다뤘다.

> **TL;DR**
> - `/actuator/metrics`는 지금 값만 보여 준다. Prometheus가 주기적으로 가져가 쌓아야 변화가 보인다.
> - 실제 유저가 없으면 k6 같은 도구로 가상 유저를 만들어 부하를 준다.
> - 부하 테스트 결과는 실패율만 보지 말고 **무엇이 실패했는지**까지 봐야 한다. 내 첫 결과는 서버 성능과 상관없는 실패였다.

환경: Windows 11, Spring Boot 4.2.0, Java 21, Micrometer 1.18.0, k6 2.4.0, MySQL. [Actuator 글]({{ site.baseurl }}/spring-actuator-health-metrics.html)과 [커스텀 메트릭 글]({{ site.baseurl }}/spring-custom-metrics-interceptor-aop.html)에서 이어지는 내용이다.

## 개념 이해

### 1. 관측이 필요한 단계

![판서: Product 개발 방식 다섯 단계. 기획, 설계, 구현, 검증과 QA, 운영과 유지보수]({{ site.baseurl }}/assets/img/observability-product-lifecycle.png)

| 단계 | 하는 일 |
|------|---------|
| 1. 기획 | 문제 정의, 요구사항 정의, PRD(제품 요구사항 문서) 작성 |
| 2. 설계 | DB 설계, 요구사항 명세, 이벤트 스토밍, API 명세 |
| 3. 구현 | API 명세서를 바탕으로 프론트엔드와 백엔드 개발 |
| 4. 검증 & QA | 구현 결과 검증, 테스트 코드, 부하 테스트 |
| 5. 운영 & 유지보수 | 실제 유저의 활동과 오류 파악 |

관측 가능성(Observability)은 시스템이 밖으로 내보내는 데이터로 내부 상태를 알아낼 수 있는 성질이다. 주로 4번과 5번 단계에서 쓰인다. 수업에서는 서비스를 실제로 운영해 본 경험이 큰 장점이 된다고 했다. 운영해 봐야 "왜 고쳤는가"에 숫자로 답할 수 있기 때문이다.

### 2. 근거가 되는 숫자를 모으는 법

![판서: 일 평균 200회 메뉴 조회 같은 근거 데이터를 어떻게 수집하는지 묻고, DB에 count 컬럼을 만들어 1씩 더하는 방법과 그 단점을 적었다]({{ site.baseurl }}/assets/img/observability-evidence-count.png)

"하루 평균 200회 호출되고, 한 번에 10초가 걸린다"라고 말하면 캐시를 쓸 근거가 된다. 그러면 이 숫자는 어떻게 모을까? 가장 먼저 떠오르는 방법은 DB에 `count` 컬럼을 두고 조회할 때마다 1을 더하는 것이다.

| 구분 | DB에 count 저장 | Micrometer + Prometheus |
|------|-----------------|--------------------------|
| 요청마다 드는 비용 | DB 왕복 1번. 100명이 조회하면 100번 | 앱 메모리의 숫자만 올린다 |
| 저장할 곳 | 조회 수를 저장할 테이블이나 컬럼이 필요하다 | Prometheus가 시간순으로 저장한다 |
| 응답 시간 | 따로 재고 저장해야 한다 | Timer가 횟수와 시간을 함께 기록한다 |

성능을 재려고 넣은 코드가 DB 요청을 늘려 성능을 떨어뜨리는 셈이다. 그래서 앱은 메모리에서 세기만 하고, 저장은 다른 서버에 맡긴다.

### 3. Actuator만으로 부족한 점

![판서: module01과 02에서 Actuator와 커스텀 메트릭을 다뤘지만, 엔드포인트로 보는 지표는 가독성이 떨어지고 판단이 어렵다]({{ site.baseurl }}/assets/img/observability-actuator-limits.png)

앞의 두 모듈에서 지표를 꺼내는 데까지는 성공했다. 하지만 JSON 숫자 하나로는 평소보다 높은지, 오르는 중인지 판단하기 어렵다. 값을 쌓는 **Prometheus**와 그래프로 그리는 **Grafana**가 이 빈 곳을 채운다.

## 동작 원리

### 서버와 포트

![프로젝트 구조 판서: Next 3000, React 5173, Spring 8080, MySQL 3306, Prometheus 9090, Grafana 3000. Next와 Grafana의 포트가 겹쳐 Next 서버 포트를 바꿔야 한다]({{ site.baseurl }}/assets/img/observability-server-ports.png)

| 서버 | 포트 | 역할 |
|------|------|------|
| Next.js / React(Vite) | 3000 / 5173 | 화면 |
| Spring | 8080 (API), 8081 (관리) | 비즈니스 로직, 지표 노출 |
| MySQL | 3306 | 데이터 저장 |
| Prometheus | 9090 | 지표 수집과 저장 |
| Grafana | 3000 | 지표 시각화 |

Next.js와 Grafana는 기본 포트가 **둘 다 3000**이다. 한 컴퓨터에서 같이 띄우려면 한쪽을 바꿔야 하고, 수업에서는 Next.js 쪽을 바꾸기로 했다.

### Prometheus가 가지러 온다

```mermaid
sequenceDiagram
    participant K as k6 (가상 유저)
    participant A as Spring 앱
    participant P as Prometheus
    participant G as Grafana
    K->>A: API 요청 (8080)
    A->>A: 메모리의 지표 갱신
    loop 5초마다
        P->>A: GET /actuator/prometheus (8081)
        A-->>P: 현재 지표
    end
    G->>P: PromQL 조회 (9090)
    P-->>G: 시간순 데이터
```

판서의 화살표는 Spring에서 Prometheus로 향한다. 데이터는 그 방향으로 흐르지만, **요청을 보내는 쪽은 Prometheus**다. 이런 방식을 pull이라고 한다. 앱은 Prometheus의 주소를 몰라도 되고, 지표를 가져오지 못하면 그 자체로 앱에 이상이 있다는 신호가 된다.

## 코드로 이해하기

### 1. Prometheus 형식으로 내보내기

`build.gradle`에 의존성을 하나 더한다. 코드는 Micrometer에만 의존하므로 자바 코드는 바꾸지 않는다.

```groovy
runtimeOnly 'io.micrometer:micrometer-registry-prometheus'
```

그리고 `application.yaml`에서 엔드포인트를 연다.

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health, metrics, loggers, prometheus
```

처음에는 이름을 `Prometheus`로 적었다가 앱이 아예 켜지지 않았다. 스택 트레이스 맨 아래의 `Caused by`에 원인이 있었다.

```text
Caused by: java.lang.IllegalArgumentException: 'value' must not start with an uppercase letter
```

제품 이름은 Prometheus지만 엔드포인트 id는 대문자로 시작할 수 없다. 소문자로 고치니 정상으로 켜졌다.

### 2. 이름이 바뀌는 지표

![/actuator/prometheus 화면: application_ready_time_seconds처럼 단어가 밑줄로 이어진다. request.http가 request_http로 바뀐다고 적었다]({{ site.baseurl }}/assets/img/observability-prometheus-naming.png)

`http://localhost:8081/actuator/prometheus`의 응답은 JSON이 아니라 텍스트다.

```text
# HELP application_ready_time_seconds Time taken for the application to be ready to service requests
# TYPE application_ready_time_seconds gauge
application_ready_time_seconds{main_application_class="com.wanted.lms.Module03PrometheusGrafanaApplication"} 12.688
```

`# HELP`는 설명, `# TYPE`은 지표의 종류다. 마지막 줄이 실제 값이고 `이름{라벨} 값` 순서로 읽는다. 앱이 요청을 받을 준비를 마치는 데 12.688초가 걸렸다는 뜻이다.

같은 지표라도 `/actuator/metrics`와 이름이 다르다. Micrometer는 점(`.`)으로 단어를 나누고, Prometheus로 내보낼 때 그 관례에 맞춰 밑줄(`_`)로 바꾼다. 단위와 종류를 나타내는 말도 뒤에 붙는다.

| Micrometer 이름 | 종류 | Prometheus 이름 |
|-----------------|------|-----------------|
| `application.ready.time` | Gauge | `application_ready_time_seconds` |
| `http.server.requests` | Timer | `http_server_requests_seconds_count`, `_sum`, `_max` |
| `lms.payment.results` | Counter | `lms_payment_results_total` |

### 3. 어디서 가져올지 알려 주기

Prometheus에는 지표를 가져올 주소를 적어 준다. 이 작업을 스크레이프(scrape)라고 한다.

```yaml
global:
  scrape_interval: 5s   # 수업용. 기본값은 1분

scrape_configs:
  - job_name: lms
    metrics_path: /actuator/prometheus   # 기본값은 /metrics
    static_configs:
      - targets: ['localhost:8081']      # 이 주소에서 가져오겠다는 선언
```

API 포트 8080이 아니라 관리 포트 8081을 적는다. 설정을 바꾸고 Prometheus를 재시작한 뒤, `http://localhost:9090/targets`에서 `lms`가 `UP`이면 연결된 것이다.

### 4. 유저가 없으면 만들기

![판서: 커스텀 메트릭, 수집 서버, 시각화 서버까지 준비했지만 실제 유저가 없다. 해결책은 가상 시나리오로 하는 부하 테스트이고 도구로 JMeter, k6, Locust가 있다]({{ site.baseurl }}/assets/img/observability-load-test-tools.png)

수집할 준비를 마쳐도 유저가 없으면 그래프는 비어 있다. 그래서 실제 유저가 있다고 가정하고 시나리오대로 요청을 보낸다. 이것이 부하 테스트다.

| 도구 | 기반 언어 | 시나리오 작성 |
|------|-----------|---------------|
| JMeter | Java | GUI로 만들고 XML 파일로 저장 |
| k6 | Go | JavaScript 코드 |
| Locust | Python | Python 코드 |

수업에서는 k6를 썼다. 아래는 실습 스크립트를 줄인 것이다.

```js
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 5 },     // 30초 동안 5명까지 늘리고
    { duration: '1m30s', target: 5 },   // 1분 30초 유지한다
    // ... 10명, 20명, 40명 단계 생략
  ],
  thresholds: { http_req_failed: ['rate<0.01'] },   // 실패율 1% 미만이어야 통과
};

export default function () {   // 가상 유저 한 명이 되풀이하는 행동
  const res = http.get('http://localhost:8080/courses');
  check(res, { '강좌 목록 200': (r) => r.status === 200 });
  sleep(1);                    // 생각하는 시간
}
```

실제 스크립트의 유저는 강좌 목록 → 강좌 조회 → 수강 신청 → 결제 → 결과 확인을 반복한다. `sleep`이 없으면 쉬지 않고 요청을 보내게 되어 실제 사람의 행동과 멀어진다.

### 5. 첫 결과: 실패율 75%

8분 30초 뒤, 모든 단계가 기준을 어겼다는 결과가 나왔다.

```text
ERRO[0512] thresholds on metrics 'http_req_failed{step:10}, http_req_failed{step:20}, http_req_failed{step:40}, http_req_failed{step:5}' have been crossed
```

서버가 40명을 못 버틴 것처럼 보이지만, 단계별로 나눠 보면 이상하다.

| 동시 사용자 | 실패율 | 강좌 목록 p95 |
|-------------|--------|---------------|
| 5명 | 75.0% | 16ms |
| 10명 | 75.0% | 8ms |
| 20명 | 75.0% | 8ms |
| 40명 | 75.0% | 8ms |

과부하라면 인원이 늘수록 실패율이 오르고 응답도 느려져야 한다. 그런데 실패율이 똑같고 응답은 빨랐다. 서버의 상태 코드별 요청 수를 보니 실패는 500이 아니라 모두 **404**였다.

원인은 데이터였다. k6는 6~10번 강좌에 신청하는데, DB에는 지난 수업의 1~5번 강좌만 있었다. 한 바퀴에 보내는 요청 네 개 중 목록만 성공하고, 강좌 조회 두 번과 수강 신청이 실패해 정확히 75%가 됐다. 결제는 한 건도 일어나지 않았다.

그래서 이 결과로는 서버가 몇 명까지 버티는지 말할 수 없다. 초기화 SQL로 부하 테스트용 강좌를 넣은 뒤 다시 재야 한다.

## 헷갈렸던 부분

### `/actuator/metrics`와 `/actuator/prometheus`

| 구분 | `/actuator/metrics` | `/actuator/prometheus` |
|------|---------------------|------------------------|
| 읽는 주체 | 사람 | Prometheus 서버 |
| 형식 | JSON, 지표 하나씩 조회 | 텍스트, 전체를 한 번에 |
| 이름 | `http.server.requests` | `http_server_requests_seconds_count` |

### YAML 주석은 `//`가 아니다

필기할 때 `prometheus.yml` 설정 옆에 `// 8081에서 가져온다`라고 적었다. Java나 JavaScript의 습관이다. YAML의 주석은 `#`이라서, 이대로 파일에 넣으면 주석으로 처리되지 않아 설정이 잘못된다.

### threshold 실패가 곧 서버 장애는 아니다

threshold는 정해 둔 기준을 넘었는지만 알려 준다. 과부하인지, 테스트 데이터가 없는지, 주소를 잘못 적었는지는 상태 코드와 `check` 결과를 봐야 안다. 긴 테스트를 돌리기 전에 가상 유저 한 명으로 한 바퀴만 돌려 보면 이런 실수를 일찍 찾을 수 있다.

```bash
k6 run --vus 1 --iterations 1 k6/lms.js
```

## 핵심 정리

- "개선했다"고 말하려면 개선 전의 숫자가 필요하다. 지표는 문제가 생기기 전부터 모아야 한다.
- 앱은 지표를 메모리에서 세어 노출하고, Prometheus가 주기적으로 가져가 쌓고, Grafana가 그린다.
- 유저가 없을 때는 부하 테스트로 트래픽을 만든다. 테스트 전에 데이터부터 확인한다.
- 부하를 늘려도 실패율이 그대로라면 성능보다 시나리오나 데이터를 먼저 의심한다.

**더 학습하면 좋은 개념**

- **PromQL의 `rate()`**: Counter는 계속 커지기만 하는 값이라 그대로 그리면 의미를 읽기 어렵다. 초당 증가량으로 바꿔야 트래픽의 변화가 보인다.
- **히스토그램과 p95**: 평균은 느린 요청을 숨긴다. Prometheus에서 백분위를 구하려면 구간별 개수가 필요하다.
- **SLO(서비스 수준 목표)**: "p95 0.3초 이내"처럼 지킬 기준을 정한다. 기준이 있어야 부하 테스트의 통과 여부를 정할 수 있다.
- **카디널리티**: 라벨 값의 종류가 많아지면 Prometheus가 저장할 시계열이 급증한다. 라벨에 유저 id를 넣으면 안 되는 이유다.

## 참고 자료

- [Spring Boot - Metrics](https://docs.spring.io/spring-boot/reference/actuator/metrics.html)
- [Micrometer - Naming Meters](https://docs.micrometer.io/micrometer/reference/concepts/naming.html)
- [Prometheus - Overview](https://prometheus.io/docs/introduction/overview/)
- [Prometheus - Configuration](https://prometheus.io/docs/prometheus/latest/configuration/configuration/)
- [Grafana k6 문서](https://grafana.com/docs/k6/latest/)
- [Grafana k6 - Thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/)
