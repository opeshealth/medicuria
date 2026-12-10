import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { useAnnounce } from '../../src/g4/ui';
import { useT } from '../../src/i18n/g9';

type Section = { code: string; title: string; questions_available: number; certified: boolean; score: number | null; issued_at: string | null; verification_code: string | null };
type Cert = { section: string; title: string; score: number; verification_code: string; issued_at: string; expires_at: string | null };

const api = (path: string, init?: RequestInit) => fetch(`${process.env.EXPO_PUBLIC_API_URL || 'https://triage.opesware.com/api/v1'}${path}`, init);

const S = {
  en: { noCerts: 'No certifications available yet.', loading: 'Loading…', earnedMsg: 'Earn section badges, then the general Medicuria Certified badge.', exam: 'exam', questionsToPass: 'questions · 80% to pass', issued: 'Issued', code: 'Code:', locked: 'Locked', questionsAvailable: 'questions available', myCerts: 'My certifications', scoreLine: 'Score', of: 'of', correct: 'correct', passMark: 'pass mark' },
  fr: { noCerts: 'Aucune certification disponible.', loading: 'Chargement…', earnedMsg: 'Obtenez les badges de section, puis le badge général Medicuria Certifié.', exam: 'examen', questionsToPass: 'questions · 80% pour réussir', issued: 'Délivré', code: 'Code :', locked: 'Verrouillé', questionsAvailable: 'questions disponibles', myCerts: 'Mes certifications', scoreLine: 'Score', of: 'sur', correct: 'correct', passMark: 'seuil' },
};

export default function Certifications() {
  const t = useT();
  const router = useRouter();
  const { palette, language, highContrast, textScale, haptic } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const wide = useWindowDimensions().width >= 768;
  const announce = useAnnounce();
  const [sections, setSections] = useState<Section[]>([]);
  const [certs, setCerts] = useState<Cert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exam, setExam] = useState<{ section: string; title: string; questions: { id: number; question: string; options: string[] }[] } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ score: number; passed: boolean; pass_mark: number; correct: number; total: number; certification: { title: string; verification_code: string; issued_at: string } | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const getToken = async () => {
    const { getToken: gt } = await import('../../src/api/client');
    return gt();
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const tok = await getToken();
      const r = await api('/me/certifications', { headers: { Authorization: `Bearer ${tok}` } });
      const j = await r.json();
      setSections(j?.data?.sections ?? []);
      setCerts(j?.data?.certifications ?? []);
      setError(null);
    } catch {
      setError(t.loadError);
    } finally {
      setLoading(false);
    }
  }, [t.loadError]);

// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function startExam(section: string) {
    setBusy(true);
    setError(null);
    try {
      const tok = await getToken();
      const r = await api(`/me/certifications/${section}/exam`, { headers: { Authorization: `Bearer ${tok}` } });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error?.message ?? t.loadError);
      setExam({ section, title: j.data.title, questions: j.data.questions });
      setAnswers({});
      setResult(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitExam() {
    if (!exam) return;
    setBusy(true);
    try {
      const tok = await getToken();
      const r = await api(`/me/certifications/${exam.section}/exam`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ answers }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error?.message ?? t.loadError);
      setResult(j.data);
      announce(j.data.passed ? 'Passed!' : 'Try again.');
      if (j.data.passed) load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const earned = certs.length;
  const total = sections.filter((s) => s.code !== 'general').length;

  return (
    <Screen padded={false} style={{ gap: 0 }}>
      <Watermark />
      <View style={{ padding: space(5), gap: space(2) }}>
        <AppText variant="caption" weight="semibold" color={palette.iceCyan} style={{ letterSpacing: 1, textTransform: 'uppercase' }}>OPES Health Systems</AppText>
        <AppText variant="title" accessibilityRole="header" color={palette.glacier} style={{ fontSize: 26 * textScale }}>{t.certTitle}</AppText>
        <AppText variant="secondary" color={palette.softSteel}>{s.earnedMsg} {earned} {t.certOf} {total} {t.certSectionsComplete}.</AppText>
      </View>

      <View style={{ padding: space(4), paddingBottom: space(8), gap: space(3), width: '100%', maxWidth: wide ? 860 : undefined, alignSelf: 'center' }}>
        {error ? <AppText color={palette.danger} accessibilityRole="alert">{error}</AppText> : null}

        {exam && !result ? (
          <View style={{ gap: space(3) }}>
            <AppText variant="headline" accessibilityRole="header">{exam.title} — {s.exam}</AppText>
            <AppText variant="secondary" color={palette.slate}>{exam.questions.length} {s.questionsToPass}</AppText>
            {exam.questions.map((q, i) => (
              <View key={q.id} style={{ borderWidth: 1, borderColor: palette.silverMist, borderRadius: 16, padding: space(3), gap: space(2), backgroundColor: palette.white }}>
                <AppText weight="semibold">{i + 1}. {q.question}</AppText>
                {q.options.map((opt, oi) => (
                  <Pressable key={oi} accessibilityRole="radio" accessibilityLabel={opt} accessibilityState={{ selected: answers[String(q.id)] === String(oi) }}
                    onPress={() => { haptic('tap'); setAnswers((a) => ({ ...a, [String(q.id)]: String(oi) })); }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(2), borderRadius: 10, backgroundColor: answers[String(q.id)] === String(oi) ? palette.primaryBg : palette.white, borderWidth: 1, borderColor: answers[String(q.id)] === String(oi) ? palette.techBlue : palette.silverMist }}>
                    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: answers[String(q.id)] === String(oi) ? palette.techBlue : palette.steelGrey, alignItems: 'center', justifyContent: 'center' }}>
                      {answers[String(q.id)] === String(oi) ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: palette.techBlue }} /> : null}
                    </View>
                    <AppText style={{ flex: 1 }}>{opt}</AppText>
                  </Pressable>
                ))}
              </View>
            ))}
            <Button size="large" label={t.certSubmit} onPress={submitExam} loading={busy} disabled={Object.keys(answers).length < exam.questions.length} />
            <Button variant="secondary" label={t.certCancel} onPress={() => { setExam(null); setResult(null); }} />
          </View>
        ) : result ? (
          <View style={{ gap: space(3), alignItems: 'center' }}>
            <AppText variant="title" accessibilityRole="header" style={{ fontSize: 48 * textScale, color: result.passed ? '#15803d' : palette.danger }}>{result.score}%</AppText>
            <AppText weight="bold" color={result.passed ? '#15803d' : palette.danger}>{result.passed ? t.certPassed : t.certNotPassed}</AppText>
            <AppText variant="secondary" color={palette.slate}>{result.correct} {t.certOf} {result.total} {t.certCorrect} · {t.certPassMark} {result.pass_mark}%</AppText>
            {result.certification ? (
              <View style={{ borderWidth: 2, borderColor: palette.techBlue, borderRadius: 16, padding: space(4), gap: space(2), backgroundColor: palette.white, width: '100%' }}>
                <AppText weight="bold" accessibilityRole="header" color={palette.clinicalNavy}>{result.certification.title}</AppText>
                <AppText variant="secondary" color={palette.slate}>{s.issued} {new Date(result.certification.issued_at).toLocaleDateString()}</AppText>
                <AppText variant="caption" color={palette.slate}>{s.code} {result.certification.verification_code}</AppText>
              </View>
            ) : null}
            <Button variant="secondary" label={t.certBack} onPress={() => { setExam(null); setResult(null); load(); }} />
          </View>
        ) : loading ? (
          <AppText variant="secondary" color={palette.slate}>{t.loading}</AppText>
        ) : sections.length === 0 ? (
          <AppText variant="secondary" color={palette.slate}>{t.certNoCerts}</AppText>
        ) : (
          <>
            {sections.map((sec) => (
              <View key={sec.code} style={{ borderWidth: 1, borderColor: palette.silverMist, borderRadius: 16, padding: space(4), gap: space(2), backgroundColor: palette.white }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText weight="bold" accessibilityRole="header" color={palette.clinicalNavy}>{sec.title}</AppText>
                  {sec.certified ? <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: '#dcfce7' }}><AppText variant="caption" weight="bold" color="#15803d">{t.certCertified} · {sec.score}%</AppText></View> : sec.code === 'general' ? <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: '#e2e8f0' }}><AppText variant="caption" weight="bold" color="#526174">{s.locked}</AppText></View> : null}
                </View>
                {sec.certified && sec.verification_code ? <AppText variant="caption" color={palette.slate}>{sec.code} {sec.verification_code}</AppText> : null}
                <AppText variant="secondary" color={palette.slate}>{sec.questions_available} {s.questionsAvailable}</AppText>
                {!sec.certified && sec.questions_available >= 5 ? (
                  <Button label={t.certStart} onPress={() => startExam(sec.code)} loading={busy} disabled={busy} />
                ) : null}
                {sec.certified ? <Button variant="secondary" label={t.certRetake} onPress={() => startExam(sec.code)} loading={busy} disabled={busy} /> : null}
              </View>
            ))}
            {certs.length > 0 ? (
              <View style={{ gap: space(2), marginTop: space(3) }}>
                <AppText variant="caption" weight="bold" color={palette.slate} accessibilityRole="header">{s.myCerts}</AppText>
                {certs.map((c) => (
                  <View key={c.verification_code} style={{ borderWidth: 1, borderColor: palette.silverMist, borderRadius: 12, padding: space(3), gap: space(1), backgroundColor: palette.white }}>
                    <AppText weight="semibold" color={palette.clinicalNavy}>{c.title}</AppText>
                    <AppText variant="caption" color={palette.slate}>{s.scoreLine} {c.score}% · {s.issued} {new Date(c.issued_at).toLocaleDateString()} · {s.code} {c.verification_code}</AppText>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        )}
      </View>
    </Screen>
  );
}
