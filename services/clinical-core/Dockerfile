# Built with the synthetic profile (PR #346). It starts the test mode, or the hospital mode (org.medicuria.hospital) when MEDICURIA_PROFILE=hospital; each refuses the settings of the other. Production runs org.medicuria.production.ProductionCompositionRoot, which this image does not start.
FROM maven:3.9.16-eclipse-temurin-25-noble@sha256:93b8a14ea2f412782e4e842651273b4d903e35cc496284f178fbbe2d67d00976 AS build
WORKDIR /src
COPY pom.xml ./
COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp -Psynthetic-test-deployment -DskipTests package dependency:copy-dependencies -DincludeScope=runtime -DoutputDirectory=target/lib && cp target/clinical-core-*.jar /app.jar && cp -r target/lib /lib-out

FROM eclipse-temurin:25.0.5_8-jre-noble@sha256:a98128a57de944a72bd31fbc79b898edd5a5864d3652071d5bbd2160ab7d7dce
RUN groupadd --gid 10001 medicuria && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin medicuria
COPY --from=build --chown=10001:10001 /app.jar /app/app.jar
COPY --from=build --chown=10001:10001 /lib-out /app/lib
USER 10001:10001
EXPOSE 8480
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 CMD ["bash","-c","if [ \"$MEDICURIA_PROFILE\" = hospital ]; then h=$MEDICURIA_HOSPITAL_BIND p=deployment-mode; else h=$MEDICURIA_TEST_BIND p=synthetic/mode; fi; exec 3<>/dev/tcp/$h/8480 && printf 'GET /api/v1/clinical/%s HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' $p >&3 && head -n1 <&3 | grep -q ' 200'"]
ENTRYPOINT ["sh","-c",". /run/medicuria/service.env || exit 78; if [ \"$MEDICURIA_PROFILE\" = hospital ]; then exec java $JAVA_OPTS -cp '/app/app.jar:/app/lib/*' org.medicuria.hospital.HospitalClinicalCoreApplication; fi; exec java $JAVA_OPTS -cp '/app/app.jar:/app/lib/*' org.medicuria.testdeployment.SyntheticTestCompositionRoot"]
# The commit this image was built from (docker build --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD)); "unknown" is refused for acceptance.
ARG MEDICURIA_REVISION=unknown
LABEL org.opencontainers.image.revision=$MEDICURIA_REVISION org.opencontainers.image.source=https://github.com/opeshealth/medicuria
