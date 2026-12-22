---
title: "[Spring] 캐시 적용과 로컬 캐시, 분산 캐시"
date: 2026-12-21
last_modified_at: 2026-12-22
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
---

## 학습 배경

![오늘 정리할 것들 슬라이드: 캐시를 왜 쓰는가, 로컬 캐시와 분산 캐시, Hit/Miss와 갱신/파기와 TTL, Redis 분산 캐시의 장단점]({{ site.baseurl }}/assets/img/spring-cache-today-summary.png)

커뮤니티 사이트에서 인기 게시글 Top 10은 **전날 조회 수**를 기준으로 뽑는다. 하루 동안 결과가 바뀌지 않는데도, 사용자가 메인 화면을 열 때마다 서버는 DB에 같은 쿼리를 보낸다. 3초 걸리던 응답이 캐시를 적용하면 0.n초로 줄어든다. 이번 수업은 이 차이가 어디서 나오는지, 그리고 캐시를 붙인 뒤에 무엇을 신경 써야 하는지를 다뤘다.

> **TL;DR**
> - 프로덕트에서 가장 큰 병목은 네트워크 요청이다. 캐시는 DB까지 가는 왕복을 서버 안에서 끊어 응답 시간을 줄인다.
> - 캐시 대상은 **자주 읽히고, 잘 안 바뀌는** 데이터다. 아무 데나 붙이지 않고 요구사항을 보고 고른다.
> - 캐시는 붙이기 쉽다. 어려운 건 **언제 갱신하고 언제 지울지**(데이터 정합성)와 **TTL을 얼마로 둘지**다.
> - 서버가 한 대면 로컬 캐시(Caffeine)로 충분하다. 서버를 여러 대로 늘리면 캐시를 공유하는 분산 캐시(Redis)를 검토한다.

환경: Spring Boot 4.2.0, Java 21, Spring Data JPA, MySQL, Caffeine(로컬 캐시), IntelliJ HTTP Client(`.http` 파일)

## 개념 이해

### 1. 캐시를 왜 써야 하는가 (요구사항과 설계 관점)

![커뮤니티 사이트 판서: 인기 게시글 Top 10을 App의 캐시 저장소에 두면 DB까지 가지 않는다. 프로덕트 개발 시 가장 큰 병목은 네트워크 요청이다]({{ site.baseurl }}/assets/img/spring-cache-network-bottleneck.png)

판서의 빨간 화살표는 최초 호출이다. 사용자 → App → DB → App → 사용자로 네트워크를 두 번 왕복한다. 파란 화살표는 그다음 호출이다. App이 DB 대신 자기 안의 **캐시 저장소**에서 Top 10을 꺼내 바로 응답한다. DB 왕복이 사라지니 응답이 짧아진다.

![Backend Server 판서: 파란 req/res는 DB까지 왕복하고, 초록 req/res는 서버 안의 캐시 저장소에서 끝난다. Http 네트워크 왕복 비용의 감소]({{ site.baseurl }}/assets/img/spring-cache-hit-miss.png)

그렇다고 모든 조회에 캐시를 붙이지는 않는다. 캐시는 DB의 **복사본**이라 원본이 바뀌면 틀린 값이 된다. 그래서 요구사항을 보고 후보를 고른다.

| 기준 | 캐시에 유리 | 캐시에 불리 |
|------|-------------|-------------|
| 조회 빈도 | 많이 읽힌다 (인기 게시글, 강좌 목록) | 거의 안 읽힌다 |
| 수정 주기 | 길다 (하루 1번 집계, 가끔 가격 수정) | 짧다 (실시간 재고, 좌석 수) |
| 값이 틀렸을 때 | 잠깐 옛날 값이어도 괜찮다 | 틀리면 안 된다 (잔액, 결제 상태) |

이미지 같은 정적 파일이 캐시를 가장 많이 쓰는 이유도 같다. 한 번 올라가면 거의 바뀌지 않고, 모두가 같은 파일을 받아 간다.

실습 프로젝트는 LMS 도메인이다. 수강생은 신청할 강좌를 고르려고 **수강 가능 강좌 목록**을 계속 조회하고, 강좌 정보는 강사가 가끔 수정한다. 그래서 목록 조회와 강좌 상세 조회를 캐시 대상으로 잡았다.

