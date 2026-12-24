import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

/** Loads the app's root lazily so an error while its modules load, or while it renders, shows a readable screen
 * instead of a blank one. Nothing about the user is shown: start-up happens before any sign-in. */
type Loader = () => React.ComponentType;
type State = { error: string | null };

const global_ = globalThis as unknown as { ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void } };
const describe = (e: unknown) => e instanceof Error ? `${e.name}: ${e.message}` : String(e);

/** Wraps the whole app: a failure at start or later shows a readable page with the message for the IT team instead of a white screen. */
export function startupGuard(load: Loader, appName: string): React.ComponentType {
 let Root: React.ComponentType | null = null;
 let loadError: string | null = null;
 try { Root = load(); } catch (e) { loadError = describe(e); }
 const listeners = new Set<(m: string) => void>();
 const eu = global_.ErrorUtils;
 if (eu) {
  const previous = eu.getGlobalHandler();
  eu.setGlobalHandler((e, fatal) => { if (fatal && listeners.size) listeners.forEach(l => l(describe(e))); else previous(e, fatal); });
 }
 return class Guard extends React.Component<object, State> {
  state: State = { error: loadError };
  private onFatal = (m: string) => this.setState({ error: m });
  static getDerivedStateFromError(e: unknown): State { return { error: describe(e) }; }
  componentDidMount() { listeners.add(this.onFatal); }
  componentWillUnmount() { listeners.delete(this.onFatal); }
  render() {
   if (this.state.error || !Root) return <View style={s.screen}><ScrollView contentContainerStyle={s.body}>
    <Text style={s.brand}>{appName}</Text>
    <Text style={s.title}>The app could not start · L’application n’a pas pu démarrer</Text>
    <Text style={s.text}>Please close and reopen the app. If this keeps happening, send this message to the hospital IT team.</Text>
    <Text selectable style={s.code}>{this.state.error ?? 'No root component'}</Text>
   </ScrollView></View>;
   return <Root />;
  }
 };
}

const s = StyleSheet.create({
 screen: { flex: 1, backgroundColor: '#FFFFFF' },
 body: { padding: 24, paddingTop: 64 },
 brand: { fontSize: 22, fontWeight: '800', color: '#0B5FA5' },
 title: { fontSize: 18, fontWeight: '700', color: '#0A2540', marginTop: 24, lineHeight: 26 },
 text: { fontSize: 16, color: '#3D4F63', marginTop: 12, lineHeight: 24 },
 code: { fontSize: 14, color: '#0A2540', marginTop: 20, padding: 12, borderWidth: 1, borderColor: '#C9D3DF', borderRadius: 8, fontFamily: 'monospace' }
});
