/**
 * Backups (reliability-core, M40): schedule and backup catalogue (m40:backup_read) and "take a backup now" (m40:backup_create) for one
 * configured database target with an encryption key reference, the same command as the web (BackupRuns.tsx). Verification and restores
 * need a second person and stay on the web.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '../../src/components';
import { space } from '../../src/theme';
import { KButton, KField, KMessage, KPanel, KScreen, useKit } from '../../src/g7/kit';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { P, useCan } from '../../src/medicuria/permissions';
import { backupCreate, backupList, backupSchedule, KEY_REF } from '../../src/admin/api';
import { failText, Heading, LoadView, Row, useLang, useLoad, when } from '../../src/admin/ui';

const S = {
  en: {
    eyebrow: 'Reliability', title: 'Backups', loading: 'Loading…', empty: 'No backups recorded yet.',
    schedule: (h: number, d: number, next: string) => `Full backup every ${h} h, kept ${d} days. Next due ${next}.`, due: 'A full backup is due now.',
    create: 'Take a backup now', target: 'Database', key: 'Encryption key reference', run: 'Start backup', done: 'Backup taken and recorded.',
    keyHint: 'Lower-case letters, digits, dot, dash or underscore.', size: (mb: string) => `${mb} MB`, expired: 'past retention',
  },
  fr: {
    eyebrow: 'Fiabilité', title: 'Sauvegardes', loading: 'Chargement…', empty: 'Aucune sauvegarde enregistrée.',
    schedule: (h: number, d: number, next: string) => `Sauvegarde complète toutes les ${h} h, conservée ${d} jours. Prochaine : ${next}.`, due: 'Une sauvegarde complète est due.',
    create: 'Sauvegarder maintenant', target: 'Base de données', key: 'Référence de la clé de chiffrement', run: 'Lancer la sauvegarde', done: 'Sauvegarde effectuée et enregistrée.',
    keyHint: 'Minuscules, chiffres, point, tiret ou souligné.', size: (mb: string) => `${mb} Mo`, expired: 'conservation dépassée',
  },
};

export default function AdminBackups() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const canCreate = useCan(P.backupCreate);
  const loadSched = useCallback(() => backupSchedule(), []);
  const loadList = useCallback(() => backupList(0, 25), []);
  const [sched, reloadSched] = useLoad(loadSched, lang);
  const [list, reloadList] = useLoad(loadList, lang, 60_000);
  const [target, setTarget] = useState('');
  const [keyRef, setKeyRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [cmd, setCmd] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function create() {
    const commandId = cmd ?? idempotencyKey();
    setCmd(commandId); setBusy(true); setMsg(null);
    try {
      await backupCreate(target, keyRef.trim(), commandId);
      setCmd(null); setMsg({ ok: true, text: s.done }); reloadList(); reloadSched();
    } catch (e) {
      setMsg({ ok: false, text: failText(e, lang) });
    } finally { setBusy(false); }
  }

  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      <LoadView k={k} state={sched} onRetry={reloadSched} loading={s.loading}>
        {(sc) => (
          <View style={{ gap: space(2) }}>
            <AppText color={k.soft}>{s.schedule(sc.intervalHours, sc.retentionDays, when(sc.nextDueAt))}</AppText>
            {sc.due ? <KMessage k={k} text={s.due} error /> : null}
            {canCreate && sc.targets.length > 0 ? (
              <KPanel k={k} label={s.create}>
                <AppText weight="bold" color={k.text}>{s.create}</AppText>
                <AppText variant="secondary" color={k.soft}>{s.target}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {sc.targets.map((t) => (
                    <KButton key={t} k={k} height={44} kind={target === t ? 'primary' : 'ghost'} label={t} a11yLabel={`${s.target}: ${t}`} onPress={() => { setTarget(t); setCmd(null); }} />
                  ))}
                </View>
                <KField k={k} label={s.key} value={keyRef} onChangeText={(v) => { setKeyRef(v); setCmd(null); }} autoCapitalize="none" autoCorrect={false} maxLength={81} placeholder={s.keyHint} />
                <KButton k={k} label={s.run} onPress={() => void create()} loading={busy} disabled={!target || !KEY_REF.test(keyRef.trim())} height={48} />
                {msg ? <KMessage k={k} text={msg.text} error={!msg.ok} /> : null}
              </KPanel>
            ) : null}
          </View>
        )}
      </LoadView>
      <LoadView k={k} state={list} onRetry={reloadList} loading={s.loading} empty={s.empty} isEmpty={(p) => p.items.length === 0}>
        {(p) => <View style={{ gap: space(2) }}>{p.items.map((b) => (
          <Row key={b.id} k={k} title={`${b.kind} · ${when(b.finishedAt)}`} badge={b.status}
            lines={[b.snapshotId, [b.sizeBytes != null ? s.size((b.sizeBytes / 1048576).toFixed(1)) : null, b.expired ? s.expired : null].filter(Boolean).join(' · ')]} />
        ))}</View>}
      </LoadView>
    </KScreen>
  );
}
