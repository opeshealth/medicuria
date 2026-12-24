/**
 * Leaving a form with typed values asks: keep editing, pause or discard (drawing 22, .uxask). The same question is
 * asked for the header back arrow, a swipe back and the Android back button (all of them remove the screen, which
 * fires `beforeRemove`).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Modal, View } from 'react-native';
import { useNavigation } from 'expo-router';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { useCloseOnLock } from '../shell/locked';
import { space } from '../theme';
import { ButtonGrid, R, Vb } from './ui';

type Pending = { proceed: () => void } | null;

/** Asks before a page with unsaved words is left. */
export function useLeaveGuard(dirty: boolean, onPause: () => Promise<void> | void, onDiscard?: () => Promise<void> | void) {
  const navigation = useNavigation();
  const [pending, setPending] = useState<Pending>(null);
  const allow = useRef(false);
  // Locking keeps the form as it is; the question is asked again at the next try.
  useCloseOnLock(() => setPending(null));
  useEffect(() => {
    type Ev = { preventDefault: () => void; data: { action: unknown } };
    const nav = navigation as unknown as { addListener: (n: 'beforeRemove', cb: (e: Ev) => void) => () => void };
    const off = nav.addListener('beforeRemove', (e: Ev) => {
      if (!dirty || allow.current) return;
      e.preventDefault();
      setPending({ proceed: () => { allow.current = true; navigation.dispatch(e.data.action as never); } });
    });
    return off;
  }, [navigation, dirty]);
  /** Leave without asking (after a send, a pause or a discard). */
  const release = () => { allow.current = true; };
  /** Ask before running `go` when something was typed. */
  const ask = (go: () => void) => { if (!dirty) { allow.current = true; go(); } else setPending({ proceed: () => { allow.current = true; go(); } }); };
  const dialog = (
    <LeaveDialog
      open={!!pending}
      onKeep={() => setPending(null)}
      onPause={async () => { const p = pending; setPending(null); await onPause(); p?.proceed(); }}
      onDiscard={async () => { const p = pending; setPending(null); await onDiscard?.(); p?.proceed(); }}
    />
  );
  return { dialog, ask, release };
}

/** The question itself: stay, pause or throw away. */
function LeaveDialog({ open, onKeep, onPause, onDiscard }: { open: boolean; onKeep: () => void; onPause: () => void; onDiscard: () => void }) {
  const { palette, language } = useA11y();
  const fr = language === 'fr';
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onKeep}>
      <View style={{ flex: 1, backgroundColor: palette.scrim, justifyContent: 'flex-end', padding: space(4) }}>
        <View accessibilityViewIsModal accessibilityRole="alert" style={{ backgroundColor: palette.white, borderRadius: R.card, borderWidth: 1, borderColor: palette.silverMist, padding: space(4), gap: space(3) }}>
          <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy}>{fr ? 'Quitter ce formulaire ?' : 'Leave this form?'}</AppText>
          <AppText variant="secondary" color={palette.slate}>{fr ? 'Vous avez saisi des informations non envoyées.' : 'You have typed something that is not sent.'}</AppText>
          <Vb go label={fr ? 'Continuer la saisie' : 'Keep editing'} icon="edit" onPress={onKeep} />
          <ButtonGrid items={[
            { label: 'Pause', icon: 'clock', onPress: onPause },
            { label: fr ? 'Abandonner' : 'Discard', icon: 'close', onPress: onDiscard },
          ]} />
        </View>
      </View>
    </Modal>
  );
}
