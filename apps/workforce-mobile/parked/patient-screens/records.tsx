import React, { useCallback, useEffect, useState } from 'react';
import { VerifyGate } from '../patient-code/visit/VerifyGate';
import { AccessibilityInfo, Pressable, View, useWindowDimensions } from 'react-native';
import { AppText, Badge, Button, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { useT } from '../patient-code/words/records';
import { getLab, getMedicines, getVisits, LabParameter, LabResult, Medicine, Visit } from '../patient-code/records/api';
import { DCard, ICON, IconTile } from '../patient-code/visit/design';

type Tab = 'lab' | 'medicines' | 'visits';

function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState(false);
  const run = useCallback(async () => {
    setError(false);
    try {
      setData(await load());
    } catch {
      setError(true);
    }
  }, [load]);
  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    run();
  }, [run]);
  return { data, error, run };
}

const date = (iso: string | null, lang: string) => (iso ? new Date(iso).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const dateTime = (iso: string | null, lang: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const loc = lang === 'fr' ? 'fr-FR' : 'en-GB';
  return `${d.toLocaleDateString(loc, { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' })}`;
};

function RecordsInner() {
  const t = useT();
  const { palette, highContrast, language } = useA11y();
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const [tab, setTab] = useState<Tab>('lab');
  const lab = useLoad(getLab);
  const meds = useLoad(getMedicines);
  const visits = useLoad(getVisits);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'lab', label: t.tabLab },
    { id: 'medicines', label: t.tabMedicines },
    { id: 'visits', label: t.tabVisits },
  ];

  function select(id: Tab, label: string) {
    setTab(id);
    AccessibilityInfo.announceForAccessibility(`${label} ${t.tabSelected}`);
  }

  const current = { lab, medicines: meds, visits }[tab];

  return (
    <Screen accessibilityLabel={t.records}>
      <View style={{ gap: space(4), maxWidth: wide ? 960 : undefined, width: '100%', alignSelf: 'center', paddingTop: space(2) }}>
        <AppText variant="display" accessibilityRole="header" style={{ letterSpacing: -0.6 }}>
          {t.records}
        </AppText>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: highContrast ? '#FFF' : palette.silverMist, borderWidth: highContrast ? 2 : 0, borderColor: '#000' }}>
          {tabs.map((x) => {
            const on = x.id === tab;
            return (
              <Pressable
                key={x.id}
                accessibilityRole="tab"
                accessibilityLabel={x.label}
                accessibilityState={{ selected: on }}
                onPress={() => select(x.id, x.label)}
                style={{
                  flex: 1, minHeight: minTarget, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: on ? (highContrast ? '#000' : palette.white) : 'transparent',
                  borderWidth: on && !highContrast ? 1 : 0, borderColor: palette.silverMist,
                }}
              >
                <AppText variant="secondary" weight="semibold" color={on ? (highContrast ? '#FFF' : palette.clinicalNavy) : highContrast ? '#000' : palette.slate} style={{ textDecorationLine: on && highContrast ? 'underline' : 'none' }}>
                  {x.label}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {current.error ? (
          <DCard>
            <AppText>{t.error}</AppText>
            <Button label={t.retry} variant="secondary" onPress={current.run} />
          </DCard>
        ) : current.data === undefined ? (
          <AppText accessibilityLiveRegion="polite">{t.loading}</AppText>
        ) : tab === 'lab' ? (
          <LabList items={lab.data ?? []} wide={wide} lang={language} />
        ) : tab === 'medicines' ? (
          <MedList items={meds.data ?? []} wide={wide} lang={language} />
        ) : (
          <VisitList items={visits.data ?? []} lang={language} />
        )}
      </View>
    </Screen>
  );
}

function Grid({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  return <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: 'wrap', gap: space(3) }}>{children}</View>;
}

function useWord() {
  const t = useT();
  return (p: LabParameter) => ({ normal: t.normal, low: t.low, high: t.high, abnormal: t.abnormal }[p.interpretation]);
}

/** Marker position 0..1 on a bar whose middle half (25%-75%) is the normal range. */
function markerPos(p: LabParameter): number | null {
  if (p.type !== 'numeric' || typeof p.value !== 'number' || (p.low === null && p.high === null)) return null;
  const lo = p.low ?? (p.high as number) * 0.5;
  const hi = p.high ?? lo * 2;
  const span = hi - lo || 1;
  return Math.max(0.02, Math.min(0.98, 0.25 + ((p.value - lo) / span) * 0.5));
}

function ParamRow({ p }: { p: LabParameter }) {
  const t = useT();
  const word = useWord()(p);
  const { palette, highContrast } = useA11y();
  const value = `${p.display}${p.unit ? ' ' + p.unit : ''}`;
  const off = p.interpretation !== 'normal';
  const color = highContrast ? '#000' : off ? palette.warning : palette.techBlue;
  const pos = markerPos(p);
  const spoken = `${p.label}: ${value}. ${word}.${p.range_text ? ` ${t.range} ${p.range_text}${p.unit ? ' ' + p.unit : ''}.` : ''}`;
  return (
    <View accessible accessibilityLabel={spoken} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2), flexWrap: 'wrap' }}>
        <AppText variant="secondary" color={palette.slate} style={{ flexShrink: 1 }}>{p.label}</AppText>
        <AppText variant="secondary" weight="bold" color={color}>{off ? `${value} · ${word}` : value}</AppText>
      </View>
      {pos !== null ? (
        <View importantForAccessibility="no-hide-descendants" style={{ height: 14, justifyContent: 'center' }}>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: palette.silverMist, borderWidth: highContrast ? 1 : 0, borderColor: '#000' }}>
            <View style={{ position: 'absolute', left: '25%', width: '50%', top: 0, bottom: 0, borderRadius: 4, backgroundColor: highContrast ? '#FFF' : palette.iceCyan, borderWidth: highContrast ? 1 : 0, borderColor: '#000' }} />
          </View>
          <View style={{ position: 'absolute', left: `${pos * 100}%`, marginLeft: -7, width: 14, height: 14, borderRadius: 7, backgroundColor: color, borderWidth: 2, borderColor: palette.white }} />
        </View>
      ) : null}
    </View>
  );
}

