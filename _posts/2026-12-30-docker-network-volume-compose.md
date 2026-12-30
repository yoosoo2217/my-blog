---
title: "[Docker] 컨테이너 네트워크와 볼륨"
date: 2026-12-30
category: Study
subcategory: "Tools & Environment"
tags:
  - Docker
  - Spring
---

## 학습 배경

Spring 게시판과 MySQL을 각각 컨테이너로 띄웠는데 서로를 찾지 못했다. 연결하고 나니 테이블이 없었고, 테이블을 만들고 나니 이번에는 컨테이너를 지웠을 때 데이터가 어떻게 되는지 궁금해졌다.

수업에서는 이 문제를 `docker run`으로 하나씩 풀어 본 다음 Docker Compose로 옮겼다. 순서대로 겪고 나니 `compose.yaml`의 각 줄이 왜 있는지 보였다.

> **TL;DR**
> - 컨테이너 안의 `localhost`는 그 컨테이너 자신이다. 같은 네트워크에 넣고 컨테이너 이름으로 부른다.
> - DB 데이터를 다음 컨테이너로 이어 쓰려면 이름 있는 볼륨이 필요하다.
> - 컨테이너가 `Up`이어도 MySQL은 아직 준비 중일 수 있다. Compose에서는 `healthcheck`로 기다린다.

환경: Windows 11, PowerShell 5.1, Docker 29.9.3, Docker Compose 5.7.1, MySQL 8.4.13, Spring Boot 4.2.1, Java 21. 명령은 `backend` 폴더에서 실행했고, 비밀번호는 예시 값 `my-pw`로 바꿔 적었다.

## 개념 이해

| 문제 | `docker run`에서 쓴 것 | `compose.yaml`에서 쓴 것 |
|------|------------------------|--------------------------|
| 컨테이너끼리 찾기 | `--network board-net` | 서비스 이름 (네트워크는 자동 생성) |
| 테이블과 샘플 데이터 만들기 | `-v`로 SQL 파일 연결 | `volumes`의 `./db/schema.sql:...` |
| 데이터 남기기 | `-v mysql-data:/var/lib/mysql` | `volumes`의 `mysql-data:...` |
| DB가 준비될 때까지 기다리기 | 직접 기다림 | `healthcheck`와 `depends_on` |

## 동작 원리

```mermaid
flowchart LR
    B[브라우저] -->|80| N[nginx]
    subgraph net[Compose가 만든 네트워크]
        N -->|/api/| S[backend 8080]
        N -->|그 외| F[frontend 3000]
        S -->|mysql:3306| M[mysql]
    end
    M --> V[(mysql-data 볼륨)]
```

밖으로 열린 문은 nginx의 80번 포트 하나다. 나머지 컨테이너는 네트워크 안에서 이름으로 서로를 부른다. 볼륨은 컨테이너 밖에 있어서 컨테이너와 수명이 다르다.

## 코드로 이해하기

### 1. `localhost`로는 DB에 닿지 않는다

처음에는 DB 주소에 `localhost`를 적었다.

```powershell
docker run --rm `
  -e SPRING_DATASOURCE_URL=jdbc:mysql://localhost:3306/app `
  -e SPRING_DATASOURCE_USERNAME=app `
  -e SPRING_DATASOURCE_PASSWORD=my-pw `
  board-backend
```

긴 스택 트레이스에서 볼 곳은 `Caused by`의 맨 아래였다.

```text
Unable to determine Dialect without JDBC metadata (please set 'jakarta.persistence.jdbc.url' for common cases ...)
...
Caused by: com.mysql.cj.jdbc.exceptions.CommunicationsException: Communications link failure
...
Caused by: java.net.ConnectException: Connection refused (connect failed)
```

첫 줄만 보면 Hibernate의 Dialect 설정 문제 같다. 실제로는 DB에 접속하지 못해서 Dialect도 정하지 못한 것이다. 컨테이너는 저마다 네트워크 환경이 분리되어 있으므로, 백엔드 컨테이너의 `localhost:3306`에는 아무것도 없다.

네트워크를 만들어 두 컨테이너를 넣고, 주소를 컨테이너 이름 `mysql`로 바꿨다.

```powershell
docker network create board-net
docker network connect board-net mysql

docker run --rm --network board-net `
  -e SPRING_DATASOURCE_URL=jdbc:mysql://mysql:3306/app `
  -e SPRING_DATASOURCE_USERNAME=app `
  -e SPRING_DATASOURCE_PASSWORD=my-pw `
  board-backend
