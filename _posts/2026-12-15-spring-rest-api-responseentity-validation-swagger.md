---
title: "[Spring] REST API 응답 제어, 유효성 검사와 Swagger 문서화"
date: 2026-12-15
category: Study
subcategory: "Backend"
tags:
  - Spring
  - Java
  - REST
  - Swagger
---

## 학습 배경

지금까지 Spring 컨트롤러는 화면(HTML)을 돌려주는 용도로만 썼다. 오늘은 화면 대신 **데이터(JSON)와 상태 코드**를 돌려주는 REST API를 만들었다. 수업 예제는 `UserDTO`였지만, 실습 프로젝트에서는 주제를 바꿔 **공연 티켓 예매 API**로 만들었다. 20시 정각에 티켓이 열리고, 앞줄 `A-1` 좌석을 수많은 사람이 동시에 누르는 상황이다.

이 상황을 놓고 보니 궁금한 것이 생겼다.

- 좌석이 이미 팔렸을 때, 없는 예매 번호를 조회했을 때, 서버가 진짜 고장 났을 때를 프론트는 어떻게 구분할까?
- 잘못된 값이 들어오면 누가, 어디서 막아야 할까?
- 프론트 개발자에게 "이 API는 이렇게 쓰세요"를 어떻게 알려 줄까?

> **TL;DR**
> - `@RestController`의 반환값은 `HttpMessageConverter`가 응답 바디로 바꾼다. 상태 코드와 헤더까지 정하려면 `ResponseEntity`를 반환한다.
> - 같은 실패라도 이유마다 상태 코드가 달라야 한다. 없는 예매는 404, 이미 팔린 좌석은 409, 생성 성공은 201 + `Location` 헤더, 삭제 성공은 204.
> - 입력 검증은 `@Valid` + Bean Validation 어노테이션으로, 예외 응답은 `@ControllerAdvice`로 한곳에 모은다.
> - API 문서는 springdoc-openapi로 만든다. Spring Boot 4에서는 springdoc 3.x를 쓴다.
> - Boot 4(Jackson 3)에서는 JSON에 빠진 값을 `int` 필드에 넣으려 하면 `@Valid`보다 먼저 400이 난다.

환경: Spring Boot 4.2.0, Java 21, `springdoc-openapi-starter-webmvc-ui` 3.2.1. 아직 DB 없이 컨트롤러의 `List<ReservationDTO>` 필드를 DB 대신 쓴다.

## 개념 이해

### @RestController와 반환 타입

`@RestController`는 `@Controller`에 `@ResponseBody`를 모든 메서드에 붙인 것과 같다. 반환값을 뷰 이름으로 해석하지 않고, `HttpMessageConverter`가 응답 바디에 그대로 써 준다. 반환 타입에 따라 응답 모양이 달라진다.

| 반환 타입 | 응답 바디 | 비고 |
|-----------|-----------|------|
| `String` | 문자열 그대로 | `Content-Type: text/plain` |
| `int` 등 기본형 | 값 그대로 | |
| 객체(DTO) | `{ }` JSON | 필드 이름(getter 기준)이 key가 된다 |
| `List` | `[ ]` JSON 배열 | |
| `Map` | `{ }` JSON | `Integer` key는 `"404"`처럼 문자열이 된다. `HashMap`은 순서를 보장하지 않는다 |
| `byte[]` (이미지) | 바이너리 | `produces = MediaType.IMAGE_PNG_VALUE`로 타입을 알려 줘야 한다 |

`@RequestBody`와 `@ResponseBody`는 이름이 비슷해서 헷갈렸는데, 방향이 반대다.

| 구분 | `@RequestBody` | `@ResponseBody` |
|------|----------------|-----------------|
| 방향 | 요청 바디 → Java 객체 | Java 객체 → 응답 바디 |
| 과정 | 역직렬화 | 직렬화 |
| 붙이는 곳 | 메서드 파라미터 | 메서드(또는 클래스) |

### ResponseEntity: 바디, 헤더, 상태 코드를 한 번에

