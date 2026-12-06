import React, { useEffect, useState } from 'react';
import type { Locale, MobileController, MobileSnapshot } from '../src/index';
import { Btn, Card, Note, Row } from './kit';

const COPY = {
  en: {
    staffTitle: 'Staff session',
    patientTitle: 'Patient sign-in',
    status: 'Status',
    user: 'Signed-in user',
    facility: 'Facility',
    role: 'Role',
    device: 'Enrolled device',
    signIn: 'Sign in with hospital identity',
    signOut: 'Sign out & lock device',
    unconfigured: 'Mobile identity provider is not configured on this build. Sign-in stays fail-closed.',
    expired: 'Your session expired. Sign in again to resume.',
    ready: 'Verified session active',
    locked: 'Locked — authentication required',
    signingIn: 'Opening identity provider…'
  },
  fr: {
    staffTitle: 'Session personnel',
    patientTitle: 'Connexion patient',
    status: 'État',
    user: 'Utilisateur connecté',
    facility: 'Établissement',
    role: 'Rôle',
    device: 'Appareil inscrit',
    signIn: 'Se connecter avec l’identité hospitalière',
    signOut: 'Déconnexion et verrouillage',
    unconfigured: 'Le fournisseur d’identité mobile n’est pas configuré sur cette version. La connexion reste fermée par défaut.',
    expired: 'Votre session a expiré. Reconnectez-vous pour continuer.',
    ready: 'Session vérifiée active',
    locked: 'Verrouillé — authentification requise',
    signingIn: 'Ouverture du fournisseur d’identité…'
  }
} as const;

export function useSnapshot(controller: MobileController): MobileSnapshot {
  const [snap, setSnap] = useState<MobileSnapshot>(() => controller.snapshot());
  useEffect(() => {
    setSnap(controller.snapshot());
    return controller.subscribe(() => setSnap(controller.snapshot()));
  }, [controller]);
  return snap;
}

export function SessionCard({ controller, locale }: { controller: MobileController; locale: Locale }) {
  const snap = useSnapshot(controller);
  const t = COPY[locale];
  const isSignedIn = snap.status === 'READY' || (snap.status === 'NOT_ENROLLED' && snap.userId !== null);
  const statusLabel =
    snap.status === 'READY'
      ? t.ready
      : snap.status === 'SIGNING_IN'
        ? t.signingIn
        : snap.status === 'EXPIRED'
          ? t.expired
          : t.locked;

  return (
    <Card title={snap.app === 'staff' ? t.staffTitle : t.patientTitle}>
      <Row label={t.status} value={statusLabel} />
      {snap.displayName || snap.userId ? <Row label={t.user} value={snap.displayName ?? snap.userId ?? '—'} /> : null}
      {snap.facilityName || snap.scope ? <Row label={t.facility} value={snap.facilityName ?? snap.scope ?? '—'} /> : null}
      {snap.role ? <Row label={t.role} value={snap.role} /> : null}
      {snap.deviceId ? <Row label={t.device} value={snap.deviceId} /> : null}
      {!snap.configured && !isSignedIn ? <Note alert>{t.unconfigured}</Note> : null}
      {snap.status === 'EXPIRED' ? <Note tone="danger" alert>{t.expired}</Note> : null}
      {snap.error && snap.configured ? <Note tone="warning" alert>{snap.error}</Note> : null}
      {isSignedIn ? (
        <Btn secondary label={t.signOut} onPress={() => void controller.signOut()} />
      ) : (
        <Btn
          label={t.signIn}
          disabled={!snap.configured || snap.status === 'SIGNING_IN'}
          onPress={() => void controller.signIn()}
        />
      )}
    </Card>
  );
}