### 2. 사용자 흐름을 예측해서 범위를 잡는다

![인기 게시글 상세 API 판서: GET /board/{code}의 결과를 key 1, value 게시글로 캐시 저장소에 둔다. 캐시 사용 시 가장 주의해야 할 점은 DB와의 데이터 정합성]({{ site.baseurl }}/assets/img/spring-cache-board-detail.png)

인기 게시글 Top 10을 본 사용자는 그중 하나를 눌러 **상세 페이지**로 들어갈 가능성이 높다. 그래서 목록만 캐시하지 않고, 상세 조회(`/board/{code}`)도 게시글 번호를 키로 캐시해 둔다. 수업에서는 이것을 **공간적 지역성**을 고려한 설계라고 설명했다. 지금 읽은 데이터와 가까운 데이터를 곧 읽을 테니 함께 준비해 두는 것이다.

같은 판서에 수업에서 가장 강조한 문장이 있다.

> 캐시 사용 시 가장 주의해야 할 점: DB와의 데이터 정합성 문제를 항상 고려해야 한다.

판서 오른쪽처럼 게시글 내용이 "월요일"에서 다른 값으로 바뀌었는데 캐시에는 여전히 "월요일"이 남아 있다면, 사용자는 틀린 글을 보게 된다.

### 3. 로컬 캐시와 분산 캐시 (서버 관점)

![Local Cache 방식과 분산 Cache 방식 판서: 로컬 캐시는 8080, 8081 서버마다 캐시 저장소가 따로 있고, 분산 캐시는 Redis 서버 하나를 두 서버가 함께 쓴다]({{ site.baseurl }}/assets/img/spring-cache-local-vs-distributed.png)

50명을 받을 수 있는 서버에 사용자가 58명 몰리면 서버를 한 대 더 띄우고(8081) 로드 밸런서로 요청을 나눈다. 서버 성능을 올리는 대신 대수를 늘리는 이 방식을 **수평 확장(Scale-out)**이라고 한다.

서버를 키우는 방법은 두 가지다.

![Local Cache 판서: 500명을 수용하는 8080 서버에 1000명이 몰리면 스케일 업이나 스케일 아웃을 고려한다. 스케일 아웃으로 8081 서버를 추가하면 로컬 캐시에 문제점이 생긴다]({{ site.baseurl }}/assets/img/spring-cache-scale-up-out.png)

| 구분 | 스케일 업 (Scale-up) | 스케일 아웃 (Scale-out) |
|------|----------------------|--------------------------|
| 방법 | 사양을 높인다 (2GB → 4GB) | 대수를 늘린다 (2GB 한 대 더) |
| 로컬 캐시 | 서버가 한 대라 그대로 써도 된다 | 서버마다 캐시가 따로 생긴다 |
| 한계 | 한 대의 사양에는 끝이 있다 | 요청 분배와 데이터 공유를 신경 써야 한다 |

이때 캐시를 어디에 두느냐에 따라 두 방식으로 나뉜다.

- **로컬 캐시**: 캐시가 각 서버의 메모리 안에 있다. 8080의 캐시 저장소 1과 8081의 캐시 저장소 2는 **서로 동기화되지 않는다 (얕은 복사).** 8080에서 캐시를 지워도 8081에는 옛날 값이 남는다. 판서의 문구대로 "서버를 수평 확장했을 때 캐시 공유를 위한 추가 작업이 필요하다."
- **분산 캐시**: 캐시를 Redis 같은 별도 서버에 두고, 모든 백엔드 서버가 그곳을 함께 본다. 대신 캐시를 볼 때마다 캐시 서버로 가는 **네트워크 요청**이 생긴다.