그냥 객체를 반환하면 상태 코드는 항상 200이다. "없는 예매"나 "이미 팔린 좌석"을 알리려면 상태 코드를 직접 정해야 한다. `ResponseEntity`가 그 역할을 한다.

| 상황 | 메서드 | URI | 성공 | 실패 |
|------|--------|-----|------|------|
| 예매 목록 | `GET` | `/entity/reservations` | 200 OK | |
| 예매 상세 | `GET` | `/entity/reservations/{no}` | 200 OK | 404 Not Found |
| 예매하기 | `POST` | `/entity/reservations` | 201 Created + `Location` | 409 Conflict |
| 좌석 변경 | `PUT` | `/entity/reservations/{no}` | 200 OK | 404, 409 |
| 예매 취소 | `DELETE` | `/entity/reservations/{no}` | 204 No Content | 404 |

URI에는 자원(명사)만 두고, 무엇을 할지는 HTTP 메서드(동사)로 표현한다. `/doReserve`, `/cancelReservation`처럼 URI에 동사를 넣지 않는다.

### POST와 PUT, 멱등성

| 구분 | `POST` | `PUT` |
|------|--------|-------|
| 의미 | 새 자원 생성 | 자원 전체를 보낸 값으로 교체 |
| URI를 정하는 쪽 | 서버 (`no`를 서버가 부여) | 클라이언트 (`/reservations/1`) |
| 멱등성 | 없음: 두 번 보내면 예매가 두 건 생긴다 | 있음: 두 번 보내도 결과가 같다 |

멱등성은 "같은 요청을 여러 번 보내도 서버 상태가 한 번 보낸 것과 같다"는 뜻이다. 일부 필드만 바꿀 때는 `PATCH`를 쓴다.

### HATEOAS

응답에 "다음에 할 수 있는 행동"의 링크를 함께 담는 방식이다. 수업에서는 주문 예시로 설명했다. 주문 상태가 `ORDERED`면 `self`, `cancel`, `payment` 링크를, `CANCELLED`면 `self`, `reorder` 링크만 준다. 클라이언트는 URL을 하드코딩하지 않고 받은 링크를 따라가면 된다.

`spring-boot-starter-hateoas`의 주요 도구는 다음과 같다.

| 이름 | 역할 |
|------|------|
| `EntityModel<T>` | DTO와 링크를 함께 감싸는 래퍼 |
| `linkTo(...)` | 컨트롤러 메서드의 URL로 링크를 만든다 |
| `methodOn(Controller.class)` | 메서드 호출을 기록하는 프록시. 실제로 메서드를 실행하지는 않는다 |
| `withSelfRel()` / `withRel("cancel")` | 링크 이름 붙이기 |

## 동작 원리

요청 하나가 들어와서 응답이 나갈 때까지의 흐름이다. 오늘 겪은 400과 404가 각각 어느 단계에서 났는지 표시했다.

```mermaid
flowchart TB
    A["요청 POST /entity/reservations"] --> B{"URL에 맞는<br/>핸들러가 있는가?"}
    B -->|없음| X1["Spring 기본 404<br/>timestamp, status, error, path"]
    B -->|있음| C["HttpMessageConverter(Jackson)<br/>JSON → ReservationDTO"]
    C -->|역직렬화 실패| X2["400 Bad Request<br/>메서드 본문은 실행되지 않음"]
    C --> D{"@Valid 검사"}
    D -->|실패| X3["MethodArgumentNotValidException<br/>→ @ControllerAdvice"]
    D -->|통과| E["컨트롤러 메서드 실행"]
    E --> F["ResponseEntity<br/>상태 코드 + 헤더 + 바디"]
    F --> G["HttpMessageConverter<br/>객체 → JSON"]
```

핵심은 **컨트롤러 메서드가 실행되기 전에 실패하는 지점이 두 군데**라는 것이다. 핸들러를 못 찾거나, JSON을 객체로 못 바꾸면 내 코드는 한 줄도 돌지 않는다.

## 코드로 이해하기

### 1. 공통 응답 템플릿

여러 개발자가 API를 만들어도 응답 모양이 같도록, 모든 응답을 `ResponseMessage`에 담기로 했다.

