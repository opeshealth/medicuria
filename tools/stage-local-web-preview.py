"""Stage source-only local web build context; never copy secrets, caches or database files."""
import hashlib,json,subprocess,tempfile,shutil
from pathlib import Path
root=Path(__file__).resolve().parents[1]
output=Path(tempfile.mkdtemp(prefix='medicuria-local-web-context-'))
selected=subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','apps/web','packages/ux-core','packages/offline-device-sdk','registers'],cwd=root,text=True).splitlines()
selected+=['package.json','package-lock.json','apps/staff-mobile/package.json','apps/patient-mobile/package.json']
manifest={}
for relative in sorted(set(selected)):
 p=Path(relative)
 if any(part in {'node_modules','.next','.git','__pycache__'} for part in p.parts) or p.name.startswith('.env') or p.suffix in {'.pyc','.tsbuildinfo'}:continue
 source=root/p
 if not source.is_file() or source.is_symlink():continue
 destination=output/p;destination.parent.mkdir(parents=True,exist_ok=True)
 shutil.copyfile(source,destination)
 manifest[relative]=hashlib.sha256(source.read_bytes()).hexdigest()
# Bound compilation workers for this computer's 4 GiB Docker VM; no product behavior changes.
config=output/'apps/web/next.config.ts'
s=config.read_text(encoding='utf-8')
assert 'const nextConfig: NextConfig = {' in s and 'experimental:' not in s
config.write_text(s.replace('const nextConfig: NextConfig = {','const nextConfig: NextConfig = { experimental: { cpus: 2 },',1),encoding='utf-8')
(output/'.dockerignore').write_text('**/node_modules\n**/.next\n**/.env*\n.git\n',encoding='utf-8')
base='node@sha256:add5c17c14752c54d2f3d519ec46a3815684d41c33f198bcb09fb998f7dcbf68'
dockerfile=f'''FROM {base} AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/staff-mobile/package.json apps/staff-mobile/package.json
COPY apps/patient-mobile/package.json apps/patient-mobile/package.json
COPY packages/ux-core/package.json packages/ux-core/package.json
RUN npm ci --ignore-scripts --no-audit --no-fund --workspace apps/web --workspace packages/ux-core --include-workspace-root
COPY packages/ux-core packages/ux-core
COPY registers registers
COPY packages/offline-device-sdk packages/offline-device-sdk
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=1536
RUN npm run build --workspace packages/ux-core && npm exec --workspace apps/web -- next build --webpack
FROM {base}
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /src/node_modules node_modules
COPY --from=build --chown=node:node /src/package.json package.json
COPY --from=build --chown=node:node /src/packages/ux-core packages/ux-core
COPY --from=build --chown=node:node /src/apps/web apps/web
USER node
WORKDIR /app/apps/web
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 CMD node -e "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.status<500?0:1),()=>process.exit(1))"
CMD ["node","../../node_modules/next/dist/bin/next","start","-p","3000"]
'''
(output/'Dockerfile.preview').write_text(dockerfile,encoding='utf-8')
report={'sourceCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'uncommittedPreview':True,'configurationOverride':'experimental.cpus=2 for local build only','sourceFiles':manifest,'baseImage':base}
(output/'source-manifest.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'context':str(output),'files':len(manifest),'manifestSHA256':hashlib.sha256((output/'source-manifest.json').read_bytes()).hexdigest()}))
