# Build context is the repository root (npm workspaces): docker build -f apps/web/Dockerfile .
FROM node:24-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9 AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/staff-mobile/package.json apps/staff-mobile/package.json
COPY apps/patient-mobile/package.json apps/patient-mobile/package.json
COPY packages/ux-core/package.json packages/ux-core/package.json
COPY packages/image-size-adapter/package.json packages/image-size-adapter/package.json
RUN npm ci --ignore-scripts --no-audit --no-fund --workspace apps/web --workspace packages/ux-core --include-workspace-root
COPY packages/ux-core packages/ux-core
COPY registers registers
COPY packages/offline-device-sdk packages/offline-device-sdk
COPY apps/web apps/web
# Memory of the build in MB. The type check needs a little over 2 GB; a small server skips it (below) and asks for less.
ARG MEDICURIA_BUILD_HEAP_MB=3584
ENV NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=$MEDICURIA_BUILD_HEAP_MB
# 1 only when this exact revision already passed the type check (GitHub or tsc): a small server then builds without the 2 GB it needs.
ARG MEDICURIA_TYPES_CHECKED=0
ENV MEDICURIA_TYPES_CHECKED=$MEDICURIA_TYPES_CHECKED
# The build cache (some 370 MB) is of no use to the running hospital and is left out of the image.
RUN npm run build --workspace packages/ux-core && npm run build --workspace apps/web && rm -rf apps/web/.next/cache && mkdir apps/web/.next/cache && npm prune --omit=dev --ignore-scripts --workspace apps/web --workspace packages/ux-core --include-workspace-root

FROM node:24-bookworm-slim@sha256:01d566e8d94d8c619591d78652babfccd3c6992a3dffa9ed5ab39e11cf6c70e9
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /src/node_modules node_modules
COPY --from=build --chown=node:node /src/package.json package.json
COPY --from=build --chown=node:node /src/packages/ux-core packages/ux-core
COPY --from=build --chown=node:node /src/apps/web apps/web
# The M33 grant sync worker runs from this image: node /app/services/identity/sync/workforce_grant_sync_main.mjs run
COPY --chown=node:node services/identity/sync services/identity/sync
USER node
WORKDIR /app/apps/web
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=60s --retries=6 CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"
CMD ["node","../../node_modules/next/dist/bin/next","start","-p","3000"]
# The commit this image was built from (docker build --build-arg MEDICURIA_REVISION=$(git rev-parse HEAD)); "unknown" is refused for acceptance.
ARG MEDICURIA_REVISION=unknown
LABEL org.opencontainers.image.revision=$MEDICURIA_REVISION org.opencontainers.image.source=https://github.com/opeshealth/medicuria
