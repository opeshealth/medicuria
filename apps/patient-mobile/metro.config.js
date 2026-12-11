// Metro must see the two out-of-tree packages the app imports: the M38 SDK (relative path) and @medicuria/ux-core (resolved to source, so no build output is required).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');
const config = getDefaultConfig(projectRoot);

config.watchFolders = [...new Set([...(config.watchFolders || []), path.join(monorepoRoot, 'packages'), path.join(monorepoRoot, 'apps/web/lib/patient-portal'), path.join(monorepoRoot, 'node_modules')])];
config.resolver.nodeModulesPaths = [path.join(projectRoot, 'node_modules'), path.join(monorepoRoot, 'node_modules')];
config.resolver.extraNodeModules = { ...(config.resolver.extraNodeModules || {}), '@medicuria/ux-core': path.join(monorepoRoot, 'packages/ux-core/src') };
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@medicuria/ux-core') return { type: 'sourceFile', filePath: path.join(monorepoRoot, 'packages/ux-core/src/index.ts') };
  return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
