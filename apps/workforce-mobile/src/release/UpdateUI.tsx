/** Tells the person that an update is ready, or that the app is too old. */
import React, { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Card } from '../components';
import { colors, space } from '../theme';
import { API_URL } from '../api/client';
import { versioningStrings } from '../i18n/versioning';
import { applyUpdateNow, isUpdateReady, onUpdateReady, startUpdateManager } from './updates';
import { compareVersions, getVersionLabel, nativeVersion } from './version';

type Lang = 'en' | 'fr';
export type ServerVersion = { latest: string; min_supported: string; download_url: string; message_en?: string; message_fr?: string };

/** Fetch /app/version; null on any failure (never blocks the app when offline). */
export async function fetchServerVersion(): Promise<ServerVersion | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(`${API_URL}/app/version`, { headers: { Accept: 'application/json' }, signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const j = (await res.json()) as ServerVersion;
    return j && typeof j.min_supported === 'string' && typeof j.latest === 'string' ? j : null;
  } catch {
    return null;
  }
}

export function useServerVersion(): ServerVersion | null {
  const [v, setV] = useState<ServerVersion | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchServerVersion().then((r) => { if (alive) setV(r); });
    return () => { alive = false; };
  }, []);
  return v;
}

export function isBelowMinimum(server: ServerVersion | null): boolean {
  return !!server && compareVersions(nativeVersion(), server.min_supported) < 0;
}

export function UpdateRequiredScreen({ language, info }: { language: Lang; info: ServerVersion }) {
  const t = versioningStrings(language);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.clinicalNavy, justifyContent: 'center', padding: space(4) }}>
      <Card>
        <AppText variant="title" accessibilityRole="header">{t.updateRequired}</AppText>
        <AppText>{t.updateRequiredBody}</AppText>
        <AppText variant="caption">{`${t.currentVersion}: ${nativeVersion()} (min. ${info.min_supported})`}</AppText>
        <Button label={t.download} onPress={() => { void Linking.openURL(info.download_url); }} />
      </Card>
    </SafeAreaView>
  );
}

/** Non-blocking bottom cards: OTA "Update ready" and "new version available". Never restarts without a tap. */
export function UpdateBanners({ language, server }: { language: Lang; server: ServerVersion | null }) {
  const t = versioningStrings(language);
  const [ready, setReady] = useState(isUpdateReady());
  const [laterOta, setLaterOta] = useState(false);
  const [dismissedNew, setDismissedNew] = useState(false);
  useEffect(() => {
    const stop = startUpdateManager();
    const off = onUpdateReady(setReady);
    return () => { off(); stop(); };
  }, []);

  const newer = !!server && compareVersions(nativeVersion(), server.latest) < 0;
  const showOta = ready && !laterOta;
  const showNew = newer && !dismissedNew && !showOta;
  if (!showOta && !showNew) return null;

  return (
    <SafeAreaView edges={['bottom']} pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space(3) }}>
      <View accessibilityLiveRegion="polite">
        {showOta ? (
          <Card>
            <AppText weight="semibold" accessibilityRole="header">{t.updateReady}</AppText>
            <AppText variant="caption">{t.updateReadyBody}</AppText>
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <View style={{ flex: 1 }}><Button label={t.restartNow} onPress={() => { void applyUpdateNow(); }} /></View>
              <View style={{ flex: 1 }}><Button variant="secondary" label={t.later} onPress={() => setLaterOta(true)} /></View>
            </View>
          </Card>
        ) : (
          <Card>
            <AppText weight="semibold" accessibilityRole="header">{t.newVersion}</AppText>
            <AppText variant="caption">{(language === 'fr' ? server?.message_fr : server?.message_en) || t.newVersionBody}</AppText>
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <View style={{ flex: 1 }}><Button label={t.getApp} onPress={() => { if (server) void Linking.openURL(server.download_url); }} /></View>
              <View style={{ flex: 1 }}><Button variant="secondary" label={t.dismiss} onPress={() => setDismissedNew(true)} /></View>
            </View>
          </Card>
        )}
      </View>
    </SafeAreaView>
  );
}

export function VersionLabel() {
  const label = getVersionLabel();
  return <AppText variant="caption" weight="regular" center accessibilityLabel={label}>{`Medicuria ${label}`}</AppText>;
}
