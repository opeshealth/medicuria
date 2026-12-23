/** List rows, filters, record facts, choices and notes of the drawn pages (.list .item, .pill, .chips, .search in drawing 22). */
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { AppText, Icon, Screen } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { useCloseOnLock } from '../shell/locked';
import { minTarget, space } from '../theme';
import type { IconName } from '../components/Icon';
import { flagOf } from './icons';
import { FLAG } from './look';
import { tr } from './spec';
import { errorWords } from './useLoad';
import { Card, PageHead, R, Vb } from './ui';
import type { Figure, Option, Tone, WireRow } from './wire/types';
import { fold } from './wire/util';

export function Pill({ label, tone = 'plain', large }: { label: string; tone?: Tone; /** Outside a list row: 13px. */ large?: boolean }) {
  const { palette } = useA11y();
  const [bg, fg] = {
    ok: [palette.successBg, palette.success], warn: [palette.warningBg, palette.warning],
    bad: [palette.dangerBg, palette.danger], info: [palette.primaryBg, palette.techBlue], plain: [palette.glacier, palette.slate],
  }[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 3, maxWidth: '100%' }}>
      <AppText weight="bold" color={fg} style={{ fontSize: large ? 13 : 12, lineHeight: large ? 20 : 18, textAlign: 'right' }}>{label}</AppText>
    </View>
  );
}

/** One line of a list (.item): what needs action is tinted all round, and the words of the next step stand under the state. */
export function RecordRow({ row, selected, go, icon, onPress }: { row: WireRow; selected?: boolean; go?: string; icon?: IconName; onPress: () => void }) {
  const { palette, language, highContrast } = useA11y();
  const status = row.status ? tr(row.status.label, language) : '';
  // Coloured by its words, as drawn; a state the service marks as a danger is red whatever its words.
  const tone = row.status?.tone === 'bad' ? 'bad' : flagOf([row.title, row.sub, status].filter(Boolean).join(' '));
  const [tint, line] = tone === 'bad' ? [FLAG.bad, palette.danger] : tone === 'warn' ? [FLAG.warn, palette.warning] : [palette.white, palette.silverMist];
  const said = row.sub ? flagOf(row.sub) : null;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={[row.title, row.sub, status, go].filter(Boolean).join(', ')} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingHorizontal: 14, paddingVertical: 12, borderWidth: highContrast || selected ? 2 : 1, borderRadius: R.bar,
        borderColor: highContrast ? palette.ink : selected ? palette.techBlue : line, backgroundColor: pressed || selected ? palette.primaryBg : tint })}>
      {icon ? <Icon name={icon} size={22} color={palette.clinicalNavy} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText weight="semibold" color={palette.nightNavy}>{row.title}</AppText>
        {row.sub ? <AppText variant="secondary" weight={said ? 'bold' : 'regular'} color={said === 'bad' ? palette.danger : said === 'warn' ? palette.warning : palette.slate}>{row.sub}</AppText> : null}
      </View>
      <View style={{ maxWidth: '45%', alignItems: 'flex-end', gap: 6 }}>
        {status ? <Pill label={status} tone={row.status?.tone} /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {go ? <AppText weight="semibold" color={palette.clinicalNavy} style={{ fontSize: 13, lineHeight: 20, textAlign: 'right', flexShrink: 1 }}>{go}</AppText> : null}
          <Icon name="chevronRight" size={14} color={palette.clinicalNavy} />
        </View>
      </View>
    </Pressable>
  );
}

export function Chips({ items, value, onChange }: { items: { key: string; label: string; count?: number }[]; value: string; onChange: (k: string) => void }) {
  const { palette } = useA11y();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" style={{ flexGrow: 0, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.silverMist, borderRadius: R.bar }} contentContainerStyle={{ gap: 4, padding: 3 }}>
      {items.map((x) => {
        const on = x.key === value;
        const text = x.count == null ? x.label : `${x.label} · ${x.count}`;
        return (
          <Pressable key={x.key} accessibilityRole="tab" accessibilityLabel={text} accessibilityState={{ selected: on }} onPress={() => onChange(x.key)} hitSlop={{ top: 4, bottom: 4 }}
            style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderRadius: R.field, backgroundColor: on ? palette.clinicalNavy : palette.white }}>
            <AppText weight="semibold" style={{ fontSize: 11, lineHeight: 17 }} color={on ? palette.white : palette.slate}>{text}</AppText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SearchBox({ value, onChange, label, onSubmit }: { value: string; onChange: (v: string) => void; label: string; onSubmit?: () => void }) {
  const { palette, textScale } = useA11y();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.silverMist, borderRadius: R.card, minHeight: minTarget, paddingHorizontal: 14 }}>
      <Icon name="search" size={18} color={palette.slate} />
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={palette.slate} value={value} onChangeText={onChange} onSubmitEditing={onSubmit} returnKeyType="search" autoCorrect={false} autoCapitalize="none"
        style={{ flex: 1, minWidth: 0, minHeight: minTarget, fontSize: 16 * textScale, color: palette.nightNavy }} />
    </View>
  );
}

