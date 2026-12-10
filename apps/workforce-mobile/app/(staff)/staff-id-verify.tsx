/** StaffIdVerify design: look up any colleague's Staff ID (ST-0001) and get the
 *  verification card — name, role, shift state, badge. The stamped "I verified"
 *  action records an audit-line for use on tests / treatments / receipts. */
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { KButton, KField, KMessage, KScreen, useKit } from '../../src/g7/kit';
import { ApiError } from '../../src/api/client';
import { lookupStaffId, verifyStaffId, type StaffIdCard } from '../../src/g8/adminApi';

const S = {
  en: {
    eyebrow: 'Identity', title: 'Verify a Staff ID',
    hint: 'Type the code from the badge — ST-0042. Use it before trusting an order, a result or a treatment: the check is stamped into the audit trail.',
    input: 'Staff ID (e.g. ST-0042)', look: 'Look up', card: 'Identity card', notFound: 'No one carries that Staff ID.',
    role: 'Role', licence: 'Licence', badge: 'Badge card', shiftIn: 'On shift now', shiftOut: 'Not clocked in',
    inactive: 'Account deactivated', stamp: 'I verified the treatment / order with this person',
    stampBtn: 'Stamp verification', stamped: 'Stamped in the audit trail.', contextLabel: 'What was verified (e.g. Malaria RDT result, receipt RE-1042)…',
    failed: 'Could not reach the register. Try again.', initialsOf: (n: string) => n,
  },
  fr: {
    eyebrow: 'Identité', title: 'Vérifier un ID du personnel',
    hint: 'Saisissez le code du badge — ST-0042. Utilisez-le avant de faire confiance à un ordre, un résultat ou un soin : la vérification est tracée dans l’audit.',
    input: 'ID du personnel (ex. ST-0042)', look: 'Rechercher', card: 'Carte d’identité', notFound: 'Personne ne porte cet ID.',
    role: 'Rôle', licence: 'Licence', badge: 'Carte d’accès', shiftIn: 'En service', shiftOut: 'Non pointé',
    inactive: 'Compte désactivé', stamp: 'J’ai vérifié le soin / l’ordre avec cette personne',
    stampBtn: 'Stamper la vérification', stamped: 'Enregistré dans l’audit.', contextLabel: 'Ce qui a été vérifié (ex. résultat TDR paludisme, reçu RE-1042)…',
    failed: 'Registre injoignable. Réessayez.', initialsOf: (n: string) => n,
  },
};

export default function StaffIdVerify() {
  const { language } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const k = useKit(true);
  const [input, setInput] = useState('');
  const [card, setCard] = useState<StaffIdCard | null>(null);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState('');

  const digits = input.replace(/[^0-9]/g, '');

  async function run(verify: boolean) {
    setBusy(true); setError(null); setFlash(null);
    try {
      const withStamp = verify
        ? await verifyStaffId(input, context.trim(), context.trim())
        : await lookupStaffId(input);
      setCard(withStamp);
      setSearched(true);
      if (verify) setFlash(s.stamped);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : s.failed);
    } finally { setBusy(false); }
  }

  return (
    <KScreen dark label={s.title}>
      <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: 13 }}>{s.eyebrow}</AppText>
      <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: 26 }}>{s.title}</AppText>
      <KMessage k={k} text={s.hint} />

      <KField k={k} label={s.input} value={input} onChangeText={(v) => setInput(v.toUpperCase())} />
      <KButton k={k} label={s.look} loading={busy} disabled={busy || digits.length < 1} onPress={() => run(false)} />

      {flash ? <KMessage k={k} text={flash} /> : null}
      {error ? <KMessage k={k} text={error} error /> : null}
      {searched && !card && !error ? <AppText color={k.muted}>{s.notFound}</AppText> : null}

      {card ? (
        <View accessible accessibilityLabel={s.card}
          style={{ backgroundColor: k.hc ? '#FFFFFF' : k.p.clinicalNavy, borderRadius: 20, borderWidth: k.hc ? 2 : 0, borderColor: '#000000', padding: 16, gap: space(2) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2.5) }}>
            <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: k.hc ? '#000000' : k.p.techBlue, alignItems: 'center', justifyContent: 'center' }}>
              <AppText weight="bold" color={k.hc ? '#FFFFFF' : k.p.glacier} style={{ fontSize: 17 }}>
                {card.full_name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
              </AppText>
            </View>
            <View style={{ flex: 1, flexShrink: 1 }}>
              <AppText weight="bold" color={k.text} numberOfLines={1} style={{ fontSize: 17 }}>{card.full_name}</AppText>
              <AppText variant="caption" weight="bold" color={k.accent} style={{ fontFamily: 'Courier' }}>{card.staff_id}</AppText>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: card.is_active ? (card.on_shift ? '#A6F4C5' : '#7E93B3') : k.p.danger }} />
                <AppText variant="caption" weight="bold" color={card.is_active ? k.text : (k.hc ? '#000000' : k.p.danger)}>
                  {card.is_active ? (card.on_shift ? s.shiftIn : s.shiftOut) : s.inactive}
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ gap: 5, borderTopWidth: 1, borderTopColor: k.hc ? '#000000' : k.p.imperial, paddingTop: 10 }}>
            {[
              [s.role, card.role],
              ...(card.license_number ? [[s.licence, card.license_number]] : []),
              ...(card.badge ? [[s.badge, card.badge]] : []),
            ].map(([label, value]) => (
              <View key={label} style={{ flexDirection: 'row', gap: space(2) }}>
                <AppText variant="caption" color={k.muted} style={{ width: 92, textTransform: 'uppercase' }}>{label}</AppText>
                <AppText weight="semibold" color={k.text} style={{ flex: 1, flexShrink: 1 }}>{value}</AppText>
              </View>
            ))}
          </View>

          {card.is_active ? (
            <>
              <TextInput value={context} onChangeText={setContext} multiline accessibilityLabel={s.stamp}
                placeholder={`${s.contextLabel}`} placeholderTextColor={k.muted}
                style={{ minHeight: 64, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: k.hc ? '#000000' : k.p.slate, color: k.text, textAlignVertical: 'top', backgroundColor: k.hc ? '#FFFFFF' : k.p.nightNavy }} />
              <KButton k={k} label={s.stampBtn} loading={busy} disabled={busy || context.trim().length < 3} onPress={() => run(true)} />
            </>
          ) : null}
        </View>
      ) : null}
    </KScreen>
  );
}
