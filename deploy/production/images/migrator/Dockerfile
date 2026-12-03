# SQL migration runner. Build context is the repository root: docker build -f deploy/production/images/migrator/Dockerfile .
# Contains only each service's db/ directory (Dockerfile.dockerignore) and the two scripts. No credentials are baked in.
FROM postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42
COPY deploy/production/images/migrator/provision.sh deploy/production/images/migrator/migrate.sh /opt/medicuria/
COPY services /opt/medicuria/services
USER 999:999
ENTRYPOINT ["sh"]