function LabList({ items, wide, lang }: { items: LabResult[]; wide: boolean; lang: string }) {
  const t = useT();
  const word = useWord();
  const { palette, highContrast } = useA11y();
  if (!items.length) return <AppText>{t.noLab}</AppText>;
  const hasBars = items.some((r) => r.parameters.length > 1);
  return (
    <View style={{ gap: space(3) }}>
      <Grid wide={wide}>
        {items.map((r) => {
          const name = r.test?.name ?? r.order_number ?? '';
          const meta = [dateTime(r.released_at, lang), t.verifiedByLab].filter(Boolean).join(' · ');
          const single = r.parameters.length === 1 ? r.parameters[0] : null;
          const review = r.parameters.filter((p) => p.interpretation !== 'normal').length;
          const badgeBg = highContrast ? '#FFF' : palette.primaryBg;
          return (
            <DCard key={r.id} style={wide ? { width: '48.5%' } : undefined}>
              {single || r.parameters.length === 0 ? (
                <View accessible accessibilityLabel={[name, meta, single && `${single.display}${single.unit ? ' ' + single.unit : ''}. ${word(single)}`].filter(Boolean).join('. ')} style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                  <IconTile d={ICON.flask} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText weight="semibold">{name}</AppText>
                    <AppText variant="secondary" color={palette.slate}>{meta}</AppText>
                  </View>
                  {single ? (
                    <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: single.interpretation === 'normal' ? badgeBg : highContrast ? '#FFF' : palette.warningBg, borderWidth: highContrast ? 1 : 0, borderColor: '#000' }}>
                      <AppText variant="caption" weight="bold" color={highContrast ? '#000' : single.interpretation === 'normal' ? palette.techBlue : palette.warning}>
                        {`${single.display}${single.unit ? ' ' + single.unit : ''}${single.interpretation !== 'normal' ? ` · ${word(single)}` : ''}`}
                      </AppText>
                    </View>
                  ) : null}
                </View>
              ) : (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2), flexWrap: 'wrap' }}>
                    <View style={{ flexShrink: 1, gap: 2 }}>
                      <AppText weight="semibold" accessibilityRole="header">{name}</AppText>
                      <AppText variant="secondary" color={palette.slate}>{meta}</AppText>
                    </View>
                    <View style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: badgeBg, borderWidth: highContrast ? 1 : 0, borderColor: '#000' }}>
                      <AppText variant="caption" weight="bold" color={highContrast ? '#000' : palette.clinicalNavy}>{review > 0 ? t.toReview(review) : t.normal}</AppText>
                    </View>
                  </View>
                  <View style={{ gap: 14 }}>
                    {r.parameters.map((p) => <ParamRow key={p.key} p={p} />)}
                  </View>
                </>
              )}
              {r.is_critical ? <Badge tone="danger" label={t.critical} /> : null}
              {r.comment ? <AppText variant="secondary">{r.comment}</AppText> : null}
            </DCard>
          );
        })}
      </Grid>
      {hasBars ? <AppText variant="secondary" color={palette.slate}>{t.bandNote}</AppText> : null}
    </View>
  );
}