```java
@Getter @Setter @NoArgsConstructor @AllArgsConstructor
public class ResponseMessage {
    private int httpStatusCode;
    private String message;
    private Map<String, Object> data;   // 실패 시 null
}
```

### 2. ResponseEntity를 만드는 두 가지 방식

목록 조회는 생성자 방식, 상세 조회는 빌더(메서드 체이닝) 방식으로 써 봤다.

```java
// 생성자 방식: 바디, 헤더, 상태 코드 순서
return new ResponseEntity<>(responseMessage, headers, HttpStatus.OK);

// 빌더 방식: 실무에서 더 많이 쓴다
return ResponseEntity
        .ok()
        .headers(headers)
        .body(new ResponseMessage(200, "조회 성공~~", responseMap));
```

빌더 방식은 `ok()`, `created()`, `noContent()`처럼 메서드 이름만 봐도 상태 코드가 읽혀서 더 편했다.

### 3. 없는 예매는 500이 아니라 404

처음에는 `.toList().get(0)`으로 예매를 꺼냈다. 없는 번호(999)를 조회하면 `IndexOutOfBoundsException`이 나고 Spring은 500을 보낸다. 프론트는 500을 받으면 "서버 점검 중"을 띄울 텐데, 실제 상황은 "그런 예매가 없다"다. 그래서 `Optional`로 받고, 없으면 404를 직접 보냈다.

```java
Optional<ReservationDTO> foundReservation = findReservation(reservationNo);

if (foundReservation.isEmpty()) {
    return ResponseEntity
            .status(HttpStatus.NOT_FOUND)
            .body(new ResponseMessage(404, reservationNo + "번 예매 내역은 존재하지 않습니다.", null));
}
```

실패 응답도 `ResponseMessage` 모양으로 보낸다. 성공과 실패의 응답 모양이 같으면 프론트가 처리하기 쉽다.

### 4. 예매하기: 201 Created와 409 Conflict

20시 정각에 `A-1`을 수만 명이 누르면 성공하는 사람은 한 명뿐이다. 나머지에게 보낼 상태 코드를 비교해 봤다.

| 상태 코드 | 프론트가 띄울 안내 | 맞는가? |
|-----------|-------------------|---------|
| 500 Internal Server Error | "서버 점검 중입니다" | 아니다. 서버는 멀쩡하다 |
| 404 Not Found | "없는 좌석입니다" | 아니다. 좌석은 있다 |
| 409 Conflict | "이미 선택된 좌석입니다" + 배치도 새로고침 | 맞다 |

409는 "요청 자체는 올바르지만 지금 서버 상태와 충돌한다"는 뜻이다.

```java
@PostMapping("/reservations")
public ResponseEntity<?> reserve(@RequestBody ReservationDTO newReservation) {
    if (isSeatTaken(newReservation.getSeat(), 0)) {
        return ResponseEntity
                .status(HttpStatus.CONFLICT)
                .body(new ResponseMessage(409, newReservation.getSeat() + " 좌석은 이미 예매되었습니다.", null));
    }

    int newReservationNo = reservations.isEmpty() ? 1 : reservations.get(reservations.size() - 1).getNo() + 1;
    newReservation.setNo(newReservationNo);
    newReservation.setReservedAt(LocalDateTime.now().withNano(0));
    reservations.add(newReservation);

    return ResponseEntity
            .created(URI.create("/entity/reservations/" + newReservationNo))
            .build();
}
```

- 성공하면 201과 함께 `Location` 헤더에 새 예매 주소를 담는다. 프론트는 그 주소로 바로 상세 조회를 하거나 예매 완료 화면으로 이동할 수 있다.
- 바디가 있을 수도, 없을 수도 있으므로 반환 타입은 와일드카드 `ResponseEntity<?>`로 했다.
- `@RequestBody`는 JSON key와 DTO 필드 이름이 같아야 값이 들어간다. key가 다르면 **에러 없이 `null`**이 된다. 프론트와 key 이름을 약속해야 하는 이유다.

