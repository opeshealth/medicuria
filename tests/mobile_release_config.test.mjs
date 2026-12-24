// Static guards for the mobile audit of 2026-12-09: SM-04, SM-05, RR-09 / SM-08, RR-10 and RR-11.
// Source and config checks only; no Expo prebuild, native build or device run. Run from the repository root:
//   node --test tests/mobile_release_config.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
const read = p => readFileSync(p, "utf8");
const json = p => JSON.parse(read(p));
const APPS = ["apps/staff-mobile", "apps/patient-mobile"];

test("SM-04: the pending gate scan goes through one store that clears it on sign-out, revocation and wipe", () => {
  const store = read("apps/staff-mobile/gateScanStore.ts");
  assert.ok(store.includes("export async function clearAllGateScans"), "a clear-all exists");
  assert.ok(/generation\+\+/.test(store) && store.includes("if (since !== generation) return;"), "a write that started before a clear is dropped");
  assert.ok(store.includes("const INDEX = 'attendance_v1.pending_index'"), "saved slots are indexed so they can be found after the session is cleared");
  const onSignOut = /export function clearGateScansOnSignOut[\s\S]*?\n\}/.exec(store)[0];
  assert.ok(onSignOut.includes("next.error === null") && onSignOut.includes("'DEVICE_REVOKED'"), "explicit sign-out and revocation clear; expiry (error set) keeps the scan for a retry");
  assert.ok(onSignOut.includes("gateScanSlot(before.userId, before.scope, before.deviceId)"), "the slot of the session that just ended is cleared too");
  const onWipe = /export function clearGateScansOnWipe[\s\S]*?\n\}/.exec(store)[0];
  assert.ok(onWipe.includes("device.subscribe(") && onWipe.includes("v.indicator === 'WIPED'") && onWipe.includes("clearAllGateScans()"), "an offline-runtime wipe clears");

  const gate = read("apps/staff-mobile/GateAttendance.tsx");
  assert.ok(gate.includes("saveGateScan(slot,JSON.stringify(item),since.current)"), "GateAttendance saves through the store");
  assert.ok(gate.includes("forgetGateScan(slot)") && !gate.includes("SecureStore.setItemAsync(") && !gate.includes("SecureStore.deleteItemAsync("), "no direct secure-storage writes left");
  assert.ok(gate.includes("gateScanSlot(snap.userId,snap.scope,snap.deviceId)"), "one slot formula");

  const root = read("apps/staff-mobile/Root.tsx");
  assert.ok(root.includes("useEffect(() => clearGateScansOnSignOut(controller), [controller]);"), "Root clears on sign-out and revocation");
  assert.ok(root.includes("clearGateScansOnWipe(device)") && root.includes("configureOfflineRuntime(device);"), "Root watches the attached offline runtime for a wipe and still attaches it");
});