| 구분 | 로컬 캐시 (Caffeine 등) | 분산 캐시 (Redis 등) |
|------|-------------------------|----------------------|
| 저장 위치 | 각 서버의 JVM 메모리 | 별도 캐시 서버 |
| 조회 속도 | 가장 빠르다 (네트워크 없음) | 네트워크 왕복이 있다 (그래도 DB보다 빠르다) |
| 서버 간 공유 | 안 된다. 서버마다 값이 다를 수 있다 | 된다. 모든 서버가 같은 값을 본다 |
| 서버 재시작 | 캐시가 같이 날아간다 | 캐시가 남는다 |
| 운영 비용 | 서버를 따로 안 띄워도 된다. 관리가 쉽다 | 캐시 서버를 따로 운영해야 한다. 비용이 든다 |
| 용량 | 애플리케이션 힙 메모리에 묶인다 | 캐시 서버 메모리만큼 따로 늘릴 수 있다 |

**어떤 상황에서 무엇을 고를까**

- 서버가 한 대이거나, 서버마다 값이 잠깐 달라도 괜찮은 데이터(공통 코드, 설정값)라면 로컬 캐시로 충분하다.
- 서버를 여러 대로 늘렸고 수정이 일어나는 데이터라면 분산 캐시가 맞다. 수정 한 번에 모든 서버의 캐시를 맞추기 쉽기 때문이다.
- 배포할 때마다 캐시가 비면 그 순간 DB로 요청이 몰린다. 이게 부담스럽다면 서버 재시작과 상관없는 분산 캐시가 낫다.

### 4. Redis 분산 캐시 환경의 장단점

| 장점 | 단점 |
|------|------|
| 여러 서버가 캐시 하나를 공유하므로 서버를 늘려도 정합성을 맞추기 쉽다 | Redis 서버를 따로 띄우고 관리해야 한다 (비용, 모니터링) |
| 애플리케이션을 재시작·배포해도 캐시가 유지된다 | 캐시를 볼 때마다 네트워크 왕복이 생겨 로컬 캐시보다 느리다 |
| 캐시 용량을 애플리케이션과 따로 늘릴 수 있다 | 객체를 저장하려면 직렬화·역직렬화가 필요하다 |
| 키마다 TTL을 주는 기능이 기본으로 있다 | Redis가 죽으면 모든 서버의 캐시가 한꺼번에 사라진다. 장애 지점이 하나 늘어난다 |

Spring의 캐시 추상화 덕분에 `@Cacheable` 코드는 그대로 두고 저장소만 바꿀 수 있다. `spring-boot-starter-data-redis`를 추가하면 스프링 부트가 `RedisCacheManager`를 만든다.

## 동작 원리

### 캐시 Hit / Miss

![@Cacheable 코스조회 흐름 판서: 초록색은 최초 요청, 빨간색은 최초 이후 요청. 1 요청 → 2 캐시 확인 → 3 없음 → 4, 5 DB 조회 → 6 캐시 저장 → 7 응답]({{ site.baseurl }}/assets/img/spring-cache-cacheable-flow.png)

`@Cacheable`이 붙은 메서드를 호출하면 스프링 프록시가 먼저 캐시 저장소를 본다.

- **캐시 미스(Miss)**: 저장소에 값이 없다. 메서드를 실행해 DB를 조회하고(4, 5), 결과를 캐시에 넣은 뒤(6) 응답한다(7). 판서의 초록색 흐름이다.
- **캐시 히트(Hit)**: 저장소에 값이 있다. 메서드를 **실행하지 않고** 캐시의 값을 바로 돌려준다. 판서의 빨간색(최초 이후 요청) 흐름이다.

```mermaid
flowchart LR
    A[GET /courses] --> B{캐시에 값이 있나?}
    B -->|Hit| C[캐시 값 반환]
    B -->|Miss| D[메서드 실행 / DB 조회]
    D --> E[결과를 캐시에 저장]
    E --> C
```

### 캐시 갱신 / 파기

![캐시 적용 시 가장 고려해야 할 사항 슬라이드: A1 적용 범위 설계, A2 캐시 갱신/파기(최신화). 캐싱된 인기 게시글을 작성자가 내용을 바꾼다면? 데이터 정합성 고려]({{ site.baseurl }}/assets/img/spring-cache-considerations.png)

캐시를 적용하는 건 어노테이션 한 줄이라 쉽다. 신경 써야 하는 건 두 가지다.

