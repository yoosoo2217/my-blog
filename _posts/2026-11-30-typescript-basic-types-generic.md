---
title: "TypeScript 기본 타입과 제네릭"
date: 2026-11-30
category: Study
subcategory: "Frontend"
tags:
  - TypeScript
  - JavaScript
---

`js(10, '20')`의 결과는 `30`이 아니라 `'1020'`이다. JavaScript는 숫자와 문자열을 더해도 아무 말 없이 문자열을 이어 붙인다. 실행해 보기 전까지는 이 실수를 알 수 없다. TypeScript는 이런 실수를 **실행 전에** 잡으려고 만든 언어다.

> **TL;DR**
> - TypeScript는 JavaScript에 타입 문법을 더한 언어다. `tsc`(TypeScript 컴파일러)가 타입을 검사한 뒤 JS로 바꿔 준다.
> - `변수: 타입`으로 타입을 정하고, `type`으로 자주 쓰는 객체 구조에 이름을 붙인다. Java의 DTO와 비슷한 역할이다.
> - `|`(유니온)는 "A 또는 B", `&`(인터섹션)는 "A이면서 B", `<T>`(제네릭)는 "호출할 때 정해지는 타입"이다.

환경: TypeScript 7.0.2, Node.js, `tsconfig.json`의 `strict: true`

## JS의 "동적 타입"이 만드는 문제

```ts
function js(a: any, b: any) {
    return a + b;
}
console.log(js(10, '20'));   // '1020'
```

JavaScript는 **동적 타입** 언어다. 변수에 어떤 값이든 들어갈 수 있고, 타입은 실행 중에 정해진다. TypeScript는 **정적 타입** 언어다. Java처럼 변수, 매개변수, 반환값의 타입을 미리 정한다.

```ts
function ts(a: number, b: number): number {
    return a + b;
}
ts(10, 20);     // 30
ts(10, '20');   // 컴파일 에러: '20'은 number가 아니다
```

브라우저와 Node.js는 TS를 직접 읽지 못한다. 그래서 `tsc`가 타입을 검사하고 `.ts`를 `.js`로 바꾼다. 타입 정보는 이때 모두 지워진다. **타입 검사는 실행 전에만 일어난다**는 점이 뒤에서 나오는 `any`와 `unknown`의 차이를 이해하는 열쇠다.

## tsconfig.json: 수업에서 남긴 옵션

`npx tsc --init`으로 만들면 옵션이 아주 많이 생긴다. 수업에서는 꼭 필요한 것만 남겼다.

| 옵션 | 값 | 의미 |
|------|----|------|
| `target` | `es2022` | 변환 결과 JS의 문법 버전 |
| `module` | `nodenext` | import/export 방식을 Node.js 기준으로 처리 |
| `moduleDetection` | `force` | 모든 파일을 독립 모듈로 본다. 파일끼리 변수 이름이 겹쳐도 에러가 나지 않는다 |
| `outDir` | `./dist` | 변환된 `.js` 파일이 생기는 폴더 |
| `strict` | `true` | null 검사, 암묵적 `any` 금지 등 엄격한 검사를 켠다 |
| `types` | `["node"]` | `@types/node`의 타입(`console`, `process` 등)을 쓴다 |

`moduleDetection: "force"`가 없으면 여러 파일에서 `type User`를 각각 선언했을 때 "중복 선언" 에러가 난다. 연습 파일을 챕터별로 여러 개 만드는 수업 구조에서 필요한 옵션이었다.

## 기본 타입: 타입 주석과 타입 추론

```ts
let name: string = 'raccoon';   // 타입 주석: 직접 적는다
let age = 20;                   // 타입 추론: 20을 보고 number로 정한다

let scores: number[] = [10, 20, 30];        // 가장 많이 쓰는 배열 표기
let scores2: Array<number> = [10, 20, 30];  // 제네릭 표기, 의미는 같다

let person: [string, number] = ['raccoon', 20];   // 튜플: 길이와 위치별 타입이 고정
```