실제 티켓팅 서비스는 동시에 들어온 요청 중 한 명만 성공시키려고 DB 잠금(Lock) 등을 쓴다. 지금은 DB 없이 "실패를 어떤 상태 코드로 알릴지"에 집중했다.

### 5. 좌석 변경은 200, 취소는 204

수업 예제에서는 수정에 201을 썼지만, 프로젝트에서는 200으로 바꿨다. 201은 "새 자원이 생겼다"는 뜻인데 수정은 기존 자원을 바꾸는 것이기 때문이다. 수정된 결과를 바디에 담아 주면 프론트는 다시 조회하지 않고 화면을 갱신할 수 있다.

```java
// PUT: 수정 성공
return ResponseEntity.ok().body(new ResponseMessage(200, "좌석 변경 성공!", responseMap));

// DELETE: 성공했고 더 돌려줄 내용은 없다
return ResponseEntity.noContent().build();
```

### 6. 유효성 검사와 전역 예외 처리

> 아래 코드는 수업 내용을 예매 DTO에 옮겨 본 예시 코드다. 실습 프로젝트에는 아직 `spring-boot-starter-validation`을 넣지 않았다.

먼저 처리하지 않은 예외가 어떻게 되는지 봤다. 수업에서는 `UserNotFoundException` 같은 사용자 정의 예외를 던졌는데, 아무도 잡지 않으면 Spring이 기본 500 JSON을 보낸다. `@ControllerAdvice`와 `@ExceptionHandler`를 쓰면 예외별 응답을 한곳에서 정할 수 있다.

```java
@ControllerAdvice
public class ExceptionAdvice {

    @ExceptionHandler(UserNotFoundException.class)
    public ResponseEntity<ErrorResponse> handleNotFound(UserNotFoundException e) {
        // code, description, detail (값은 예시)
        ErrorResponse error = new ErrorResponse("ERROR_CODE_00000", "회원 정보 조회 실패", e.getMessage());
        return new ResponseEntity<>(error, HttpStatus.NOT_FOUND);
    }
}
```

입력값 검증은 DTO 필드에 어노테이션을 붙이고, 컨트롤러 파라미터에 `@Valid`를 붙인다.

```java
// 예시 코드
public class ReservationDTO {
    @NotBlank
    @Pattern(regexp = "^[A-Z]-\\d+$")   // A-1 형식
    private String seat;

    @NotBlank
    @Size(min = 4, max = 4)
    private String pwd;
}

@PostMapping("/reservations")
public ResponseEntity<?> reserve(@Valid @RequestBody ReservationDTO newReservation) { ... }
```

| 어노테이션 | 검사 내용 |
|-----------|-----------|
| `@NotNull` | `null`만 막는다. `""`, `" "`는 통과 |
| `@NotBlank` | `null`, `""`, `" "` 모두 막는다 (문자열 전용) |
| `@Size(min, max)` | 길이 범위 |
| `@Pattern(regexp)` | 정규식 |
| `@Min` / `@Max` | 숫자 범위 |
| `@Past` / `@Future` | 과거 / 미래 날짜 |

검증에 실패하면 `MethodArgumentNotValidException`이 발생한다. 수업에서는 이 예외를 받아 어떤 어노테이션에서 걸렸는지(`getCode()`)에 따라 `ERROR_CODE_00001`~`00005`를 나눴다.

```java
@ExceptionHandler(MethodArgumentNotValidException.class)
public ResponseEntity<ErrorResponse> handleValid(MethodArgumentNotValidException e) {
    String code = "";
    switch (e.getBindingResult().getFieldError().getCode()) {
        case "NotNull":  code = "ERROR_CODE_00001"; break;
        case "NotBlank": code = "ERROR_CODE_00002"; break;
        case "Size":     code = "ERROR_CODE_00003"; break;
        case "Pattern":  code = "ERROR_CODE_00004"; break;
        case "Past":     code = "ERROR_CODE_00005"; break;
        default:         code = "ERROR_CODE_99999";
    }
    // ...
}
```