```

```text
HikariPool-1 - Start completed.
Database JDBC URL [jdbc:mysql://mysql:3306/app]
```

네트워크를 따로 만든 이유는 이름 때문이다. 직접 만든 브리지 네트워크는 컨테이너 이름을 주소로 바꿔 주지만, 기본 `bridge` 네트워크에서는 IP 주소로만 접근할 수 있다.

### 2. 연결됐는데 테이블이 없다

DB에 연결되자 다음 오류가 나왔다.

```text
Schema validation: missing table [posts]
```

이 프로젝트는 `ddl-auto: validate`를 쓴다. Hibernate가 테이블을 만들지 않고 엔티티와 맞는지 확인만 한다. 그래서 테이블은 SQL로 직접 만들어야 한다.

처음에는 파일을 컨테이너에 복사해서 실행했다.

```powershell
docker cp ./db/schema.sql mysql:/tmp/schema.sql
docker cp ./db/data.sql mysql:/tmp/data.sql
docker exec mysql mysql -uapp -pmy-pw app -e "source /tmp/schema.sql"
docker exec mysql mysql -uapp -pmy-pw app -e "source /tmp/data.sql"
```

다시 실행하니 앱이 3.99초 만에 켜졌다. 하지만 컨테이너를 새로 만들 때마다 네 줄을 반복해야 한다.

MySQL 이미지는 DB를 처음 만들 때 `/docker-entrypoint-initdb.d` 폴더의 파일을 **이름 순서대로** 실행한다. SQL 파일을 이 폴더에 연결하면 복사할 필요가 없다. 테이블이 먼저 생기도록 파일 이름 앞에 번호를 붙였다.

```powershell
docker run -d --name mysql --network board-net `
  -e MYSQL_DATABASE=app -e MYSQL_USER=app `
  -e MYSQL_PASSWORD=my-pw -e MYSQL_ROOT_PASSWORD=my-pw `
  -v "${PWD}/db/schema.sql:/docker-entrypoint-initdb.d/1-schema.sql:ro" `
  -v "${PWD}/db/data.sql:/docker-entrypoint-initdb.d/2-data.sql:ro" `
  mysql:8.4
```

`SELECT COUNT(*) FROM posts`의 결과는 샘플 데이터 수와 같은 3이었다.

### 3. 지운 글이 되살아난다

글 하나를 지우고 컨테이너를 새로 만들면 글은 몇 개일까? 볼륨 이름을 지정하지 않은 경우와 지정한 경우를 비교했다. 지정한 쪽에는 옵션 하나만 더했다.

```powershell
-v mysql-data:/var/lib/mysql
```

| 단계 | 이름 있는 볼륨 없음 | 이름 있는 볼륨 있음 |
|------|---------------------|---------------------|
| 처음 | 3개 | 3개 |
| 글 1개 삭제 | 2개 | 2개 |
| 컨테이너를 지우고 다시 만듦 | **3개** | **2개** |
| 다시 준비되기까지 | 7.6초 | 1.5초 |

볼륨 이름이 없으면 새 DB가 만들어지고 초기화 SQL이 다시 실행된다. 그래서 지운 글까지 돌아온다. 이름 있는 볼륨을 쓰면 기존 데이터를 그대로 이어받고 초기화도 건너뛰므로 더 빨리 준비된다. 시간은 내 PC에서 한 번 잰 값이다.

### 4. Compose로 옮기기

지금까지의 옵션을 파일 하나에 적은 것이 `compose.yaml`이다. 백엔드와 MySQL 부분만 줄여서 옮긴다.

```yaml
name: board

services:
  # nginx, frontend 생략
  backend:
    build: .
    environment:
      SPRING_DATASOURCE_URL: jdbc:mysql://mysql:3306/app
      SPRING_DATASOURCE_USERNAME: app
      SPRING_DATASOURCE_PASSWORD: "${DB_PASSWORD:?.env 파일에 DB_PASSWORD를 적어 주세요}"
    volumes: ["uploads:/app/uploads"]
    depends_on:
      mysql: { condition: service_healthy }

  mysql:
    image: mysql:8.4
    environment:
      MYSQL_DATABASE: app
      MYSQL_USER: app
      MYSQL_PASSWORD: "${DB_PASSWORD}"
      MYSQL_ROOT_PASSWORD: "${DB_PASSWORD}"
    volumes:
      - mysql-data:/var/lib/mysql
      - ./db/schema.sql:/docker-entrypoint-initdb.d/1-schema.sql:ro
      - ./db/data.sql:/docker-entrypoint-initdb.d/2-data.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "mysqladmin ping -h 127.0.0.1 -uapp -p$$MYSQL_PASSWORD"]
      interval: 5s
      retries: 20

volumes:
  mysql-data:
  uploads:
```

`docker network create`가 사라졌다. Compose가 프로젝트용 네트워크를 만들고, 서비스 이름을 주소로 쓸 수 있게 해 준다. 비밀번호도 명령 대신 `.env` 파일에서 읽는다.

```powershell
docker compose up -d
```

```text
 ✔ Container board-nginx-1    Started
 ✔ Container board-mysql-1    Healthy
 ✔ Container board-frontend-1 Started
 ✔ Container board-backend-1  Started
```

명령 한 줄로 컨테이너 네 개가 켜졌고, MySQL만 `Started`가 아니라 `Healthy`로 표시됐다.

## 헷갈렸던 부분

### `Up`인데 `Access denied`가 나온 이유

컨테이너를 새로 만들고 바로 조회했더니 이런 오류가 나왔다.

```text
ERROR 1045 (28000): Access denied for user 'app'@'localhost' (using password: YES)
```

비밀번호가 틀린 줄 알고 컨테이너를 지우고 다시 만들었다. 결과는 같았다. `docker ps`에는 `Up 2 seconds`라고 나와 있었다.

나중에 같은 설정으로 컨테이너를 다시 띄워 로그를 보니 이유가 보였다. 날짜와 앞부분은 줄였다.

```text
06:14:43 Temporary server started.
06:14:46 Creating database app
06:14:46 Creating user app
06:14:46 running /docker-entrypoint-initdb.d/1-schema.sql
06:14:46 running /docker-entrypoint-initdb.d/2-data.sql
06:14:48 MySQL init process done. Ready for start up.
06:14:49 ready for connections. ... port: 3306
```

MySQL 이미지는 임시 서버를 먼저 켜고 그 안에서 초기화를 진행한다. 임시 서버가 켜진 뒤 `app` 사용자가 생기기까지 약 3초가 비어 있다. **비밀번호가 틀린 것이 아니라 사용자가 아직 없었던 것으로 보인다.** 더 일찍 조회하면 서버 자체가 없어서 `ERROR 2002`(소켓 연결 실패)가 나온다.

`depends_on`만 적으면 Compose는 컨테이너가 켜지는 것까지만 기다린다. `condition: service_healthy`를 붙여야 `healthcheck`가 성공할 때까지 백엔드를 켜지 않는다.

검사 주소가 `127.0.0.1`인 것도 의미가 있다. 임시 서버는 네트워크 연결을 받지 않도록 켜지므로, TCP로 검사하면 초기화 중인 서버를 준비된 것으로 착각하지 않는다.

### 종류가 다르면 지우는 명령도 다르다

네트워크 `keepsy_default`를 `docker rm -f`로 지우려 했는데 목록에 그대로 남아 있었다. `docker rm`은 컨테이너를 지우는 명령이다. 이미지 이름인 `nginx:alpine`을 넣었을 때도 컨테이너는 지워지지 않았다.

| 지울 대상 | 명령 |
|-----------|------|
| 컨테이너 | `docker rm -f <컨테이너 이름>` |
| 네트워크 | `docker network rm <네트워크 이름>` |
| 볼륨 | `docker volume rm <볼륨 이름>` |
| Compose의 컨테이너와 네트워크 | `docker compose down` |
| 위의 것과 볼륨까지 | `docker compose down -v` |

`down -v`는 DB 데이터까지 지운다. 습관처럼 붙이면 안 되는 옵션이다.

### 이름을 안 붙여도 볼륨은 생긴다

`docker volume ls`에 `2a3b437d17e5...`처럼 긴 이름이 여러 개 있었다. MySQL 이미지는 볼륨 이름을 지정하지 않으면 이름 없는(익명) 볼륨을 만든다. `docker rm -f`로 컨테이너를 지워도 이 볼륨은 남는다.

그러니 3번 실험에서 데이터가 바로 사라진 것은 아니다. 새 컨테이너가 **새 익명 볼륨**을 받아서 이전 데이터와 연결이 끊긴 것이다. 익명 볼륨까지 함께 지우려면 `docker rm -f -v`를 쓴다.

## 핵심 정리

- 접속 오류가 나면 "이 `localhost`는 누구의 `localhost`인가"부터 확인한다.
- 컨테이너는 지우고 다시 만드는 것이고, 남길 데이터는 이름 있는 볼륨에 둔다.
- 컨테이너가 켜진 것과 안의 서비스가 준비된 것은 다르다.

**더 학습하면 좋은 개념**

- **멀티 스테이지 빌드**: 빌드용 JDK와 실행용 JRE를 나누면 최종 이미지가 작아진다. 이 프로젝트의 Dockerfile도 이 방식을 쓴다.
- **리버스 프록시**: nginx가 주소를 보고 요청을 나눠 준다. AWS의 ALB도 같은 역할을 하므로 배포 구조를 이해하는 데 도움이 된다.
- **DB 마이그레이션 도구(Flyway)**: 초기화 SQL은 DB를 처음 만들 때만 실행된다. 이미 데이터가 있는 DB의 구조를 바꾸려면 다른 방법이 필요하다.

## 참고 자료

- [Docker Docs - Bridge network driver](https://docs.docker.com/engine/network/drivers/bridge/)
- [Docker Docs - Volumes](https://docs.docker.com/engine/storage/volumes/)
- [Docker Docs - Networking in Compose](https://docs.docker.com/compose/how-tos/networking/)
- [Docker Docs - Control startup order](https://docs.docker.com/compose/how-tos/startup-order/)
- [Docker Docs - docker container rm](https://docs.docker.com/reference/cli/docker/container/rm/)
- [Docker Docs - docker compose down](https://docs.docker.com/reference/cli/docker/compose/down/)
- [Docker Hub - MySQL 공식 이미지](https://hub.docker.com/_/mysql)
- [Spring Boot - Database Initialization](https://docs.spring.io/spring-boot/how-to/data-initialization.html)
