// Build-time settings on top of app.json.
// EXPO_PUBLIC_API_URL: server the app talks to (set per EAS profile in eas.json).
// APP_ALLOW_HTTP=1: allow plain http (LAN test builds only); release builds require https.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  // Push: drop google-services.json (Firebase) next to this file to switch FCM on.
  const googleServices = path.join(__dirname, 'google-services.json');
  const allowHttp = process.env.APP_ALLOW_HTTP === '1';
  return {
    ...config,
    android: { ...config.android, ...(fs.existsSync(googleServices) ? { googleServicesFile: './google-services.json' } : {}) },
    plugins: [
      ...(config.plugins ?? []),
      ['expo-build-properties', { android: { usesCleartextTraffic: allowHttp } }],
    ],
    extra: {
      ...(config.extra ?? {}),
      allowHttp,
      sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? null,
      eas: { projectId: process.env.EAS_PROJECT_ID ?? config.extra?.eas?.projectId },
    },
  };
};