초기값이 있으면 타입을 적지 않아도 TS가 알아서 정한다. 그래서 실제로는 함수 매개변수처럼 **추론할 근거가 없는 곳**에 주로 타입을 적는다.

### 객체 타입: `?`와 `readonly`

```ts
let menu: {
    readonly id: number;   // 읽기 전용
    name: string;
    email?: string;        // 선택 속성: 없어도 된다
} = { id: 1, name: 'raccoon' };

// menu.id = 2;          // 에러: readonly
// menu.price = 2000;    // 에러: 정의하지 않은 속성은 추가할 수 없다
```

### `any`와 `unknown`은 무엇이 다를까?

둘 다 "어떤 값이든 들어갈 수 있다"는 점은 같다. 차이는 **꺼내 쓸 때** 생긴다.

```ts
let test: any = 'hi';
test = 20;
console.log(test.toUpperCase());   // 컴파일은 통과, 실행하면 TypeError

let test2: unknown = 'hi';
// test2.toUpperCase();            // 컴파일 에러: 타입을 확인하기 전에는 못 쓴다
if (typeof test2 === 'string') {
    console.log(test2.toUpperCase());   // 이 블록 안에서는 string으로 좁혀진다
}
```

| 구분 | `any` | `unknown` |
|------|-------|-----------|
| 대입 | 무엇이든 가능 | 무엇이든 가능 |
| 사용 | 검사 없이 바로 사용 | `typeof` 등으로 타입을 확인한 뒤에만 사용 |
| 에러 발견 시점 | 실행 중(런타임) | 컴파일 시점 |
| 쓰는 곳 | 가능하면 쓰지 않는다 | 외부 API 응답, `JSON.parse()` 결과처럼 타입을 미리 알 수 없는 값 |

`any`는 그 변수의 타입 검사를 꺼 버린다. TS를 쓰는 이유를 스스로 포기하는 셈이다. 타입을 모를 때는 `unknown`을 쓰고, 쓰기 직전에 확인한다.

## 함수 타입

```ts
function add(a: number, b: number): string {
    return 'a + b 의 결과 : ' + a + b;
}
console.log(add(10, 20));   // 'a + b 의 결과 : 1020'

const multiply = (a: number, b: number): void => console.log(a * b);
```

`add`는 수업에서 실제로 쓴 코드인데, 결과가 `30`이 아니라 `1020`이다. 문자열 + `a`가 먼저 계산되어 문자열이 되고, 거기에 `b`가 이어 붙기 때문이다. 반환 타입을 `string`으로 정했으니 TS 입장에서는 문제가 없다. **타입이 맞다고 로직까지 맞는 것은 아니다.** `'결과 : ' + (a + b)`처럼 괄호로 묶어야 의도대로 나온다.

`void`는 "반환값이 없다"는 뜻이다. Java의 `void`와 같다.

## type 별칭: 같은 구조를 반복하지 않기

같은 객체 구조를 여러 변수에 매번 적으면, 구조가 바뀔 때 모든 곳을 찾아 고쳐야 한다. `type`으로 이름을 붙여 두면 한 곳만 고치면 된다.

```ts
type User = {
    id: number;
    name: string;
    age: number;
};

const user1: User = { id: 1, name: 'tiger', age: 40 };
const user2: User = { id: 2, name: 'lion', age: 40 };
```

Java에서 `UserDTO` 클래스를 만들어 두고 여러 곳에서 쓰는 것과 비슷하다. 다만 `type`은 **타입 검사용 이름**일 뿐이다. 컴파일 후 JS에는 남지 않으므로 `new User()`처럼 객체를 만들 수는 없다.

## 유니온(`|`)과 인터섹션(`&`)

### 유니온: "A 이거나 B"

```ts
let id: string | number | boolean;
id = 1;
id = 'user01';
id = true;
```