1. **적용 범위 설계**: 어떤 조회를 캐시할지 (앞의 개념 이해 1, 2)
2. **캐시 갱신/파기(최신화)**: 원본이 바뀌었을 때 캐시를 언제 고칠지

실습에서는 강사가 강좌 정보를 수정(PATCH, PUT)하는 시점을 갱신·파기 시점으로 잡았다.

| 어노테이션 | 하는 일 | 실습에서 쓴 곳 |
|------------|---------|----------------|
| `@Cacheable` | 값이 있으면 메서드를 건너뛰고, 없으면 실행 결과를 저장 | 목록 조회, 상세 조회 |
| `@CachePut` | 메서드를 **항상** 실행하고 그 결과로 캐시를 덮어씀 (갱신) | 가격 수정 시 해당 강좌 상세 캐시 |
| `@CacheEvict` | 캐시를 지움 (파기). `allEntries = true`면 그 캐시의 키 전부 | 가격 수정 시 목록 캐시 전체 |
| `@Caching` | 위 어노테이션 여러 개를 한 메서드에 함께 붙임 | 가격 수정 메서드 |

상세 캐시는 키가 강좌 하나라 새 값으로 덮으면 되지만, 목록 캐시는 어떤 강좌가 바뀌었는지와 상관없이 목록 전체가 달라진다. 그래서 목록은 통째로 지우고, 다음 조회 때 DB에서 다시 채운다.

### TTL (Time To Live)

TTL은 캐시에 저장된 값이 살아 있는 시간이다. 판서에서 "캐시 폭발"과 TTL을 화살표로 이어 둔 이유가 여기 있다. 넣기만 하고 지우지 않으면 캐시가 메모리를 계속 차지해 서버에 과부하가 온다. 그리고 `@CacheEvict`가 놓친 변경(예: DB를 직접 수정)도 TTL이 지나면 결국 최신 값으로 바뀐다.

| TTL | 장점 | 단점 |
|-----|------|------|
| 짧게 | 옛날 값이 금방 사라진다 | 캐시 미스가 잦아 DB 조회가 늘어난다 |
| 길게 | DB 조회가 줄어든다 | DB와 다른 옛날 값이 오래 보인다 |

**TTL 설정 기준**: 데이터가 얼마나 자주 바뀌는지, 그리고 옛날 값을 얼마나 오래 보여 줘도 괜찮은지를 본다. 전날 기준으로 하루에 한 번 집계하는 인기 게시글 Top 10이라면 다음 집계 시각까지 둬도 된다. 실습은 만료를 눈으로 확인하려고 10초로 짧게 잡았다.

## 코드로 이해하기

### 1. 캐시 기능 켜기와 TTL 설정

```java
@Slf4j
@Configuration
@EnableCaching // @Cacheable, @CachePut, @CacheEvict 가 동작하게 한다
public class CacheConfig {

    @Bean
    public Caffeine<Object, Object> caffeine() {
        return Caffeine.newBuilder()
                .maximumSize(100)                           // 최대 100개, 넘으면 오래 안 쓴 것부터 지운다
                .expireAfterWrite(Duration.ofSeconds(10))   // TTL: 저장하고 10초 뒤 만료
                .scheduler(Scheduler.systemScheduler())     // 만료 시각에 바로 지운다
                .removalListener((key, value, cause) ->
                        log.info("[캐시 삭제] key={}, cause={}", key, cause));
    }
}
```

`spring-boot-starter-cache`와 `caffeine` 의존성이 있으면 스프링 부트는 이 `Caffeine` 빈으로 `CaffeineCacheManager`를 만든다. Caffeine이 없으면 `ConcurrentMapCacheManager`를 쓰는데, 이것은 `HashMap` 같은 저장소라 **만료 기능이 없다.**

`maximumSize`와 `expireAfterWrite`가 앞에서 말한 "캐시 폭발"을 막는 장치다. 개수에 상한을 두고, 시간이 지나면 지운다.

`removalListener`는 캐시가 지워질 때마다 이유(`cause`)를 찍는다.

| `cause` | 지워진 이유 |
|---------|-------------|
| `EXPIRED` | TTL 만료 |
| `EXPLICIT` | `@CacheEvict`로 지움 |
| `REPLACED` | `@CachePut`으로 새 값으로 덮어씀 |
| `SIZE` | `maximumSize`를 넘어서 밀려남 |