`break`를 빠뜨리면 다음 `case`로 그대로 넘어가서(fall-through) 엉뚱한 코드가 들어간다. 그리고 `getFieldError()`는 여러 필드가 동시에 틀려도 **그중 하나만** 돌려주며, 어느 것을 줄지는 정해져 있지 않다. 틀린 항목을 모두 보여 주려면 `getFieldErrors()`로 목록을 받아야 한다.

### 7. HATEOAS: 어셈블러로 분리하기

> 수업 예제(회원 API) 기준의 예시 코드다.

링크를 컨트롤러 안에서 직접 만들 수도 있지만, 메서드마다 같은 코드가 반복되고 컨트롤러가 비대해진다. `RepresentationModelAssembler`를 구현한 `@Component`로 분리하는 방식이 권장된다.

```java
@Component
public class UserModelAssembler implements RepresentationModelAssembler<UserDTO, EntityModel<UserDTO>> {
    @Override
    public EntityModel<UserDTO> toModel(UserDTO user) {
        return EntityModel.of(user,
                linkTo(methodOn(HateoasController.class).findUserByNo(user.getNo())).withSelfRel(),
                linkTo(methodOn(HateoasController.class).findAllUsers()).withRel("users"));
    }
}

// 컨트롤러는 변환만 맡긴다
List<EntityModel<UserDTO>> result = users.stream().map(assembler::toModel).toList();
```

| 방식 | 장점 | 단점 |
|------|------|------|
| 컨트롤러에서 직접 | 코드 위치가 한눈에 보인다 | 중복, 컨트롤러 비대 |
| `RepresentationModelAssembler` | 링크 규칙이 한곳에 모인다 (관심사 분리) | 클래스가 하나 늘어난다 |

### 8. Swagger(springdoc-openapi)로 API 문서 만들기

API를 만들어도 프론트, 기획, QA가 쓰는 법을 모르면 소용이 없다. Swagger는 코드에서 API 명세서를 만들고, 브라우저에서 직접 요청까지 보내 볼 수 있게 해 준다.

예전에 많이 쓰던 springfox는 **Spring Boot 3 이상에서 동작하지 않는다.** 지금은 springdoc-openapi를 쓰는데, Boot 버전에 맞는 버전을 골라야 한다.

| Spring Boot | springdoc-openapi |
|-------------|-------------------|
| 3.x | 2.x |
| 4.x | 3.x (이 프로젝트: 3.2.1) |

```groovy
implementation 'org.springdoc:springdoc-openapi-starter-webmvc-ui:3.2.1'
```

설정 방법은 두 가지다. `@OpenAPIDefinition` 어노테이션은 값을 고정으로만 적을 수 있고, `OpenAPI`를 `@Bean`으로 등록하면 코드로 값을 만들 수 있다. 프로젝트에서는 Bean 방식을 썼다.

```java
@Configuration
public class SwaggerConfig {
    @Bean
    public OpenAPI openAPI() {
        return new OpenAPI()
                .components(new Components())
                .info(new Info()
                        .title("예매 API 명세서")
                        .description("기획자, QA, 프론트, 백엔드 개발자들이 확인하는 명세서")
                        .version("v.1.0.0"));
    }
}
```

이 설정 클래스에 `@EnableWebMvc`를 붙이면 안 된다. Spring Boot의 MVC 자동 설정이 꺼지면서 Swagger UI도 같이 깨진다.

`application.yaml`에서는 `springdoc.api-docs.path`, `springdoc.swagger-ui.path`로 주소를 바꾸거나, `display-request-duration`(요청 소요 시간 표시), `operations-sorter`(API 정렬) 같은 옵션을 줄 수 있다.

컨트롤러에는 이렇게 설명을 붙였다.

```java
@Tag(name = "예매 도메인 API", description = "예매 관련 CRUD API 모음")
public class ResponseController {

    @Operation(summary = "예매하기", description = "좌석을 예매한다. no 와 reservedAt 은 서버가 정한다.")
    @ApiResponses(value = {
            @ApiResponse(responseCode = "201", description = "예매 성공 (바디 없음, Location 헤더 확인)",
                    content = @Content(schema = @Schema(hidden = true))),
            @ApiResponse(responseCode = "409", description = "이미 예매된 좌석",
                    content = @Content(schema = @Schema(implementation = ResponseMessage.class)))
    })
    @PostMapping("/reservations")
    public ResponseEntity<?> reserve(@RequestBody ReservationDTO newReservation) { ... }
}
```