/** The value of a fact, red or amber when its words tell of a danger or of care needed. */
function FactValue({ value }: { value: string }) {
  const { palette } = useA11y();
  const said = flagOf(value);
  return <AppText weight={said ? 'bold' : 'regular'} color={said === 'bad' ? palette.danger : said === 'warn' ? palette.warning : palette.slate} style={{ flex: 1, fontSize: 13, lineHeight: 20, textAlign: 'right' }}>{value}</AppText>;
}

/** Label and value lines of an opened record; empty ones are left out. */
export function Facts({ facts }: { facts: NonNullable<WireRow['facts']> }) {
  const { palette, language } = useA11y();
  const kept = facts.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '');
  if (!kept.length) return null;
  return (
    <View style={{ gap: space(2) }}>
      {kept.map(([l, v], i) => (
        <View key={i} accessible accessibilityLabel={`${tr(l, language)}: ${tr(String(v), language)}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(3), minHeight: 52, paddingHorizontal: 14, paddingVertical: space(2), backgroundColor: palette.white, borderWidth: 1, borderColor: palette.silverMist, borderRadius: R.bar }}>
          <AppText color={palette.nightNavy} style={{ fontSize: 15, flexBasis: '42%', flexShrink: 0 }}>{tr(l, language)}</AppText>
          <FactValue value={tr(String(v), language)} />
        </View>
      ))}
    </View>
  );
}

export function Figures({ items }: { items: Figure[] }) {
  const { palette, language } = useA11y();
  if (!items.length) return null;
  const tone = { ok: palette.success, warn: palette.warning, bad: palette.danger, info: palette.techBlue, plain: palette.nightNavy };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {items.map((f, i) => (
        <View key={i} accessible accessibilityLabel={`${tr(f.label, language)}: ${f.value}`} style={{ flexGrow: 1, flexBasis: 140, backgroundColor: palette.white, borderWidth: 1, borderColor: palette.silverMist, borderRadius: R.card, padding: space(3) }}>
          <AppText variant="caption" weight="regular" color={palette.slate}>{tr(f.label, language)}</AppText>
          <AppText weight="bold" color={tone[f.tone ?? 'plain']} style={{ fontSize: 22, fontVariant: ['tabular-nums'] }}>{f.value}</AppText>
        </View>
      ))}
    </View>
  );
}

/** A coloured line of words: what happened, or what to do. Colour is never the only sign: each has its icon. */
export function Note({ tone, text, children }: { tone: Exclude<Tone, 'plain'>; text: string; children?: React.ReactNode }) {
  const { palette } = useA11y();
  const [bg, fg, icon] = { ok: [palette.successBg, palette.success, 'tick'], warn: [palette.warningBg, palette.warning, 'alert'], bad: [palette.dangerBg, palette.danger, 'alert'], info: [palette.primaryBg, palette.techBlue, 'info'] }[tone] as [string, string, 'tick' | 'alert' | 'info'];
  return (
    <View accessibilityRole={tone === 'info' ? 'text' : 'alert'} accessibilityLiveRegion="polite" style={{ gap: space(3), backgroundColor: bg, borderColor: fg, borderWidth: 1, borderRadius: R.field, padding: space(3) }}>
      <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'flex-start' }}>
        <Icon name={icon} size={18} color={fg} />
        <AppText variant="secondary" weight="semibold" color={fg} style={{ flex: 1 }}>{text}</AppText>
      </View>
      {children}
    </View>
  );
}

/** One answer out of several: buttons for a short list, a page with a search for a long one. */
export function Choice({ options, find, value, onChange, label, labelledBy, frozen }: { options: Option[]; find?: (text: string) => Promise<Option[]>; value: string; onChange: (v: string) => void; label: string; labelledBy?: string; /** the entry was sent and waits for its answer: its choice stays exactly as it was */ frozen?: boolean }) {
  const { palette, language } = useA11y();
  const fr = language === 'fr';
  const [open, setOpen] = useState(false);
  useCloseOnLock(() => setOpen(false));
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Option[]>([]);
  const [far, setFar] = useState<{ busy: boolean; said: string | null }>({ busy: false, said: null });
  const known = [...options, ...found.filter((f) => !options.some((o) => o.value === f.value))];
  // A choice that is no longer in the list (an old draft, a patient found by search) is asked again: never sent unseen.
  const lost = !!value && !known.some((o) => o.value === value);
  useEffect(() => { if (lost && !frozen) onChange(''); }, [lost, frozen]); // eslint-disable-line react-hooks/exhaustive-deps
  const lookFurther = async () => {
    if (!find || far.busy) return;
    setFar({ busy: true, said: null });
    try {
      const more = await find(q.trim());
      setFound((o) => [...more, ...o.filter((x) => !more.some((m) => m.value === x.value))]);
      setLast(more.map((m) => m.value));
      setFar({ busy: false, said: more.length ? null : fr ? 'Aucun patient trouvé dans tout le registre.' : 'Nobody found in the whole registry.' });
    } catch (e) { setFar({ busy: false, said: errorWords(e, fr) }); }
  };
  const [last, setLast] = useState<string[]>([]);
  if (options.length <= 8 && !find) {
    return (
      <View accessibilityRole="radiogroup" accessibilityLabel={label} accessibilityLabelledBy={labelledBy} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {options.map((o) => {
          const on = value === o.value;
          return (
            <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={o.label} onPress={() => onChange(on ? '' : o.value)}
              style={{ minHeight: minTarget, maxWidth: '100%', justifyContent: 'center', paddingHorizontal: space(3), borderRadius: R.field, borderWidth: 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white }}>
              <AppText weight={on ? 'semibold' : 'regular'} style={{ fontSize: 15 }} color={on ? palette.techBlue : palette.nightNavy}>{o.label}</AppText>
            </Pressable>
          );
        })}
      </View>
    );
  }
  const picked = known.find((o) => o.value === value) ?? (lost && frozen ? { value, label: fr ? 'Choix envoyé, gardé tel quel' : 'The choice that was sent, kept as it was' } : undefined);
  const hits = known.filter((o) => last.includes(o.value) || fold(o.label).includes(fold(q.trim())));
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${picked?.label ?? (fr ? 'à choisir' : 'to choose')}`} onPress={() => { setQ(''); setLast([]); setOpen(true); }}
        style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), borderRadius: R.field, borderWidth: 1, borderColor: picked ? palette.techBlue : palette.silverMist, backgroundColor: palette.white }}>
        <AppText style={{ flex: 1, fontSize: 16 }} color={picked ? palette.nightNavy : palette.slate}>{picked?.label ?? (fr ? 'Choisir' : 'Choose')}</AppText>
        <Icon name="chevronRight" size={18} color={palette.slate} />
      </Pressable>
      <Modal visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Screen scroll={false}>
          <PageHead icon="list" title={label} />
          <SearchBox value={q} onChange={(v) => { setQ(v); setLast([]); setFar({ busy: false, said: null }); }} label={find ? (fr ? 'Nom, n° de dossier, téléphone ou date de naissance' : 'Name, record number, phone or date of birth') : fr ? 'Rechercher' : 'Search'} />
          {find && q.trim().length >= 2 ? <Vb label={far.busy ? (fr ? 'Recherche…' : 'Searching…') : fr ? 'Chercher partout' : 'Search everywhere'} say={fr ? 'Chercher dans tout le registre' : 'Search the whole registry'} icon="search" onPress={() => { void lookFurther(); }} /> : null}
          {far.said ? <Note tone="info" text={far.said} /> : null}
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ gap: space(2) }}>
            {hits.slice(0, 100).map((o) => (
              <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: o.value === value }} onPress={() => { onChange(o.value); setOpen(false); }}
                style={{ minHeight: minTarget, justifyContent: 'center', padding: space(3), backgroundColor: o.value === value ? palette.primaryBg : palette.white, borderWidth: 1, borderColor: palette.silverMist, borderRadius: R.bar }}>
                <AppText color={palette.nightNavy}>{o.label}</AppText>
              </Pressable>
            ))}
            {!hits.length ? <AppText color={palette.slate}>{fr ? 'Aucun résultat.' : 'Nothing found.'}</AppText> : null}
            {hits.length > 100 ? <AppText color={palette.slate}>{fr ? `${hits.length} résultats. Précisez la recherche.` : `${hits.length} results. Type more to narrow them.`}</AppText> : null}
          </ScrollView>
          <Vb label={fr ? 'Fermer' : 'Close'} icon="close" onPress={() => setOpen(false)} />
        </Screen>
      </Modal>
    </>
  );
}
export { Card };