가장 자주 쓰는 형태는 **값이 없을 수도 있는 경우**다.

```ts
type User = { id: number; name: string };

function printUserName(user: User | null): void {
    if (user === null) {
        console.log('로그인이 필요합니다.');
        return;
    }
    console.log(`${user.name} 님 환영합니다.`);   // 여기서 user는 User로 좁혀진다
}

printUserName(null);
printUserName({ id: 1, name: 'tatt' });
```

`strict: true`에서는 `null` 검사 없이 `user.name`을 쓰면 컴파일 에러가 난다. Java에서 실행 중에 만나던 `NullPointerException`을 컴파일 시점에 막아 주는 셈이다.

### 인터섹션: "A 이면서 B"

```ts
type Person = { name: string; age: number };
type Student = { school: string; salary: number };

type StudentPerson = Person & Student;

const sp: StudentPerson = { name: 'kim', age: 20, school: 'A대', salary: 300000 };
```

`Person`과 `Student`의 **속성을 모두 가진** 새 타입이 된다. 하나라도 빠지면 에러다.

헷갈렸던 점: `|`는 "합치기"라고 배웠는데, 결과 타입에서 **쓸 수 있는 속성은 오히려 줄어든다.** `Person | Student`인 변수는 둘 중 어느 쪽인지 모르므로 두 타입에 공통으로 있는 속성만 바로 쓸 수 있다. 반대로 `&`는 값의 조건이 까다로워지는 대신 쓸 수 있는 속성이 늘어난다.

## 제네릭: 호출할 때 정해지는 타입

```ts
function test<T>(value: T): T {
    return value;
}

const num = test<number>(10);   // T = number
const str = test('hello');      // T를 생략하면 'hello'를 보고 추론한다
```

`T`는 "아직 정하지 않은 타입"을 담는 변수다. 함수를 호출할 때 넘긴 값에 따라 `T`가 정해진다. 매개변수 타입을 `any`로 두는 것과 다른 점은 **입력과 출력의 타입이 연결된다**는 것이다. `test(10)`의 결과는 `any`가 아니라 `number`다.

배열과 함께 쓰면 Java의 `List<MemberDTO>`와 거의 같다.

```ts
type Member = { id: number; name: string };

const memberList: Member[] = [
    { id: 1, name: 'ra' },
    { id: 2, name: 'raa' },
];

function getFirst<T>(list: T[]): T {
    return list[0];
}

console.log(getFirst<Member>(memberList));   // { id: 1, name: 'ra' }
```

`getFirst`는 `Member[]`를 받으면 `Member`를, `string[]`을 받으면 `string`을 돌려준다. 함수 하나로 모든 배열을 처리하면서도 타입 정보는 잃지 않는다.

한계: 빈 배열을 넘기면 `list[0]`은 `undefined`인데, 반환 타입은 여전히 `T`다. 기본 `strict` 설정은 배열 인덱스 접근을 검사하지 않기 때문이다. `noUncheckedIndexedAccess` 옵션을 켜면 반환 타입이 `T | undefined`로 바뀌어 이 경우도 잡을 수 있다.

## 정리

1. TS는 실행 전에 타입을 검사한다. 타입 정보는 JS로 변환할 때 사라진다.
2. 모르는 타입에는 `any` 대신 `unknown`을 쓰고, 사용 직전에 `typeof`로 좁힌다.
3. 반복되는 구조는 `type`으로 이름을 붙이고, 호출 시점에 정해지는 타입은 제네릭 `<T>`로 표현한다.

더 알아볼 것 : `type`과 `interface`의 차이, 제네릭 제약 조건(`<T extends ...>`)

## 참고 자료

* [TypeScript Handbook: Everyday Types](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html)
* [TypeScript Handbook: Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
* [TypeScript Handbook: Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
* [TSConfig Reference](https://www.typescriptlang.org/tsconfig/)
