# SQL migration runner. Build context is the repository root: docker build -f deploy/production/images/migrator/Dockerfile .
# Contains only each service's db/ directory (Dockerfile.dockerignore) and the two scripts. No credentials are baked in.
FROM postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42
COPY deploy/production/images/migrator/provision.sh deploy/production/images/migrator/migrate.sh /opt/medicuria/
COPY services /opt/medicuria/services
USER 999:999
ENTRYPOINT ["sh"]
# The commit this image was built from (docker build --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD)); "unknown" is refused for acceptance.
ARG MEDICURIA_REVISION=unknown
LABEL org.opencontainers.image.revision=$MEDICURIA_REVISION org.opencontainers.image.source=https://github.com/opeshealth/medicuria
