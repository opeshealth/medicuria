# analytics-feed: long-running worker. It answers /health only when MEDICURIA_WORKER_HEALTH_PORT is set. Build context is this directory. Tests run in the module CI lanes, not here.
FROM maven:3.9.16-eclipse-temurin-25-noble@sha256:93b8a14ea2f412782e4e842651273b4d903e35cc496284f178fbbe2d67d00976 AS build
WORKDIR /src
COPY pom.xml ./
COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp -Dmaven.test.skip=true package && cp target/*.jar /app.jar && rm -f target/*.original

FROM eclipse-temurin:25.0.5_8-jre-noble@sha256:a98128a57de944a72bd31fbc79b898edd5a5864d3652071d5bbd2160ab7d7dce
RUN groupadd --gid 10001 medicuria && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin medicuria
COPY --from=build --chown=10001:10001 /app.jar /app/app.jar
COPY --chown=10001:10001 config /app/config
USER 10001:10001
ENV MEDICURIA_ANALYTICS_FEED_SOURCES=/app/config/feed-sources.json
# service.env is generated per service at stack start (throwaway secrets, never baked into the image).
ENTRYPOINT ["sh","-c",". /run/medicuria/service.env && exec java $JAVA_OPTS -jar /app/app.jar run"]
# The commit this image was built from (docker build --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD)); "unknown" is refused for acceptance.
ARG MEDICURIA_REVISION=unknown
LABEL org.opencontainers.image.revision=$MEDICURIA_REVISION org.opencontainers.image.source=https://github.com/opeshealth/medicuria