### 2. 조회 메서드에 캐시 적용

```java
@Transactional(readOnly = true)
@Cacheable("availableCourses") // 캐시 이름. 파라미터가 없으니 키는 SimpleKey.EMPTY 하나뿐
public List<CourseDTO> findAvailableCourses() {
    log.info("[DB 조회] 수강 가능 강좌 목록");
    slowQuery(); // 무거운 쿼리를 흉내 내려고 1초 기다린다
    return courseRepository.findAvailableCourses().stream().map(CourseDTO::from).toList();
}

@Cacheable(value = "course", key = "#courseId") // 강좌마다 따로 저장 ("course" 캐시의 1, 2, 3 ...)
@Transactional(readOnly = true)
public CourseDTO findCourse(Long courseId) {
    log.info("[DB 조회] 강좌 - courseId={}", courseId);
    slowQuery();
    return CourseDTO.from(courseRepository.findById(courseId).orElseThrow());
}
```

캐시에는 엔티티가 아니라 `record`로 만든 `CourseDTO`를 넣었다. 엔티티는 값이 바뀔 수 있는 객체라서, 누군가 캐시에서 꺼낸 엔티티를 수정하면 캐시 안의 값까지 바뀐다. `record`는 불변이라 여러 요청이 함께 꺼내 써도 안전하다.

### 3. 수정 시 캐시 갱신과 파기

```java
@Transactional
@Caching(
        put = @CachePut(value = "course", key = "#courseId"),             // 이 강좌 상세 캐시는 새 값으로 덮기
        evict = @CacheEvict(value = "availableCourses", allEntries = true) // 목록 캐시는 전부 지우기
)
public CourseDTO changePrice(Long courseId, int price) {
    Course course = courseRepository.findById(courseId).orElseThrow();
    course.changePrice(price);
    log.info("[강좌] 강좌 수정됨 - courseId={}, price={}", courseId, price);
    return CourseDTO.from(course);
}
```

### 4. `.http` 파일로 확인하기

```http
### 1. 목록 -> [DB 조회], [응답 시간] 약 1000 ms (캐시 미스)
GET http://localhost:8080/courses

### 2. 10초 안에 한 번 더 -> [DB 조회] 없음 (캐시 히트)
GET http://localhost:8080/courses

### 3. 캐시 미스와 히트 비교 (StopWatch)
GET http://localhost:8080/courses/compare

### 6. 가격 수정 -> 상세 캐시 cause=REPLACED, 목록 캐시 cause=EXPLICIT
PATCH http://localhost:8080/courses/1/price?price=110000
```

콘솔에 `[DB 조회]` 로그와 SQL이 찍히면 캐시 미스, 찍히지 않으면 캐시 히트다. 조회 메서드가 `slowQuery()`로 1초를 기다리므로 미스는 약 1,000ms가 걸리고, 히트는 프록시가 메서드를 건너뛰어 1ms 안팎으로 끝난다.

<!-- TODO: /courses/compare 응답(예: "캐시 미스 ... ms -> 캐시 적중 ... ms : ...% 감소")을 실제 실행 결과로 붙여 넣기 -->

응답 시간은 서비스 안이 아니라 **컨트롤러**에서 쟀다. 캐시 히트면 프록시가 서비스 메서드를 아예 실행하지 않으므로, 서비스 메서드 안에서 시간을 재면 히트일 때는 아무것도 찍히지 않는다.

## 헷갈렸던 부분

### 로컬 캐시는 서버끼리 동기화되지 않는다

처음에는 서버를 한 대 더 띄우면 캐시도 같이 복제되는 줄 알았다. 실제로는 8080과 8081이 각자 자기 메모리에 캐시를 따로 들고 있다. 8080에서 가격을 수정해 `@CacheEvict`가 실행돼도 지워지는 건 8080의 캐시뿐이고, 8081은 TTL이 끝날 때까지 옛날 가격을 보여 준다. 이 차이는 면접 질문으로도 자주 나온다고 한다.

