// RR-11: explicit Android SDK levels and iOS deployment target for release builds, kept equal to the Expo SDK 54 /
// React Native 0.81 defaults. These are the same keys expo-build-properties writes (android/gradle.properties and
// ios/Podfile.properties.json) and that the Expo 54 native template reads; expo-build-properties is not installed in this
// workspace, so the keys are set here with the config-plugin helpers that ship inside the `expo` package.
// Target SDK 36 meets Google Play's 2026 target-level rule. Everything else comes from app.json unchanged.
const { withGradleProperties, withPodfileProperties } = require('expo/config-plugins');

const RELEASE_TARGETS = Object.freeze({
  android: Object.freeze({ minSdkVersion: 24, compileSdkVersion: 36, targetSdkVersion: 36 }),
  ios: Object.freeze({ deploymentTarget: '15.1' })
});

function withReleaseTargets(config) {
  config = withGradleProperties(config, mod => {
    for (const [name, value] of Object.entries(RELEASE_TARGETS.android)) {
      const key = 'android.' + name;
      mod.modResults = mod.modResults.filter(item => !(item.type === 'property' && item.key === key));
      mod.modResults.push({ type: 'property', key, value: String(value) });
    }
    return mod;
  });
  return withPodfileProperties(config, mod => {
    mod.modResults['ios.deploymentTarget'] = RELEASE_TARGETS.ios.deploymentTarget;
    return mod;
  });
}

// App updates over the internet come from Expo's servers, outside the country. A hospital's own build has them off and never contacts those servers: a new
// version is installed as a new app. APP_OUTSIDE_UPDATES=1 at build time switches them on (test phones with invented data; or the hospital's choice,
// then named in its privacy notice). registers/facility-settings.d/mobile-outside-services.json
function outsideUpdates(config) {
  return process.env.APP_OUTSIDE_UPDATES === '1' ? config : { ...config, updates: { enabled: false, checkAutomatically: 'NEVER' } };
}

module.exports = ({ config }) => withReleaseTargets(outsideUpdates(config));
module.exports.RELEASE_TARGETS = RELEASE_TARGETS;
