---
title: "Keepsy 2차 최종 발표 자료"
date: 2026-12-22
category: Projects
subcategory: "Keepsy"
tags:
  - project
  - Next.js
  - React
---

Keepsy 최종 발표에서 쓴 장표 22장을 그대로 올린다. 흩어진 손님 기록을 한 화면에 모으고, 재방문 예측에서 검토된 발송과 성과 검증까지 잇는 흐름을 설명한 발표다.

> **TL;DR**
> - 기록 → 분석 → 제안 → 검토 → 발송 → 성과 추적, 핵심 흐름 한 바퀴에 집중했다.
> - 시술별 재방문 예측과, 일부러 보내지 않은 대조군과의 성과 비교가 다른 CRM과의 차이다.
> - 이슈 286개, 머지된 PR 393개, 결정 기록 155건, 테스트 1,000개(백엔드 745, 프론트엔드 255)로 검증했다.

[발표 자료 PDF 내려받기]({{ site.baseurl }}/assets/files/keepsy-final-presentation.pdf)

## 장표

### 1. 표지 · 기록이 다음 방문으로 이어지는 뷰티샵 CRM

![1번 장표: 표지 · 기록이 다음 방문으로 이어지는 뷰티샵 CRM]({{ site.baseurl }}/assets/img/slides/keepsy/s-01.jpg)

### 2. 육하원칙으로 보는 Keepsy

![2번 장표: 육하원칙으로 보는 Keepsy]({{ site.baseurl }}/assets/img/slides/keepsy/s-02.jpg)

### 3. 세 곳에 흩어진 손님 기록

![3번 장표: 세 곳에 흩어진 손님 기록]({{ site.baseurl }}/assets/img/slides/keepsy/s-03.jpg)

### 4. 이미 돈을 내고 쓰는 CRM 시장

![4번 장표: 이미 돈을 내고 쓰는 CRM 시장]({{ site.baseurl }}/assets/img/slides/keepsy/s-04.jpg)

### 5. K-뷰티 확산, 늘어나는 외국인 손님

![5번 장표: K-뷰티 확산, 늘어나는 외국인 손님]({{ site.baseurl }}/assets/img/slides/keepsy/s-05.jpg)

### 6. 차이는 예측 다음 단계

![6번 장표: 차이는 예측 다음 단계]({{ site.baseurl }}/assets/img/slides/keepsy/s-06.jpg)

### 7. 핵심 흐름 한 바퀴에 집중

![7번 장표: 핵심 흐름 한 바퀴에 집중]({{ site.baseurl }}/assets/img/slides/keepsy/s-07.jpg)

### 8. 가벼운 화면, 서버가 지키는 규칙

![8번 장표: 가벼운 화면, 서버가 지키는 규칙]({{ site.baseurl }}/assets/img/slides/keepsy/s-08.jpg)

### 9. 예약에서 성과까지 한 흐름

![9번 장표: 예약에서 성과까지 한 흐름]({{ site.baseurl }}/assets/img/slides/keepsy/s-09.jpg)

### 10. 시술별 재방문 예측

![10번 장표: 시술별 재방문 예측]({{ site.baseurl }}/assets/img/slides/keepsy/s-10.jpg)

### 11. 검토 후 발송, 대조군 비교

![11번 장표: 검토 후 발송, 대조군 비교]({{ site.baseurl }}/assets/img/slides/keepsy/s-11.jpg)

### 12. 관리자 화면 한국어 ⇄ English

![12번 장표: 관리자 화면 한국어 ⇄ English]({{ site.baseurl }}/assets/img/slides/keepsy/s-12.jpg)

### 13. 노쇼: 기록은 시스템, 판단은 원장

![13번 장표: 노쇼: 기록은 시스템, 판단은 원장]({{ site.baseurl }}/assets/img/slides/keepsy/s-13.jpg)

### 14. 시연

![14번 장표: 시연]({{ site.baseurl }}/assets/img/slides/keepsy/s-14.jpg)

### 15. 5명 역할 분담, 전원 기능 구현

![15번 장표: 5명 역할 분담, 전원 기능 구현]({{ site.baseurl }}/assets/img/slides/keepsy/s-15.jpg)

### 16. 이슈 → PR → 자동 검사 → 리뷰

![16번 장표: 이슈 → PR → 자동 검사 → 리뷰]({{ site.baseurl }}/assets/img/slides/keepsy/s-16.jpg)

### 17. 재현 → 원인 → 수정 → 재검증

![17번 장표: 재현 → 원인 → 수정 → 재검증]({{ site.baseurl }}/assets/img/slides/keepsy/s-17.jpg)

### 18. 측정해서 효과가 확인된 인덱스 2개만 추가

![18번 장표: 측정해서 효과가 확인된 인덱스 2개만 추가]({{ site.baseurl }}/assets/img/slides/keepsy/s-18.jpg)

### 19. 효과가 없어 넣지 않은 후보 3개

![19번 장표: 효과가 없어 넣지 않은 후보 3개]({{ site.baseurl }}/assets/img/slides/keepsy/s-19.jpg)

### 20. 같은 규칙의 AI, 테스트로 검증

![20번 장표: 같은 규칙의 AI, 테스트로 검증]({{ site.baseurl }}/assets/img/slides/keepsy/s-20.jpg)

### 21. 한계와 전환 조건

![21번 장표: 한계와 전환 조건]({{ site.baseurl }}/assets/img/slides/keepsy/s-21.jpg)

### 22. 마무리 · 예측에서 멈추지 않고, 검토된 발송과 성과 검증까지

![22번 장표: 마무리 · 예측에서 멈추지 않고, 검토된 발송과 성과 검증까지]({{ site.baseurl }}/assets/img/slides/keepsy/s-22.jpg)

## 함께 보기

- [Keepsy 첫 화면 성능 개선]({{ site.baseurl }}/keepsy-first-screen-performance.html)
- [포트폴리오 · Keepsy 프로젝트](https://yoosoo2217.github.io/projects/keepsy.html)
