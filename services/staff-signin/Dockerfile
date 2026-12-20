# staff-signin: staff ID with password or PIN (docs/specs/SPEC-staff-id-and-pin.md), on Spring Boot. Tests run in CI, not here.
FROM maven:3.9.16-eclipse-temurin-25-noble@sha256:93b8a14ea2f412782e4e842651273b4d903e35cc496284f178fbbe2d67d00976 AS build
WORKDIR /src
COPY pom.xml ./
COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp -DskipTests package dependency:copy-dependencies -DincludeScope=runtime -DoutputDirectory=/lib \
 && cp target/staff-signin-*.jar /app.jar

FROM eclipse-temurin:25.0.5_8-jre-noble@sha256:a98128a57de944a72bd31fbc79b898edd5a5864d3652071d5bbd2160ab7d7dce
RUN groupadd --gid 10001 medicuria && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin medicuria
COPY --from=build --chown=10001:10001 /app.jar /app/app.jar
COPY --from=build --chown=10001:10001 /lib /app/lib
COPY --chown=10001:10001 db/migration /app/db/migration
USER 10001:10001
EXPOSE 8095
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 CMD ["bash","-c","exec 3<>/dev/tcp/127.0.0.1/8095 && printf 'GET /healthz HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && head -n1 <&3 | grep -q ' 200'"]
# deploy/synthetic mounts a generated service.env. Production passes every setting in the environment.
ENTRYPOINT ["sh","-c","if [ -f /run/medicuria/service.env ]; then . /run/medicuria/service.env; fi; if [ -f /run/medicuria/identity.env ]; then . /run/medicuria/identity.env; fi; exec java -XX:+UseSerialGC -Xmx160m $JAVA_OPTS -cp '/app/app.jar:/app/lib/*' org.medicuria.signin.SignInMain \"$@\"","--"]
# The commit this image was built from (docker build --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD)); "unknown" is refused for acceptance.
ARG MEDICURIA_REVISION=unknown
LABEL org.opencontainers.image.revision=$MEDICURIA_REVISION org.opencontainers.image.source=https://github.com/opeshealth/medicuria
