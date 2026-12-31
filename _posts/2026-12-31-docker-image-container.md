---
title: "[Docker] 이미지와 컨테이너"
date: 2026-12-31
category: Study
subcategory: "Tools & Environment"
tags:
  - Docker
  - Spring
---

## 학습 배경

내 프로젝트를 다른 사람 컴퓨터에서 보여 주려면 무엇을 해야 할까? 지금까지 쓴 도구를 적어 보니 JDK, Node.js, MySQL, Loki, Grafana, Prometheus까지 열 단계였다. 컴퓨터가 바뀔 때마다 이 과정을 반복해야 한다.

![판서: 프로젝트 하나를 실행하기 위한 열 단계. JDK, Node.js, 인텔리제이, VSCode, Spring Boot 앱, MySQL, Next.js/React 앱, Loki, Grafana, Prometheus. 다른 사람 컴퓨터에서 보여 주려면 이 과정을 반복해야 한다]({{ site.baseurl }}/assets/img/docker-setup-ten-steps.png)

수업에서는 Spring 게시판을 Docker 이미지로 만들어 이 반복을 줄였다. 이 글은 이미지를 만들고 컨테이너로 켜는 과정을 정리한 것이다.

> **TL;DR**
> - 이미지는 앱과 실행 환경을 묶은 파일 묶음이고, 컨테이너는 그 이미지를 실행한 것이다.
> - `Dockerfile`로 이미지를 만들고, `docker run`으로 컨테이너를 켠다.
> - 컨테이너는 가상머신이 아니다. 호스트의 커널을 함께 쓴다.

환경: Windows 11, PowerShell, Docker 29.9.3, Spring Boot 4.2.1, Java 21, Next.js 16, MySQL 8.4.

## 개념 이해

### 1. 어디서나 같은 결과를 내는 상자

![판서: Docker Container 안의 앱을 Mac과 Windows에서 똑같이 실행한다. Docker는 운영체제나 하드웨어 설정에 구애받지 않고 같은 실행 결과를 낼 수 있게 하는 격리 기술이다]({{ site.baseurl }}/assets/img/docker-same-result-anywhere.png)

앱만 옮기면 상대 컴퓨터에 맞는 버전의 Java가 있는지부터 확인해야 한다. Docker는 앱에 필요한 실행 환경까지 함께 옮긴다. 받는 쪽에는 Docker만 있으면 된다.

다만 하드웨어와 완전히 무관하지는 않다. 이미지는 CPU 종류에 맞춰 만들어진다. 예를 들어 Intel/AMD용(`linux/amd64`) 이미지를 ARM 컴퓨터에서 켜려면 에뮬레이션이 필요하다.

### 2. 핵심 키워드 6개

![판서: Docker의 핵심 키워드 6개. Dockerfile, image, container, volume, network, compose]({{ site.baseurl }}/assets/img/docker-six-keywords.png)

판서의 정의에 내가 이해한 내용을 더해 다시 적었다.

| 키워드 | 하는 일 | 이 프로젝트의 예 |
|--------|---------|------------------|
| Dockerfile | 이미지를 만드는 명령을 순서대로 적은 파일 | `backend/Dockerfile` |
| 이미지(image) | 앱과 실행 환경을 묶은 것. 만든 뒤에는 바뀌지 않는다 | `board-backend`, `mysql:8.4` |
| 컨테이너(container) | 이미지를 격리된 공간에서 실행한 것 | `backend`, `mysql`, `web` |
| 볼륨(volume) | 컨테이너를 지워도 남는 저장 공간 | `mysql-data`, `uploads` |
| 네트워크(network) | 컨테이너끼리 통신하는 길 | `board-net` |
| Compose | 여러 컨테이너를 파일 하나로 정의하고 함께 실행하는 도구 | `compose.yaml` |

이미지와 컨테이너의 관계는 Java의 클래스와 객체에 가깝다. 이미지 하나로 컨테이너를 여러 개 만들 수 있다.

### 3. Docker Hub에서 이미지 받기

