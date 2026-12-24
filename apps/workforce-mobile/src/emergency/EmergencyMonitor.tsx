/**
 * Emergency mode: when a major incident is declared, EVERY signed-in staff
 * device — on any screen — goes loud: full-screen red takeover, endless
 * vibration pattern and a spoken alarm repeating until acknowledged.
 * Stand-down clears it. The alarm is one tap to acknowledge.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, Pressable, Vibration, View } from 'react-native';
import * as Speech from 'expo-speech';
import { AppText, Screen } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, radius, space } from '../theme';
import { writeKey } from '../shell/storage';
import { useSession } from '../shell/session';
import { useT } from '../i18n/profile';
import { getEmergencyStatus, type EmergencyIncident } from './api';
import { showDateTime } from '../drawn/wire/util';

const ACK_KEY = 'opes.emergency.ack';
const POLL_MS = 15_000;
/** Heavy repeating vibration pattern (VIBRATE permission is in the build). */
const VIBE = [0, 700, 350, 700, 350, 700, 2000] as const;

export default function EmergencyMonitor() {
  const t = useT();
  const { language, haptic } = useA11y();
  const session = useSession();
  const [incident, setIncident] = useState<EmergencyIncident | null>(null);
  // The shown incident, read by the poll without making it a dependency (a new object per poll must not restart polling).
  const incidentRef = useRef<EmergencyIncident | null>(null);
  const ackedRef = useRef<string | null>(null);
  const speakingRef = useRef<object | null>(null);

  useEffect(() => {
    // What was acknowledged on this device before (so a stale incident doesn't re-alarm after restart).
    import('../shell/storage').then(({ readKey }) => readKey(ACK_KEY)).then((v) => { if (v) ackedRef.current = v; }).catch(() => undefined);
  }, []);

  const stopAlarm = useCallback(() => {
    speakingRef.current = null;
    try { Speech.stop(); } catch { /* not speaking */ }
    try { Vibration.cancel(); } catch { /* not vibrating */ }
  }, []);

  const alarm = useCallback((inc: EmergencyIncident) => {
    // Vibration: heavy repeating pattern.
    try { Vibration.vibrate([...VIBE], true); } catch { /* unsupported */ }
    // Voice: the spoken alert, repeating until acknowledged (media volume).
    const line = `${t.emergencySpeech(inc.name, inc.expected_casualties)}`;
    const turn = {};
    speakingRef.current = turn;
    const speakLoop = () => {
      if (speakingRef.current !== turn) return;
      try {
        Speech.speak(line, { language: language === 'fr' ? 'fr-FR' : 'en-GB', rate: 0.95, pitch: 1.0, onDone: () => { setTimeout(speakLoop, 1200); } });
      } catch { speakingRef.current = null; }
    };
    speakLoop();
  }, [language, t]);

  const load = useCallback(async () => {
    try {
      const active = await getEmergencyStatus(language === 'fr' ? 'fr' : 'en');
      // The declarer's own device does not alarm at itself (they know; they are on the incident board).
      const mine = !!active && active.declared_by != null && String(active.declared_by) === String(session.id);
      const inc = active && !mine && String(active.id) !== ackedRef.current ? active : null;
      const prev = incidentRef.current;
      // Stood down, or changed into another declaration: the old alarm stops with its screen; a new one starts its own.
      if (String(prev?.id ?? '') !== String(inc?.id ?? '')) {
        if (prev) stopAlarm();
        incidentRef.current = inc; setIncident(inc);
        if (inc) { haptic('called'); alarm(inc); }
      }
    } catch { /* offline: keep whatever we know; next poll retries */ }
  }, [alarm, haptic, language, session.id, stopAlarm]);
  // Signing out closes this screen: the alarm must not go on without its button.
  useEffect(() => stopAlarm, [stopAlarm]);

  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const start = () => { if (id === undefined) { id = setInterval(() => { void load(); }, POLL_MS); } };
    const stop = () => { if (id !== undefined) { clearInterval(id); id = undefined; } };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    start();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { void load(); start(); } else { stop(); } });
    return () => { stop(); sub.remove(); };
  }, [load]);

  async function acknowledge() {
    if (!incident) return;
    ackedRef.current = String(incident.id);
    stopAlarm();
    await writeKey(ACK_KEY, String(incident.id)).catch(() => undefined);
    incidentRef.current = null; setIncident(null);
  }

  return (
    <Modal visible={!!incident} animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      <Screen style={{ backgroundColor: '#7F1D1D', justifyContent: 'center', gap: space(4), paddingHorizontal: space(5) }}>
        <AppText variant="caption" weight="bold" color="#FCA5A5" style={{ letterSpacing: 4, textAlign: 'center' }}>{t.emergencyKicker}</AppText>
        <AppText variant="display" weight="bold" color="#FFFFFF" accessibilityRole="alert" style={{ fontSize: 40, textAlign: 'center' }}>
          {t.emergencyTitle}
        </AppText>
        {incident ? (
          <View accessible accessibilityLabel={t.emergencyA11y(incident.name, incident.type_label, incident.expected_casualties)} style={{ gap: space(1.5), alignItems: 'center' }}>
            <AppText variant="title" weight="bold" color="#FFFFFF" style={{ textAlign: 'center' }}>{incident.name}</AppText>
            <AppText variant="headline" color="#FCA5A5" style={{ textAlign: 'center' }}>{incident.type_label}</AppText>
            {incident.expected_casualties > 0 ? <AppText variant="headline" color="#FFFFFF">{t.emergencyExpected(incident.expected_casualties)}</AppText> : null}
            {incident.location ? <AppText variant="secondary" color="#FCA5A5">{incident.location}</AppText> : null}
            <AppText variant="caption" color="#FECACA">{t.declaredAt} {showDateTime(incident.declared_at, language)}</AppText>
          </View>
        ) : null}
        <AppText variant="secondary" color="#FECACA" style={{ textAlign: 'center' }}>{t.emergencyInstruction}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.acknowledge}
          onPress={acknowledge}
          style={({ pressed }) => ({
            minHeight: Math.max(minTarget, 64), borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center',
            backgroundColor: '#FFFFFF', opacity: pressed ? 0.85 : 1, paddingHorizontal: space(5),
          })}
        >
          <AppText weight="bold" color="#7F1D1D" style={{ fontSize: 20 }}>{t.acknowledge}</AppText>
        </Pressable>
      </Screen>
    </Modal>
  );
}