### TTL이 남아 있는 동안은 DB를 직접 바꿔도 모른다

```sql
UPDATE tbl_course SET price = 99000 WHERE course_id = 2;
```

`@CacheEvict`는 **스프링 메서드를 거친 수정**만 안다. DB에서 직접 값을 바꾸면 캐시는 그 사실을 모르고, 목록을 조회하면 TTL(10초)이 지나 `cause=EXPIRED`가 찍힐 때까지 옛날 가격이 나온다. TTL은 이렇게 갱신·파기를 놓친 경우의 마지막 안전장치 역할도 한다.

### `expireAfterWrite`와 `expireAfterAccess`

| 구분 | `expireAfterWrite` | `expireAfterAccess` |
|------|--------------------|---------------------|
| 기준 시각 | 저장(put)한 시각 | 마지막으로 읽은 시각 |
| 계속 조회되는 값 | 시간이 되면 만료되어 DB를 다시 본다 | 만료되지 않아 옛날 값이 계속 남을 수 있다 |
| 어울리는 경우 | 정합성이 중요한 데이터 | 잘 안 바뀌고, 자주 안 쓰는 값만 내보내고 싶을 때 |

인기 게시글처럼 많이 읽히는 데이터에 `expireAfterAccess`를 쓰면 읽힐 때마다 만료 시각이 밀려서, 값이 사실상 영원히 남는다. 실습에서 `expireAfterWrite`를 쓴 이유다.

## 핵심 정리

- 캐시는 DB까지 가는 네트워크 왕복을 서버 안에서 끊어 응답 시간을 줄인다.
- 대상은 **조회가 잦고 수정 주기가 긴** 데이터다. 사용자 흐름을 예측해 목록과 상세를 함께 캐시하기도 한다.
- `@Cacheable`은 히트면 메서드를 건너뛰고, 미스면 실행 결과를 저장한다. 수정 시점에 `@CachePut`(갱신)과 `@CacheEvict`(파기)로 정합성을 맞춘다.
- TTL은 짧으면 DB 부하, 길면 옛날 값 노출이다. 데이터가 바뀌는 주기를 보고 정한다.
- 로컬 캐시는 빠르고 관리가 쉽지만 서버끼리 공유되지 않는다. 서버를 수평 확장하면 Redis 같은 분산 캐시를 검토한다.

**더 학습하면 좋은 개념**

- **Cache Stampede (Thundering Herd)**: 많이 읽히는 키가 TTL로 만료되는 순간 요청이 한꺼번에 DB로 몰리는 현상. TTL을 정할 때 함께 고려해야 한다.
- **캐시 전략 패턴 (Cache-Aside, Write-Through, Write-Back)**: 오늘 쓴 `@Cacheable` 방식은 Cache-Aside다. 쓰기까지 캐시를 거치는 다른 전략과 비교하면 갱신·파기 시점을 더 넓게 볼 수 있다.
- **Redis 자료구조와 직렬화**: 분산 캐시로 옮기면 DTO를 JSON 등으로 직렬화해야 한다. `RedisCacheConfiguration`의 직렬화 설정을 알아 둘 만하다.
- **HTTP 캐싱 (Cache-Control, ETag)과 CDN**: 이미지 같은 정적 파일 캐시는 서버가 아니라 브라우저와 CDN에서 일어난다. 서버 캐시와 계층이 어떻게 다른지 비교해 볼 만하다.
- **2단계 캐시 (로컬 + 분산)**: 로컬 캐시의 속도와 분산 캐시의 공유를 함께 쓰는 구조. 서버 간 로컬 캐시를 맞추려고 Redis Pub/Sub으로 무효화 메시지를 보내기도 한다.

## 참고 자료

- [Spring Framework - Cache Abstraction](https://docs.spring.io/spring-framework/reference/integration/cache.html)
- [Spring Boot - Caching](https://docs.spring.io/spring-boot/reference/io/caching.html)
- [Caffeine Wiki - Eviction](https://github.com/ben-manes/caffeine/wiki/Eviction)
- [Spring Data Redis - Redis Cache](https://docs.spring.io/spring-data/redis/reference/redis/redis-cache.html)