MySQL이나 nginx는 이미지를 직접 만들 필요가 없다. **Docker Hub**에 올라온 이미지를 받으면 된다. 이미지 이름은 다음 구조로 되어 있다.

```text
[registry]/[namespace]/[image]:[tag]
docker.io/library/nginx:alpine
```

`docker pull nginx`처럼 짧게 쓰면 나머지는 기본값으로 채워진다. 레지스트리는 `docker.io`, 네임스페이스는 공식 이미지를 뜻하는 `library`, 태그는 `latest`다. `latest`는 이름일 뿐 최신 버전을 보장하지 않는다. 그래서 수업에서도 `mysql:8.4`처럼 버전을 적었다.

## 동작 원리

### 이미지가 컨테이너가 되기까지

```mermaid
flowchart LR
    D[Dockerfile과 소스 코드] -->|docker build| I[이미지]
    H[(Docker Hub)] -->|docker pull| I
    I -->|docker run| C1[컨테이너 1]
    I -->|docker run| C2[컨테이너 2]
```

### 컨테이너가 가벼운 이유

![컨테이너 3개가 각각 애플리케이션, bin/lib, Linux를 갖고 Docker 위에서 실행된다. 그 아래에 운영체제와 하드웨어가 있다]({{ site.baseurl }}/assets/img/docker-container-layers.png)

그림만 보면 컨테이너마다 Linux가 하나씩 설치된 것 같다. 여기서 Linux는 **커널을 뺀 나머지 파일**, 즉 셸과 라이브러리 같은 배포판 구성 요소다. 커널은 호스트의 것을 함께 쓴다.

| 구분 | 가상머신 | 컨테이너 |
|------|----------|----------|
| 커널 | 가상머신마다 따로 | 호스트와 공유 |
| 켤 때 하는 일 | 운영체제 부팅 | 프로세스 시작 |
| 크기 | 운영체제 전체 포함 | 앱과 필요한 파일만 포함 |

Windows에는 Linux 커널이 없다. 그래서 Docker Desktop은 WSL 2의 Linux 커널 위에서 컨테이너를 실행한다. 강의 자료의 `docker info` 출력에서도 확인할 수 있다.

```text
Kernel Version: 6.6.87.2-microsoft-standard-WSL2
Operating System: Docker Desktop
OSType: linux
```

## 코드로 이해하기

### 1. 만들어진 이미지로 nginx 켜기

먼저 이미 있는 이미지로 웹 서버를 켰다.

```powershell
docker run -d --name web -p 8000:80 nginx:alpine
docker ps
```

![docker ps 결과. CONTAINER ID와 NAMES는 식별자이고, PORTS의 8000->80은 내 컴퓨터의 8000번 포트를 컨테이너의 80번 포트로 연결한다는 뜻이다]({{ site.baseurl }}/assets/img/docker-ps-port-mapping.png)

`-p 8000:80`은 **내 컴퓨터:컨테이너** 순서다. 브라우저에서 `http://localhost:8000`에 접속하면 요청이 컨테이너의 80번으로 전달된다. `CONTAINER ID`와 `NAMES`는 컨테이너를 가리키는 식별자다. `docker stop web`처럼 둘 중 하나를 쓰면 된다.

### 2. Spring 앱을 이미지로 만들기

![backend 폴더 전체가 앱이고, 이 앱을 이미지로 만들어 docker run으로 실행한다]({{ site.baseurl }}/assets/img/docker-app-to-image.png)

이번에는 내가 만든 앱 차례다. `backend` 폴더에 `Dockerfile`을 만들었다. 확장자가 없는 파일이다.

![backend 폴더의 Dockerfile. Spring 앱 이미지를 만들 때 필요한 설정을 작성하는 파일]({{ site.baseurl }}/assets/img/docker-dockerfile-location.png)

주석을 줄인 내용은 다음과 같다.

