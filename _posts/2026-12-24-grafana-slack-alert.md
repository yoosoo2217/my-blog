---
title: "[Grafana] Slack 장애 알람 설정"
date: 2026-12-24
category: Study
subcategory: "Backend"
tags:
  - Grafana
  - Spring
---

## 학습 배경

대시보드를 아무리 잘 만들어도 보고 있는 사람이 없으면 장애를 모른다. 새벽에 결제가 막혀도 누군가 화면을 열 때까지 그대로다. 그래서 사람이 그래프를 찾아가는 대신, 이상이 생기면 **그래프가 사람을 부르게** 해야 한다.

이번 수업에서는 Prometheus의 지표와 Loki의 로그를 Grafana 알람에 연결하고 Slack으로 보내는 과정을 다뤘다.

> **TL;DR**
> - 알람은 "무엇을 볼지, 언제 울릴지, 어디로 보낼지"를 정하는 일이다.
> - 임계값은 감이 아니라 약속(SLO), 측정한 한계, 평소 값, 상태 중 하나를 근거로 정한다.
> - 알람은 장애보다 늦게 오고, 해결 알림은 더 늦게 온다. 최근 5분을 보는 쿼리이기 때문이다.

환경: Windows 11, Spring Boot 4.2.0, Prometheus 3.17.0, Loki 3.7, Grafana, k6. 지표 수집은 [Prometheus와 k6 글]({{ site.baseurl }}/spring-prometheus-k6-load-test.html), 로그 수집은 [Loki 글]({{ site.baseurl }}/spring-loki-structured-logging.html)에서 다뤘다.

## 개념 이해

### 알람을 이루는 네 가지

| 구성 | 답하는 질문 | 이번 설정 |
|------|-------------|-----------|
| 데이터소스 (Data source) | 어디에 물어볼까? | Prometheus, Loki |
| 알람 규칙 (Alert rule) | 무엇이 어떻게 되면 울릴까? | 결제 성공률 90% 미만 등 5개 |
| 연락처 (Contact point) | 어디로 보낼까? | Slack 채널 |
| 알림 정책 (Notification policy) | 얼마나 빨리, 자주 보낼까? | 10초 묶고 5분마다 반복 |

Grafana는 지표나 로그를 직접 저장하지 않는다. 규칙을 검사할 때마다 데이터소스에 물어보고 그 답으로 판단한다.

### 임계값의 근거

"큐가 10을 넘으면"의 10은 어디서 나왔을까? 근거가 없으면 알람이 너무 자주 울리거나 아예 울리지 않는다. 수업에서 만든 규칙은 근거가 서로 다르다.

| 알람 | 조건 | 근거 | 데이터소스 | Pending |
|------|------|------|------------|---------|
| ① 결제 성공률 하락 | 0.9 미만 | 약속 (SLO) | Prometheus | 1분 |
| ② 결제가 밀린다 | 큐 10 초과 | 부하 테스트로 잰 한계 | Prometheus | 1분 |
| ③ 서버 오류 로그 | 0건 초과 | 평소 값이 0 | Loki | 없음 |
| ④ 서버 무응답 | `up` 1 미만 | 있다 / 없다 | Prometheus | 1분 |
| ⑤ API 응답 지연 | p95 0.3초 초과 | 약속 (SLO) | Prometheus | 5분 |

SLO(Service Level Objective)는 서비스가 지키기로 한 목표 수준이다.

## 동작 원리

```mermaid
flowchart LR
    N[Normal] -->|조건을 넘음| P[Pending]
    P -->|계속 넘음| F[Firing]
    P -->|값이 돌아옴| N
    F -->|값이 돌아옴| N
```

조건을 넘었다고 바로 울리지 않는다. **Pending** 동안 계속 넘어야 **Firing**이 된다. 잠깐 튄 값에 사람을 깨우지 않으려는 장치다.

Firing이 된 뒤에는 알림 정책이 보낼 시점을 정한다.

| 설정 | 뜻 | 기본값 | 수업 값 |
|------|----|--------|---------|
| Group wait | 첫 알림 전에 같은 묶음을 기다리는 시간 | 30초 | 10초 |
| Group interval | 묶음이 바뀌었을 때 다시 보내기까지의 시간 | 5분 | 1분 |
| Repeat interval | 해결되지 않은 알람을 다시 보내는 간격 | 4시간 | 5분 |

수업 값은 결과를 빨리 보려고 줄인 것이다. 운영에서 그대로 쓰면 같은 알람이 5분마다 와서 금방 무시하게 된다.

## 단계별 설정

### 1. 서버 켜기

Loki → 앱 → Prometheus → Grafana 순서로 켠다. 앱이 시작하면서 로그를 보내기 때문에 Loki가 먼저다. 실행 파일은 설치한 폴더의 경로로 바꾼다.

