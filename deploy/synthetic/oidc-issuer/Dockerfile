FROM eclipse-temurin:25-jdk-noble@sha256:95e350ad1eb738f943e141640f7e3d797e483359a3b33c3864255bfd1ad71f8a AS build
WORKDIR /src
COPY Issuer.java .
RUN javac -d /out Issuer.java

FROM eclipse-temurin:25.0.5_8-jre-noble@sha256:a98128a57de944a72bd31fbc79b898edd5a5864d3652071d5bbd2160ab7d7dce
RUN groupadd --gid 10001 medicuria && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin medicuria
COPY --from=build --chown=10001:10001 /out /app
USER 10001:10001
EXPOSE 443
HEALTHCHECK --interval=5s --timeout=3s --start-period=15s --retries=6 CMD ["bash","-c","exec 3<>/dev/tcp/127.0.0.1/443"]
ENTRYPOINT ["java","-XX:+UseSerialGC","-Xmx32m","-XX:TieredStopAtLevel=1","-cp","/app","Issuer"]