function MedList({ items, wide, lang }: { items: Medicine[]; wide: boolean; lang: string }) {
  const t = useT();
  const { palette, highContrast } = useA11y();
  if (!items.length) return <AppText>{t.noMedicines}</AppText>;
  return (
    <Grid wide={wide}>
      {items.flatMap((rx) =>
        rx.items.map((m, i) => {
          const left = m.days_left === null ? null : m.days_left > 0 ? t.daysLeft(m.days_left) : t.finished;
          return (
            <DCard key={`${rx.number}-${i}`} style={wide ? { width: '48.5%' } : undefined}>
              <View accessible accessibilityLabel={[m.name, m.directions, m.instructions, left, t.status(rx.status), rx.prescriber].filter(Boolean).join('. ')} style={{ gap: space(2) }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                  <IconTile d={ICON.pill} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText weight="semibold">{m.name}</AppText>
                    <AppText variant="secondary" color={palette.slate}>{m.directions}</AppText>
                  </View>
                  {left ? <AppText variant="caption" weight="bold" color={highContrast ? '#000' : m.days_left ? palette.techBlue : palette.slate}>{left}</AppText> : null}
                </View>
                {m.instructions ? <AppText variant="secondary">{m.instructions}</AppText> : null}
                <AppText variant="caption" color={palette.slate}>
                  {[t.status(rx.status), rx.prescriber, date(rx.signed_at, lang)].filter(Boolean).join(' · ')}
                </AppText>
              </View>
            </DCard>
          );
        }),
      )}
    </Grid>
  );
}

function VisitList({ items, lang }: { items: Visit[]; lang: string }) {
  const t = useT();
  const { palette } = useA11y();
  if (!items.length) return <AppText>{t.noVisits}</AppText>;
  return (
    <View style={{ gap: space(3) }}>
      {items.map((v) => (
        <DCard key={v.id}>
          <View accessible accessibilityLabel={[date(v.date, lang), v.department, `${t.ticket} ${v.ticket.split('').join(' ')}`, v.doctor && `${t.doctor} ${v.doctor}`, t.status(v.status), v.chief_complaint].filter(Boolean).join('. ')} style={{ gap: space(1) }}>
            <AppText color={palette.slate}>
              {[date(v.date, lang), v.department, v.doctor, t.status(v.status)].filter(Boolean).join(' · ')}
            </AppText>
            {v.chief_complaint ? <AppText variant="secondary">{v.chief_complaint}</AppText> : null}
            <AppText variant="caption" color={palette.slate}>{`${t.ticket} ${v.ticket}`}</AppText>
          </View>
        </DCard>
      ))}
    </View>
  );
}

export default function Records() {
  return <VerifyGate><RecordsInner /></VerifyGate>;
}
