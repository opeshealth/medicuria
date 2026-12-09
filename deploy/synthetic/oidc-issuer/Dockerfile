FROM eclipse-temurin:25-jdk-noble@sha256:95e350ad1eb738f943e141640f7e3d797e483359a3b33c3864255bfd1ad71f8a AS build
WORKDIR /src
COPY Issuer.java .
RUN javac -d /out Issuer.java

FROM eclipse-temurin:25.0.5_8-jre-noble@sha256:a98128a57de944a72bd31fbc79b898edd5a5864d3652071d5bbd2160ab7d7dce
RUN groupadd --gid 10001 medicuria && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin medicuria
COPY --from=build --chown=10001:10001 /out /app
USER 10001:10001
EXPOSE 443
# An open port is not a working issuer. This asks for discovery over verified TLS by the public name, the same path every service uses at start-up.
COPY --chown=10001:10001 healthcheck.sh /app/healthcheck.sh
HEALTHCHECK --interval=5s --timeout=5s --start-period=60s --retries=6 CMD ["bash","/app/healthcheck.sh"]
ENTRYPOINT ["java","-XX:+UseSerialGC","-Xmx32m","-XX:TieredStopAtLevel=1","-cp","/app","Issuer"]
# The commit this image was built from (docker build --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD)); "unknown" is refused for acceptance.
ARG MEDICURIA_REVISION=unknown
LABEL org.opencontainers.image.revision=$MEDICURIA_REVISION org.opencontainers.image.source=https://github.com/opeshealth/medicuria
