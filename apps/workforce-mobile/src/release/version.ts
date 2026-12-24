/** The version of the app, in words and for comparison. */
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import { currentUpdateInfo } from './updates';

export function nativeVersion(): string {
  return Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0.0.0';
}

/** e.g. "Version 1.0.0 (build 12) · update ab12cd3 · live". */
export function getVersionLabel(): string {
  const build = Application.nativeBuildVersion;
  let label = `Version ${nativeVersion()}${build ? ` (build ${build})` : ''}`;
  const u = currentUpdateInfo();
  if (u.updateId && !u.embedded) label += ` · update ${u.updateId.slice(0, 7)}`;
  if (u.channel) label += ` · ${u.channel}`;
  return label;
}

/** Numeric semver compare: -1, 0, 1. Non-numeric parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  const pb = b.split(/[.+-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}