- `responseCode`는 숫자가 아니라 **문자열**(`"201"`)이다.
- 바디가 없는 201, 204 응답은 `@Schema(hidden = true)`로 스키마를 숨겼다. 반환 타입이 `ResponseEntity<?>`라서 Swagger가 바디 모양을 추측하지 못하므로, 바디가 있는 응답은 `implementation = ResponseMessage.class`로 알려 줬다.
- 경로 변수에는 `@Parameter(description = "조회할 예매 번호", example = "1")`을 붙였다.

| 주소 | 대상 | 내용 |
|------|------|------|
| `/swagger-ui.html` (`/swagger-ui/index.html`) | 사람 | 화면에서 API를 보고 직접 호출 |
| `/v3/api-docs` | 기계 | OpenAPI 명세 JSON. 코드 생성기나 다른 도구가 읽는다 |

## 헷갈렸던 부분

### springfox와 springdoc 어노테이션 이름

인터넷 예제의 상당수가 springfox 기준이라 이름이 다르다.

| springfox | springdoc |
|-----------|-----------|
| `@Api` | `@Tag` |
| `@ApiOperation(value = "...")` | `@Operation(summary = "...")` |
| `@ApiResponse(code = 200, message = "...")` | `@ApiResponse(responseCode = "200", description = "...")` |

### Boot 4(Jackson 3)의 `int` 필드와 null

Spring Boot 4는 Jackson 3을 쓰는데, `FAIL_ON_NULL_FOR_PRIMITIVES`의 기본값이 `true`로 바뀌었다. 요청 JSON에 `no`가 없고 DTO 필드가 `int no`라면, 기본형에 `null`을 넣을 수 없어서 역직렬화 단계에서 400이 난다. `@Valid`가 실행되기도 전이다.

```text
JSON parse error: Cannot map `null` into type `int`
```

해결 방법은 세 가지가 있다.

| 방법 | 내용 | 생각 |
|------|------|------|
| 설정 변경 | `spring.jackson.deserialization.fail-on-null-for-primitives: false` | 예전처럼 `0`이 들어간다. 프로젝트 전체에 적용된다 |
| 래퍼 타입 | `int no` → `Integer no` | 값이 없으면 `null`이 된다 |
| DTO 분리 | 생성용 / 수정용 / 응답용 DTO를 따로 만든다 | 실무에서 흔한 방식. 요청에 `no`가 아예 없다 |

나는 설정을 넣어 봤다가 프로젝트 전체에 적용되는 게 마음에 걸려서 다시 뺐다. 근본적으로는 DTO 분리가 맞는 방향 같다.

### 삽질 기록 1: 목록은 되는데 상세 조회만 404

`GET /entity/reservations`는 잘 되는데 `GET /entity/reservations/1`만 404가 났다. 처음엔 1번 예매가 없나 싶었지만, 응답 바디를 보니 모양이 달랐다.

실제로 받은 응답(Spring 기본 에러 모양):

```json
{ "timestamp": "...", "status": 404, "error": "Not Found", "path": "/entity/reservations/1" }
```

내 코드가 보낸 404라면 이 모양이어야 한다:

```json
{ "httpStatusCode": 404, "message": "1번 예매 내역은 존재하지 않습니다.", "data": null }
```

Spring 기본 모양이 왔다는 것은 **그 URL을 처리할 메서드 자체를 못 찾았다**는 뜻이었다. 원인은 상세 조회 메서드를 추가하기 전에 띄워 둔 서버를 그대로 쓰고 있었던 것이다. 컴파일된 `.class`가 소스보다 오래된 상태였다. 서버를 재시작하니 정상 동작했다.