```dockerfile
# 빌드용: 소스 코드 → jar
FROM eclipse-temurin:21-jdk AS build
WORKDIR /app
COPY gradlew build.gradle settings.gradle ./
COPY gradle ./gradle
RUN sed -i 's/\r$//' gradlew && chmod +x gradlew
RUN ./gradlew dependencies --no-daemon
COPY src ./src
RUN ./gradlew bootJar --no-daemon

# 실행용: 이 부분만 최종 이미지가 됨
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/build/libs/*.jar app.jar
RUN mkdir uploads && chown 1000 uploads
USER 1000
EXPOSE 8080
CMD ["java", "-jar", "app.jar"]
```

`bootJar`의 결과물은 `build/libs`에 생긴다. `.jar`는 앱을 실행하는 데 필요한 클래스와 라이브러리를 하나로 압축한 파일이다.

![build/libs 폴더에 생긴 board-0.0.1-SNAPSHOT.jar. jar는 앱을 실행할 수 있도록 하나의 압축 파일로 만든 것]({{ site.baseurl }}/assets/img/docker-spring-jar.png)

이 파일에서 눈여겨볼 점은 세 가지다.

- **`FROM`이 두 번 나온다.** 빌드에는 JDK가 필요하지만 실행에는 JRE면 된다. 빌드용에서 만든 jar만 가져오므로 소스 코드와 JDK는 최종 이미지에 남지 않는다.
- **`src`를 나중에 복사한다.** Docker는 명령의 결과를 층(레이어)으로 저장해 두고 다시 쓴다. 앞의 층이 바뀌면 그 뒤는 모두 다시 만든다. 자주 바뀌는 소스를 뒤에 두면, 소스만 고쳤을 때 라이브러리 확인 단계를 건너뛸 수 있다.
- **`sed`로 줄바꿈을 바꾼다.** Windows의 줄바꿈(CRLF)이 `gradlew`에 남아 있으면 Linux에서 실행되지 않는다.

이제 이미지를 만든다. 마지막의 `.`은 현재 폴더의 파일을 빌드에 쓴다는 뜻이다.

```powershell
docker build -t board-backend .
```

### 3. 이미지에 넣지 않을 파일 정하기

![frontend 폴더의 .dockerignore. 이미지를 빌드할 때 제외할 파일을 적으며 빌드 최적화에 도움이 된다]({{ site.baseurl }}/assets/img/docker-dockerignore.png)

`.dockerignore`에 적은 파일은 빌드에 전달되지 않는다. 다음은 프론트엔드의 설정 일부다.

```text
.git
.next
node_modules
.env*
```

`node_modules`를 빼면 전달할 파일이 줄어든다. 내 PC에 설치된 것은 Windows용이라 Linux 컨테이너에서 오류가 날 수도 있다. `.env`를 빼는 이유는 비밀번호가 이미지에 들어가지 않게 하려는 것이다. `.gitignore`와 문법은 비슷하지만, 하나는 Git에, 다른 하나는 빌드에 적용된다.

### 4. Spring과 MySQL 연결하기

![판서: Docker Engine 안의 mysql 컨테이너(3306)와 board-backend 컨테이너(8080)가 통신한다. board-backend에서 localhost로는 mysql에 접속할 수 없다]({{ site.baseurl }}/assets/img/docker-container-localhost.png)

두 컨테이너는 같은 Docker 위에 있지만 서로 격리되어 있다. 백엔드 컨테이너에서 `localhost`는 백엔드 자신이므로 MySQL이 없다. 같은 네트워크에 넣고 컨테이너 이름인 `mysql:3306`으로 불러야 한다. 오류 메시지와 해결 과정은 [컨테이너 네트워크와 볼륨]({{ site.baseurl }}/docker-network-volume-compose.html)에 따로 적었다.

### 5. 데이터가 남는지 확인하기

MySQL 컨테이너를 처음 켜면 `data.sql`이 실행된다. 샘플 글이 3개라서 개수도 3이 나온다.

![data.sql의 INSERT 문에 행이 3개 있고, SELECT COUNT(*) FROM posts의 결과도 3이다]({{ site.baseurl }}/assets/img/docker-sample-data-count.png)

글 하나를 지우니 2가 됐다.

![DELETE FROM posts WHERE id = 1을 실행하기 전에는 3, 실행한 뒤에는 2가 나온다]({{ site.baseurl }}/assets/img/docker-delete-post-count.png)

