# nutrition-core: Spring Boot service image. Build context is services/, because the pom compiles the shared ../privacy-client source. Tests run in the module CI lanes, not here.
FROM maven:3.9.16-eclipse-temurin-25-noble@sha256:93b8a14ea2f412782e4e842651273b4d903e35cc496284f178fbbe2d67d00976 AS build
WORKDIR /src/nutrition-core
COPY privacy-client/src/main/java /src/privacy-client/src/main/java
COPY nutrition-core/pom.xml ./
COPY nutrition-core/src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp -DskipTests package && cp target/*.jar /app.jar && rm -f target/*.original

FROM eclipse-temurin:25.0.5_8-jre-noble@sha256:a98128a57de944a72bd31fbc79b898edd5a5864d3652071d5bbd2160ab7d7dce
RUN groupadd --gid 10001 medicuria && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin medicuria
COPY --from=build --chown=10001:10001 /app.jar /app/app.jar
USER 10001:10001
ENV PROBE_PORT=8095
EXPOSE 8095
# Every route needs a verified JWT, so an anonymous 401 proves the context started and the security chain is live. No service ships actuator.
HEALTHCHECK --interval=10s --timeout=5s --start-period=180s --retries=6 CMD ["bash","-c","exec 3<>/dev/tcp/127.0.0.1/$PROBE_PORT && printf 'GET /synthetic-liveness-probe HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && head -n1 <&3 | grep -q ' 401'"]
# Optional: deploy/synthetic mounts a generated service.env. Production mounts no file and passes every setting in the pod environment; a missing required setting refuses Spring start-up.
ENTRYPOINT ["sh","-c","if [ -f /run/medicuria/service.env ]; then . /run/medicuria/service.env; fi; exec java $JAVA_OPTS -jar /app/app.jar"]
# The commit this image was built from (docker build --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD)); "unknown" is refused for acceptance.
ARG MEDICURIA_REVISION=unknown
LABEL org.opencontainers.image.revision=$MEDICURIA_REVISION org.opencontainers.image.source=https://github.com/opeshealth/medicuria