test("RR-09 / SM-08: camera text is localised in EN and FR, and both apps declare an iOS privacy manifest", () => {
  const staff = json("apps/staff-mobile/app.json").expo;
  const camera = staff.plugins.find(p => Array.isArray(p) && p[0] === "expo-camera")[1];
  assert.ok(!/Scannez|poste de garde/.test(camera.cameraPermission), "the base camera text is English only, not a mixed sentence");
  assert.deepEqual(Object.keys(staff.locales).sort(), ["en", "fr"]);
  for (const [lang, file] of Object.entries(staff.locales)) {
    const path = "apps/staff-mobile/" + file.replace(/^\.\//, "");
    assert.ok(existsSync(path), path);
    const text = json(path).ios.NSCameraUsageDescription;
    assert.ok(typeof text === "string" && text.length > 10, lang + " camera text");
    assert.ok(lang === "fr" ? /Scannez/.test(text) && !/Scan the/.test(text) : /Scan the/.test(text) && !/Scannez/.test(text), lang + " text is in its own language only");
  }
  for (const app of APPS) {
    const ios = json(app + "/app.json").expo.ios;
    assert.deepEqual(ios.infoPlist.CFBundleLocalizations, ["en", "fr"], app);
    const manifest = ios.privacyManifests;
    assert.ok(manifest && manifest.NSPrivacyTracking === false, app + ": privacy manifest, no tracking");
    const reasons = Object.fromEntries(manifest.NSPrivacyAccessedAPITypes.map(t => [t.NSPrivacyAccessedAPIType.replace("NSPrivacyAccessedAPICategory", ""), t.NSPrivacyAccessedAPITypeReasons]));
    assert.ok(reasons.UserDefaults.includes("CA92.1") && reasons.FileTimestamp.includes("C617.1") && reasons.SystemBootTime.includes("35F9.1"), app + ": React Native core required-reason APIs");
    for (const list of Object.values(reasons)) for (const r of list) assert.match(r, /^[0-9A-Z]{4}\.\d$/, app + ": reason code shape");
  }
  // The gate-witness module reads managed app configuration from UserDefaults: Apple's reason AC6B.1.
  assert.ok(read("apps/staff-mobile/modules/gate-witness/ios/GateWitnessModule.swift").includes("com.apple.configuration.managed"));
  assert.ok(json("apps/staff-mobile/app.json").expo.ios.privacyManifests.NSPrivacyAccessedAPITypes[0].NSPrivacyAccessedAPITypeReasons.includes("AC6B.1"));
});

test("RR-10: both apps carry versionCode, buildNumber and an appVersion runtime policy", () => {
  for (const app of APPS) {
    const e = json(app + "/app.json").expo;
    // Updated 2026-12-09: the owner chose EAS remote build numbers (eas.json cli.appVersionSource "remote"), which then
    // owns versionCode and buildNumber; local numbers are required only when the version source is not remote.
    const remote = json(app + "/eas.json").cli?.appVersionSource === "remote";
    if (!remote) {
      assert.ok(Number.isInteger(e.android.versionCode) && e.android.versionCode >= 1, app + ": android.versionCode");
      assert.match(e.ios.buildNumber, /^\d+$/, app + ": ios.buildNumber");
    }
    assert.deepEqual(e.runtimeVersion, {policy: "appVersion"}, app + ": runtimeVersion");
  }
});

test("RR-11: both apps pin Android min/target/compile SDK and the iOS deployment target (Expo 54 defaults)", () => {
  for (const app of APPS) {
    const src = read(app + "/app.config.js");
    // Execute the config with stand-ins for the two Expo helpers so the real mod functions run against sample native files.
    const mods = [];
    const helpers = {withGradleProperties: (c, fn) => (mods.push(["gradle", fn]), c), withPodfileProperties: (c, fn) => (mods.push(["podfile", fn]), c)};
    const module = {exports: {}};
    new Function("require", "module", "exports", src)(name => { assert.equal(name, "expo/config-plugins"); return helpers; }, module, module.exports);
    // A hospital's build never contacts Expo's update servers; the rest of app.json passes through unchanged. A test build says so itself.
    const base = {name: "x", updates: {url: "https://u.expo.dev/x"}}, asked = process.env.APP_OUTSIDE_UPDATES;
    delete process.env.APP_OUTSIDE_UPDATES;
    assert.deepEqual(module.exports({config: base}), {name: "x", updates: {enabled: false, checkAutomatically: "NEVER"}}, app);
    process.env.APP_OUTSIDE_UPDATES = "1";
    assert.equal(module.exports({config: base}), base, app + ": app.json config passes through unchanged");
    if (asked === undefined) delete process.env.APP_OUTSIDE_UPDATES; else process.env.APP_OUTSIDE_UPDATES = asked;
    assert.equal(json(app + "/eas.json").build.production.env?.APP_OUTSIDE_UPDATES, undefined, app);
    const gradle = mods.find(m => m[0] === "gradle")[1]({modResults: [{type: "property", key: "android.minSdkVersion", value: "21"}, {type: "comment", value: "keep"}]}).modResults;
    const prop = k => gradle.filter(p => p.type === "property" && p.key === k).map(p => p.value);
    assert.deepEqual(prop("android.minSdkVersion"), ["24"], app + ": min SDK replaced, not duplicated");
    assert.deepEqual(prop("android.compileSdkVersion"), ["36"], app);
    assert.deepEqual(prop("android.targetSdkVersion"), ["36"], app + ": target SDK 36 meets Play's 2026 rule");
    assert.ok(gradle.some(p => p.type === "comment"), app + ": other gradle lines kept");
    const pod = mods.find(m => m[0] === "podfile")[1]({modResults: {"expo.jsEngine": "hermes"}}).modResults;
    assert.deepEqual(pod, {"expo.jsEngine": "hermes", "ios.deploymentTarget": "15.1"}, app);
  }
});

test("Owner decisions hold: bundle IDs, package names, platform-mark icon and splash", () => {
  for (const [app, id] of [["apps/staff-mobile", "com.medicuria.staff"], ["apps/patient-mobile", "com.medicuria.patient"]]) {
    const e = json(app + "/app.json").expo;
    assert.equal(e.ios.bundleIdentifier, id);
    assert.equal(e.android.package, id);
    // Owner decision 2026-12-09: the icon and splash are the platform mark (white pulse on Medicuria blue #0B5FA5).
    assert.equal(e.icon, "./assets/icon.png", app + ": icon is the platform mark");
    assert.deepEqual(e.android.adaptiveIcon, {foregroundImage: "./assets/adaptive-icon.png", backgroundColor: "#0B5FA5"}, app);
    assert.deepEqual(e.splash, {image: "./assets/splash-icon.png", resizeMode: "contain", backgroundColor: "#0B5FA5"}, app);
    for (const f of ["icon.png", "adaptive-icon.png", "splash-icon.png"]) assert.ok(existsSync(app + "/assets/" + f), app + "/assets/" + f);
  }
});