이 상태에서 컨테이너를 지우고 다시 만들면 글은 3개로 돌아온다. 새 컨테이너가 빈 저장 공간에서 초기화를 다시 하기 때문이다. 2개를 유지하려면 볼륨에 이름을 붙여 새 컨테이너에도 연결해야 한다.

![docker run에 -v mysql-data:/var/lib/mysql을 추가해 볼륨 이름을 지정했다]({{ site.baseurl }}/assets/img/docker-named-volume-run.png)

### 6. 정리하기

실습이 끝나면 컨테이너, 볼륨, 네트워크를 각각 지운다. 컨테이너가 쓰고 있는 볼륨과 네트워크는 지울 수 없으므로 컨테이너부터 지운다.

![docker rm -f로 backend, mysql, web 컨테이너를 지우고, docker volume rm과 docker network rm으로 볼륨과 네트워크를 지웠다]({{ site.baseurl }}/assets/img/docker-remove-container-volume-network.png)

Compose로 켰다면 한 줄이면 된다.

![docker compose down으로 컨테이너 4개와 네트워크 1개를 지웠다. 볼륨은 docker compose down -v를 입력해야 지워진다]({{ site.baseurl }}/assets/img/docker-compose-down.png)

`docker compose down`은 볼륨을 남긴다. `-v`를 붙이면 DB 데이터까지 사라진다.

## 헷갈렸던 부분

### `-rm`이 오류가 난 이유

컨테이너가 끝나면 자동으로 지우려고 `-rm`을 붙였더니 오류가 났다.

![docker run -rm board-backend를 실행하자 unknown shorthand flag: 'r' in -rm 오류가 나왔다]({{ site.baseurl }}/assets/img/docker-run-rm-error.png)

하이픈이 하나 모자랐다. 하이픈 하나는 한 글자 옵션을 뜻한다. 그래서 Docker는 `-rm`을 `-r`과 `-m`을 붙여 쓴 것으로 읽었고, `-r`이라는 옵션이 없어서 멈췄다. 이름이 두 글자 이상인 옵션에는 하이픈 두 개를 쓴다.

```powershell
docker run --rm board-backend
```

### 이미지를 받다가 `EOF`로 끊긴 경우

`docker pull nginx`를 실행했을 때 이런 오류가 나왔다. 주소는 줄였다.

```text
Using default tag: latest
latest: Pulling from library/nginx
failed to copy: httpReadSeeker: failed open: failed to do request: Get "https://production.cloudfront.docker.com/...": EOF
```

`Pulling from library/nginx`까지 나왔으니 이미지 이름은 맞다. 실제 파일을 내려받는 단계에서 연결이 끊긴 것이다. 정확한 원인은 확인하지 못했다. 이런 오류를 만나면 명령을 고치기보다 다시 시도해 보고, 반복되면 VPN, 프록시, 방화벽 같은 네트워크 환경을 확인하는 편이 맞다.

### `EXPOSE`를 적어도 포트는 열리지 않는다

`EXPOSE 8080`은 이 앱이 8080번을 쓴다고 알려 주는 메모다. 내 컴퓨터에서 접속하려면 `docker run`에 `-p`를 붙여야 한다.

### 3000번 포트가 겹칠 때

![프로젝트 구조: 프론트 서버 Next 3000과 React 5173, 백엔드 Spring 8080, MySQL 3306, Prometheus 9090, Grafana 3000. Next와 Grafana의 포트가 겹쳐 Next의 포트를 바꿔야 한다]({{ site.baseurl }}/assets/img/docker-project-structure-ports.png)

Next.js와 Grafana는 둘 다 기본 포트가 3000이다. 한 컴퓨터에서 직접 실행하면 하나를 바꿔야 한다. 컨테이너 안에서는 각자 3000번을 써도 부딪히지 않는다. 겹치면 안 되는 것은 `-p`의 왼쪽, 내 컴퓨터의 포트다.

