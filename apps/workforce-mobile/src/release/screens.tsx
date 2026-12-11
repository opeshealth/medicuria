import React from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import * as Updates from 'expo-updates';
import { releaseStrings } from '../i18n/release';
import { colors } from '../theme';
import { captureError } from './monitoring';
import { useOnline } from './network';

const navy = (colors as Record<string, string>).clinicalNavy ?? '#0B1F3A';

function FullScreenMessage({ title, body, action }: { title: string; body: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.full} accessibilityRole="alert">
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {action ? (
        <Pressable onPress={action.onPress} accessibilityRole="button" style={styles.button} hitSlop={8}>
          <Text style={styles.buttonText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type BoundaryState = { error: unknown };

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null };
  static getDerivedStateFromError(error: unknown): BoundaryState { return { error }; }
  componentDidCatch(error: unknown) { captureError(error); }
  retry = () => {
    if (!__DEV__ && Updates.isEnabled) {
      Updates.reloadAsync().catch(() => this.setState({ error: null }));
    } else {
      this.setState({ error: null });
    }
  };
  render() {
    if (!this.state.error) return this.props.children;
    const t = releaseStrings();
    return <FullScreenMessage title={t.crashTitle} body={t.crashBody} action={{ label: t.tryAgain, onPress: this.retry }} />;
  }
}

export function ConfigErrorScreen({ detail }: { detail?: string }) {
  const t = releaseStrings();
  // Build/update fingerprint so a failing install can be identified remotely without reaching Profile.
  const diag = `update ${Updates.updateId ? Updates.updateId.slice(0, 8) : 'embedded'} · ${Updates.channel || 'no-channel'} · runtime ${Updates.runtimeVersion || '?'}${Updates.isEmbeddedLaunch ? ' · embedded launch' : ''}`;
  return <FullScreenMessage title={t.configTitle} body={detail ? `${t.configBody}\n\n${detail}\n\n${diag}` : `${t.configBody}\n\n${diag}`} />;
}

export function OfflineBanner({ language }: { language?: 'en' | 'fr' }) {
  const online = useOnline();
  if (online) return null;
  return (
    <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.bannerText}>{releaseStrings(language).offline}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  full: { flex: 1, backgroundColor: navy, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { color: '#FFFFFF', fontSize: 22, fontWeight: '700', textAlign: 'center', marginBottom: 12 },
  body: { color: '#E6ECF5', fontSize: 16, lineHeight: 24, textAlign: 'center', marginBottom: 24 },
  button: { backgroundColor: '#FFFFFF', borderRadius: 10, paddingVertical: 14, paddingHorizontal: 28, minHeight: 48, justifyContent: 'center' },
  buttonText: { color: navy, fontSize: 16, fontWeight: '700' },
  banner: { backgroundColor: '#8A4B00', paddingVertical: 8, paddingHorizontal: 16 },
  bannerText: { color: '#FFFFFF', fontSize: 14, textAlign: 'center' },
});