```powershell
C:\dev\loki-windows-amd64.exe --config.file=loki-config.yaml
C:\dev\prometheus-3.17.0.windows-amd64\prometheus.exe --config.file=prometheus.yml
```

Grafana는 Windows 서비스로 설치되어 있어서, 관리자 권한 PowerShell에서 시작했다.

```powershell
Start-Service Grafana
```

### 2. 데이터소스 연결

`Connections → Data sources`에서 Prometheus(`http://localhost:9090`)와 Loki(`http://localhost:3100`)를 추가한다.

![Grafana의 Loki 데이터소스 설정 화면. Connection의 URL에 http://localhost:3100을 직접 입력했다]({{ site.baseurl }}/assets/img/observability-grafana-loki-datasource.png)

Loki의 URL 칸에는 처음부터 `http://localhost:3100`이 흐리게 보인다. 채워진 값이 아니라 **예시 문구(placeholder)**라서 직접 입력해야 한다. 그냥 저장하면 URL이 올바르지 않다는 오류가 난다.

그다음 `Dashboards → New → Import dashboard`에서 준비된 대시보드 JSON 두 개를 불러왔다. 알람 메시지에 관련 패널의 링크를 붙이려면 대시보드가 먼저 있어야 한다.

### 3. Slack 연락처 만들기

Slack의 Incoming Webhook은 메시지를 받는 전용 주소다. 이 주소로 HTTP 요청을 보내면 연결된 채널에 글이 올라간다.

`Alerting → Notification configuration`에서 연락처를 만들고 Integration을 Slack으로 바꾼다. Webhook 방식에서는 Recipient와 Token을 비워 둔다.

![Grafana의 연락처 생성 화면. 이름은 lms-slack, Integration은 Slack이고 Webhook URL은 가렸다. 오른쪽 아래에 Slack으로 도착한 TestAlert 알림이 보인다]({{ site.baseurl }}/assets/img/observability-grafana-contact-point.png)

Test를 누르자 오른쪽 아래처럼 Slack에 `[FIRING:1] TestAlert Grafana`가 도착했다. Grafana에서 Slack까지의 길은 연결된 것이다.

**Webhook URL은 비밀번호처럼 다룬다.** 별도의 로그인이 없어서 주소를 아는 사람은 누구나 채널에 글을 쓸 수 있다. 코드, Git, 스크린샷에 남기지 않아야 하고, 위 화면에서도 가렸다.

### 4. 메시지 모양 바꾸기

기본 메시지는 영어로 된 긴 목록이라 급할 때 읽기 어렵다. Grafana의 알림 템플릿으로 필요한 내용만 남길 수 있다. 아래는 구조를 보여 주려고 새로 쓴 최소 예시 코드다.

{% raw %}
```text
{{ define "simple.title" }}{{ if eq .Status "firing" }}[장애]{{ else }}[해결]{{ end }} {{ .CommonLabels.alertname }}{{ end }}

{{ define "simple.text" }}{{ range .Alerts }}
{{ .Annotations.summary }}
현재: {{ .Annotations.description }}
할 일: {{ .Annotations.runbook }}
{{ end }}{{ end }}
```
{% endraw %}

템플릿을 만든 뒤에는 연락처의 Title과 Text Body에서 불러와야 적용된다. 메시지에는 세 가지가 있으면 된다. 무엇이 잘못됐는지, 지금 값이 얼마인지, **받은 사람이 무엇을 해야 하는지**다.

### 5. 규칙 만들기: 결제 성공률

`Alerting → Alert rules`에서 규칙을 만든다. 최근 5분의 결제 성공률을 구하는 PromQL이다.

```text
sum(rate(lms_payment_results_total{result="completed"}[5m]))
  / sum(rate(lms_payment_results_total[5m]))
```

| 항목 | 값 | 이유 |
|------|----|------|
| 조건 | IS BELOW 0.9 | 약속한 성공률 90% |
| 라벨 | `severity=critical` | 메시지의 긴급도를 정한다 |
| 검사 간격 | 10초 | 수업에서 빨리 확인하려고 |
| Pending | 1분 | 잠깐 떨어진 값은 무시 |
| 데이터 없음 | Normal | 결제가 없으면 0 ÷ 0이라 값이 없다 |

### 6. 규칙 만들기: 오류 로그

지표가 아니라 로그로도 알람을 만들 수 있다. 데이터소스를 Loki로 바꾸고 LogQL을 쓴다.

```text
sum(count_over_time({app="lms", level="ERROR"} [5m]))
```

이 알람은 Pending 없이 한 건부터 울린다. 그래서 **로그 레벨을 제대로 나눠 두는 것이 먼저**다. 결제 거절까지 ERROR로 남겼다면 거절될 때마다 울렸을 것이다.

### 7. 장애를 일부러 만들기

알람은 울려 봐야 믿을 수 있다. k6 스크립트의 `fail` 시나리오는 유저 5명이 결제하는 동안 결제 시스템을 3분간 거절 상태로 바꾼다.

```bash
k6 run -e CASE=fail k6/alert.js
```

실행한 뒤 앱의 지표를 확인했다. 앱을 켠 뒤의 누적값이라 평소 트래픽도 섞여 있다.

| 항목 | 값 |
|------|----|
| 결제 완료 / 실패 | 240건 / 134건 |
| 누적 결제 성공률 | 64.2% |
| 서버 오류 (5xx) | 0건 |
| `POST /payments` 평균 응답 | 약 6ms |
| 결제 시스템 평균 응답 | 약 3초 |

결제 세 건 중 한 건 이상이 실패했는데 **서버 오류는 0건이고 API 응답도 빨랐다**. 결제 요청은 202로 먼저 답하고 승인은 `@Async` 스레드에서 처리하기 때문이다. 오류율과 응답 시간만 봤다면 이 장애를 놓쳤을 것이다. 그래서 결제 성공률이라는 업무 지표에 알람을 따로 건다.

## 헷갈렸던 부분

### 알람이 장애보다 늦는 이유

거절이 시작된 순간 알람이 오지 않는다. 아래 시간이 차례로 더해진다.

| 단계 | 걸리는 시간 |
|------|-------------|
| 최근 5분 성공률이 90% 아래로 내려가기 | 약 30초 |
| Pending | 1분 |
| Group wait | 10초 |
| 합계 | 약 1분 40초 |

약 30초는 수업 자료의 기준값이고 트래픽에 따라 달라진다. 해결 알림은 더 늦다. 결제가 정상으로 돌아와도 실패 기록이 "최근 5분" 범위에서 충분히 빠져나가야 성공률이 회복된다.

### 데이터 없음은 정상일까

| 상황 | 데이터 없음의 뜻 | 설정 |
|------|------------------|------|
| 결제 성공률 | 결제한 사람이 없다 | Normal |
| 서버 무응답 | 상태를 확인할 수 없다 | Alerting |

서버가 꺼지면 성공률 알람은 값이 없어서 울리지 않는다. 그래서 `up{job="lms"}`을 보는 알람이 따로 필요하다. 같은 "값 없음"이라도 규칙마다 뜻이 다르다.

### 강좌가 없으면 부하 테스트도 없다

[지난 글]({{ site.baseurl }}/spring-prometheus-k6-load-test.html)에서는 부하 테스트용 강좌가 없어 실패율이 75%로 나왔다. 이번 스크립트는 시작할 때 6번 강좌를 먼저 조회하고, 404면 바로 멈춘다. 초기화 SQL을 실행한 뒤에는 결제까지 정상으로 진행됐다. 긴 테스트 앞에는 이런 사전 확인을 두는 편이 낫다.

## 핵심 정리

- 알람을 만들기 전에 임계값의 근거부터 정한다.
- 서버 지표가 정상이어도 업무는 실패할 수 있다. 업무 지표에도 알람을 건다.
- 받은 사람이 할 일을 메시지에 적는다. 할 일이 없는 알람은 줄일 후보다.
- 부하 테스트나 배포처럼 울릴 것을 아는 동안에는 Silence로 알림만 잠시 끈다.

**더 학습하면 좋은 개념**

- **알람 피로(Alert fatigue)**: 의미 없는 알람이 많으면 진짜 알람도 무시한다. 규칙을 늘리는 것보다 줄이는 기준이 필요하다.
- **에러 버짓(Error budget)**: 성공률 90%가 약속이면 10%는 허용한 실패다. 남은 양을 보고 배포 속도를 조절할 수 있다.
- **알람 프로비저닝**: 화면에서 만든 규칙은 기록이 남지 않는다. 파일로 관리하면 Git으로 변경을 추적할 수 있다.
- **포스트모템(Postmortem)**: 장애의 시각, 원인, 조치, 재발 방지를 남기는 문서다. 알람 다음 단계의 일이다.

## 참고 자료

- [Grafana - Alerting](https://grafana.com/docs/grafana/latest/alerting/)
- [Grafana - Slack 연락처 설정](https://grafana.com/docs/grafana/latest/alerting/configure-notifications/manage-contact-points/integrations/configure-slack/)
- [Grafana - 알림 묶기](https://grafana.com/docs/grafana/latest/alerting/fundamentals/notifications/group-alert-notifications/)
- [Grafana - 알림 템플릿](https://grafana.com/docs/grafana/latest/alerting/configure-notifications/template-notifications/)
- [Slack - Incoming Webhooks](https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/)
- 수업 자료: Grafana 알람 → Slack 설정 따라하기 (Notion, 비공개)