```powershell
# 예시: 컨테이너 포트는 둘 다 3000, 내 컴퓨터 포트만 다르게
docker run -d -p 3000:3000 board-frontend
docker run -d -p 3001:3000 grafana/grafana
```

### DB 컨테이너만 바꾸면 Oracle로 옮길 수 있을까

![판서: Service는 DB 인터페이스에 의존하고 MySQL이나 Oracle이 그 뒤에 연결된다. 인터페이스에 의존하면 구현체 은닉을 활용할 수 있다]({{ site.baseurl }}/assets/img/docker-interface-hiding.png)

컨테이너를 바꾸기는 쉽다. 코드도 따라 바뀌지 않으려면 서비스가 MySQL이 아니라 인터페이스에 의존해야 한다. 그러면 뒤에 있는 구현체를 바꿔도 서비스 코드는 그대로 둘 수 있다. 물론 JDBC 드라이버와 접속 주소, MySQL 문법으로 쓴 SQL은 따로 고쳐야 한다. 같은 원리를 코드로 다룬 글은 [포트와 어댑터로 컨텍스트 분리]({{ site.baseurl }}/spring-port-adapter-context.html)다.

## 핵심 정리

- 이미지는 바뀌지 않는 묶음이고, 컨테이너는 언제든 지우고 다시 만드는 실행 단위다.
- Dockerfile에서는 자주 바뀌는 것을 뒤에 두고, 실행에 필요한 것만 최종 이미지에 남긴다.
- 컨테이너는 커널을 공유하는 격리된 프로세스다. `localhost`도 컨테이너마다 다르다.

### 다음 단계: AWS

![판서: 오늘 전에는 개발 환경을 수동으로 설정했고, Docker 도입 후에는 이미지를 받아 docker run만 하면 된다. 내일은 AWS 컴퓨터를 빌려 Docker Engine을 설치하고 이미지를 실행한다]({{ site.baseurl }}/assets/img/docker-before-after-aws.png)

설치 문제는 줄었지만 질문이 하나 남는다. 각자 자기 컴퓨터에서 컨테이너를 켜면 DB도 따로 생긴다. 여러 사람이 같은 데이터를 보려면 모두가 접속하는 서버가 있어야 한다. 다음에는 AWS에서 컴퓨터를 빌려 이 이미지를 실행한다. 보통은 이미지를 Docker Hub 같은 레지스트리에 `push`하고, 서버에서 `pull`해서 켠다.

![서비스 제공 형태별 책임 범위. On-Premises는 전부 사용자, IaaS는 운영체제부터 사용자, PaaS는 데이터와 애플리케이션만 사용자, 맨 오른쪽 SaaS는 전부 업체가 관리한다]({{ site.baseurl }}/assets/img/docker-service-responsibility.png)

AWS의 가상 서버인 EC2는 그림의 IaaS에 해당한다. 하드웨어와 가상화는 AWS가 맡고, 운영체제부터 그 위는 내가 관리한다. Docker Engine을 직접 설치해야 하는 이유다.

**더 학습하면 좋은 개념**

- **빌드 캐시**: 어떤 변경이 캐시를 무효로 만드는지 알면 Dockerfile의 순서를 스스로 정할 수 있다.
- **멀티 플랫폼 빌드**: Mac에서 만든 이미지를 AWS 서버에서 켤 때 CPU 종류가 다르면 필요하다.
- **네임스페이스와 cgroup**: 컨테이너의 격리와 자원 제한을 실제로 담당하는 Linux 커널 기능이다.

## 참고 자료

- [Docker Docs - What is a container?](https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/)
- [Docker Docs - Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
- [Docker Docs - Build context와 .dockerignore](https://docs.docker.com/build/concepts/context/)
- [Docker Docs - Multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [Docker Docs - Multi-platform builds](https://docs.docker.com/build/building/multi-platform/)
- [Docker Docs - docker container run](https://docs.docker.com/reference/cli/docker/container/run/)
- [Docker Docs - Port publishing](https://docs.docker.com/engine/network/port-publishing/)
- [Docker Docs - Volumes](https://docs.docker.com/engine/storage/volumes/)
