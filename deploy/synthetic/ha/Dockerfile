# SYNTHETIC-DATA TEST STACK ONLY. One image for the three roles of the database failover set (compose.ha.yaml):
# a PostgreSQL node run by Patroni, the witness (etcd) that decides which node leads, and the router (HAProxy) the services connect to.
FROM postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42
RUN apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends patroni python3-etcd etcd-server haproxy \
 && rm -rf /var/lib/apt/lists/* \
 && install -d -o postgres -g postgres -m 0700 /var/lib/witness
COPY node.sh haproxy.cfg /ha/
USER postgres
# The commit this image was built from (docker build --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD)); "unknown" is refused for acceptance.
ARG MEDICURIA_REVISION=unknown
LABEL org.opencontainers.image.revision=$MEDICURIA_REVISION org.opencontainers.image.source=https://github.com/opeshealth/medicuria
