// Build-time settings on top of app.json.
// EXPO_PUBLIC_API_URL: server the app talks to (older name, not used for a hospital: see src/medicuria/config.ts).
// APP_ALLOW_HTTP=1: allow plain http (LAN test builds only); release builds require https.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  // Push: drop google-services.json (Firebase) next to this file to switch FCM on.
  const googleServices = path.join(__dirname, 'google-services.json');
  const allowHttp = process.env.APP_ALLOW_HTTP === '1';
  // App updates over the internet come from Expo's servers, outside the country. A hospital's own build has them off and never contacts those servers: a new
  // version is installed as a new app. APP_OUTSIDE_UPDATES=1 at build time switches them on (test phones with invented data; or the hospital's choice,
  // then named in its privacy notice). registers/facility-settings.d/mobile-outside-services.json
  const outsideUpdates = process.env.APP_OUTSIDE_UPDATES === '1';
  return {
    ...config,
    updates: outsideUpdates ? config.updates : { enabled: false, checkAutomatically: 'NEVER' },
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
