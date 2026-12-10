// Metro must see the shared sign-in code the app imports by relative path (packages/mobile-runtime and packages/offline-device-sdk).
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
const monorepoRoot = path.resolve(__dirname, '../..');
config.watchFolders = [...new Set([...(config.watchFolders || []), path.join(monorepoRoot, 'packages')])];
config.resolver.nodeModulesPaths = [path.join(__dirname, 'node_modules')];
module.exports = config;