**응답 바디의 모양을 보면 내 코드가 실행됐는지 알 수 있다.** 공통 응답 템플릿을 정해 두면 이런 구분이 쉬워진다.

### 삽질 기록 2: 멀쩡해 보이는 JSON인데 400

POST로 예매를 보냈는데 400이 났다. 메서드 첫 줄에 넣어 둔 `System.out.println("동작함??")`도 찍히지 않았다. 메서드에 들어오기 전, 즉 역직렬화 단계에서 실패했다는 뜻이다. 서버 로그를 보니 위의 Jackson 3 에러(`Cannot map null into type int`)였다. 요청 JSON에서 `no`를 뺐기 때문이다. `"no": 0`을 넣어 보내니 201이 왔다.

### 삽질 기록 3: `no`를 읽기 전용으로 표시하면?

`no`와 `reservedAt`은 서버가 정하는 값이라 Swagger 문서에 `@Schema(accessMode = READ_ONLY)`로 표시하려 했다. 그런데 그렇게 하면 Swagger의 요청 예시 바디에서 `no`가 빠지고, 그 예시 그대로 보내면 다시 삽질 기록 2의 400이 난다. 그래서 일반 필드로 두고 설명만 달았다.

```java
@Schema(description = "예매 번호 (서버가 부여, 요청 시 값은 무시됨)", example = "1")
private int no;
```

결국 이 문제도 요청 DTO와 응답 DTO를 나누면 자연스럽게 풀린다.

## 핵심 정리

- `@RestController`의 반환값은 `HttpMessageConverter`가 바디로 바꾼다. 상태 코드와 헤더까지 정하려면 `ResponseEntity`를 쓰고, 빌더 방식(`ok()`, `created()`, `noContent()`, `status()`)이 읽기 쉽다.
- 상태 코드는 프론트가 **어떤 화면을 보여 줄지 결정하는 신호**다. 없는 예매는 404, 이미 팔린 좌석은 409, 생성은 201 + `Location`, 수정은 200, 삭제는 204.
- `@RequestBody`의 JSON key가 DTO 필드와 다르면 에러 없이 `null`이 된다.
- 검증은 `@Valid` + Bean Validation, 예외 응답은 `@ControllerAdvice`로 모은다. `getFieldError()`는 오류 하나만 준다.
- Boot 4에서는 springdoc 3.x를 쓰고, Jackson 3의 기본형 null 처리 변경에 주의한다.
- 응답 바디의 **모양**만 봐도 요청이 내 코드까지 왔는지 알 수 있다.

## 더 학습하면 좋은 개념

- **요청/응답 DTO 분리** — 오늘 겪은 400과 Swagger 예시 문제가 모두 "하나의 DTO를 요청과 응답에 같이 쓴 것"에서 나왔다.
- **ProblemDetail (RFC 9457)** — Spring이 지원하는 표준 에러 응답 형식이다. 직접 만든 `ResponseMessage`, `ErrorResponse`와 비교해 볼 만하다.
- **DB 잠금과 동시성 제어** — 20시 정각에 같은 좌석을 동시에 누를 때 한 명만 성공시키려면 필요하다. 오늘 코드의 `isSeatTaken`은 동시 요청을 막지 못한다.
- **PATCH와 부분 수정** — PUT은 전체 교체라서 일부 필드만 바꾸는 요청과 의미가 다르다.

## 참고 자료

- [Spring Framework 공식 문서 - ResponseEntity](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-methods/responseentity.html)
- [Spring Framework 공식 문서 - Controller Advice](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-advice.html)
- [Spring Boot 공식 문서 - Validation](https://docs.spring.io/spring-boot/reference/io/validation.html)
- [Spring HATEOAS 공식 문서](https://docs.spring.io/spring-hateoas/docs/current/reference/html/)
- [springdoc-openapi 공식 문서](https://springdoc.org/)
- [Spring Boot 4.0 Migration Guide](https://github.com/spring-projects/spring-boot/wiki/Spring-Boot-4.0-Migration-Guide)
- [MDN - HTTP 상태 코드](https://developer.mozilla.org/ko/docs/Web/HTTP/Reference/Status)
