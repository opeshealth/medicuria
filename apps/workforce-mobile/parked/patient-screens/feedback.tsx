import React, { useEffect, useState } from 'react';
import { VerifyGate } from '../patient-code/booking/VerifyGate';
import { useT as useGateT , useT } from '../patient-code/words/records';
import { Pressable, Switch, TextInput, View, useWindowDimensions } from 'react-native';
import { AppText, Button, Card, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { fonts, minTarget, space, type as typeScale } from '../../src/theme';
import { ComplaintCategory, getOpenSurveys, raise, submitSurvey, Survey } from '../patient-code/records/api';
import { useAnnounce } from '../patient-code/shared/hooks';
import { Icon } from '../patient-code/booking/icons';

const TAGS: ComplaintCategory[] = ['waiting_time', 'staff_attitude', 'clinical_care', 'facilities', 'billing', 'privacy', 'medication', 'other'];

function FeedbackInner() {
  const t = useT();
  const { palette, highContrast, textScale } = useA11y();
  const announce = useAnnounce();
  const { width } = useWindowDimensions();
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<ComplaintCategory[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [formal, setFormal] = useState(false);
  const [category, setCategory] = useState<ComplaintCategory>('other');
  const [subject, setSubject] = useState('');
  const [details, setDetails] = useState('');
  const [anonymous, setAnonymous] = useState(false);

  useEffect(() => {
    getOpenSurveys().then((s) => setSurvey(s[0] ?? null)).catch(() => setSurvey(null));
  }, []);

  const input = {
    minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.silverMist, borderRadius: 14,
    padding: space(3), fontFamily: fonts.regular, fontSize: typeScale.body * textScale, color: palette.nightNavy, backgroundColor: palette.white,
  } as const;

  function say(text: string) {
    setMsg(text);
    announce(text, 'tap');
  }

  async function send() {
    if (stars < 1) return say(t.pickStars);
    setBusy(true);
    const tagText = tags.map((x) => t.tags[x]).join(', ');
    const text = [tagText, comment.trim()].filter(Boolean).join(' — ');
    try {
      if (survey) {
        await submitSurvey(survey.id, stars, text);
        setSurvey(null);
      } else {
        await raise({
          kind: stars >= 4 ? 'compliment' : 'suggestion',
          category: tags[0] ?? 'other',
          subject: `${t.star(stars)} ${t.ofFive}`,
          description: text || t.star(stars),
        });
      }
      setStars(0);
      setTags([]);
      setComment('');
      say(t.thanks);
    } catch {
      say(t.error);
    } finally {
      setBusy(false);
    }
  }

  async function sendComplaint() {
    if (!subject.trim() || !details.trim()) return say(t.needDetails);
    setBusy(true);
    try {
      await raise({ kind: 'complaint', category, subject: subject.trim(), description: details.trim(), anonymous });
      setFormal(false);
      setSubject('');
      setDetails('');
      say(t.complaintSent);
    } catch {
      say(t.error);
    } finally {
      setBusy(false);
    }
  }

  function Chip({ id, on, onPress }: { id: ComplaintCategory; on: boolean; onPress: () => void }) {
    return (
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={t.tags[id]}
        accessibilityState={{ checked: on }}
        onPress={onPress}
        style={{
          minHeight: minTarget, paddingHorizontal: 14, borderRadius: 24, justifyContent: 'center',
          backgroundColor: on && !highContrast ? palette.primaryBg : palette.white, borderWidth: on && highContrast ? 3 : 1.5,
          borderColor: highContrast ? '#000' : on ? palette.techBlue : palette.silverMist,
        }}
      >
        <AppText weight="semibold" color={highContrast ? '#000' : on ? palette.techBlue : palette.clinicalNavy} style={{ fontSize: 15 * textScale, lineHeight: 20 * textScale }}>
          {on ? '✓ ' : ''}
          {t.tags[id]}
        </AppText>
      </Pressable>
    );
  }

  const border = highContrast ? '#000' : palette.silverMist;

  return (
    <Screen accessibilityLabel={t.feedback} style={{ paddingHorizontal: space(5) }}>
      <Watermark opacity={0.05} size={280} />
      <View style={{ gap: space(4), maxWidth: width >= 768 ? 720 : undefined, width: '100%', alignSelf: 'center' }}>
        {msg ? (
          <Card accessibilityLiveRegion="polite">
            <AppText weight="semibold">{msg}</AppText>
          </Card>
        ) : null}

        {!formal ? (
          <>
            <View style={{ gap: space(3) }}>
              <AppText variant="title" accessibilityRole="header" style={{ fontSize: 26 * textScale, lineHeight: 32 * textScale, letterSpacing: -0.5 }}>
                {t.howWas}
              </AppText>
              {survey?.department ? <AppText color={palette.slate}>{survey.department.name}</AppText> : null}
            </View>
            <View accessibilityRole="radiogroup" accessibilityLabel={t.rating} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(1) }}>
              {[1, 2, 3, 4, 5].map((n) => {
                const lit = n <= stars;
                const c = highContrast ? '#000' : lit ? palette.techBlue : palette.softSteel;
                return (
                  <Pressable
                    key={n}
                    accessibilityRole="radio"
                    accessibilityLabel={`${t.star(n)} ${t.ofFive}`}
                    accessibilityState={{ checked: stars === n }}
                    onPress={() => setStars(n)}
                    style={{ flex: 1, maxWidth: 58, aspectRatio: 1, minHeight: 48, borderRadius: 16, borderWidth: highContrast && stars === n ? 3 : 1, borderColor: border, backgroundColor: palette.white, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name="star" size={35} color={c} width={1.6} fill={lit ? c : 'none'} />
                  </Pressable>
                );
              })}
            </View>
            <AppText variant="secondary">{stars ? `${t.star(stars)} ${t.ofFive}` : t.pickStars}</AppText>

            <View accessibilityLabel={t.whatStood} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {TAGS.map((id) => (
                <Chip key={id} id={id} on={tags.includes(id)} onPress={() => setTags((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))} />
              ))}
            </View>

            <View style={{ gap: 6 }}>
              <AppText variant="secondary" weight="semibold" color={palette.nightNavy} nativeID="g3-comment">
                {t.tellMore}
              </AppText>
              <TextInput
                accessibilityLabel={t.tellMore}
                accessibilityLabelledBy="g3-comment"
                placeholder={t.commentPh}
                placeholderTextColor={palette.steelGrey}
                value={comment}
                onChangeText={setComment}
                multiline
                maxLength={2000}
                style={[input, { minHeight: 120, textAlignVertical: 'top' }]}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.formal}
              onPress={() => { setFormal(true); setMsg(null); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, minHeight: minTarget, borderRadius: 16, backgroundColor: palette.white, borderWidth: highContrast ? 2 : 1, borderColor: border }}
            >
              <Icon name="warning" size={20} color={highContrast ? '#000' : palette.danger} />
              <AppText weight="semibold" color={highContrast ? '#000' : palette.clinicalNavy} style={{ flex: 1 }}>{t.formal}</AppText>
              <Icon name="chevron" size={18} color={highContrast ? '#000' : palette.slate} width={2} />
            </Pressable>

            <Button label={t.send} loading={busy} onPress={send} style={{ minHeight: 56, borderRadius: 16 }} />
          </>
        ) : (
          <Card>
            <AppText variant="headline" accessibilityRole="header">
              {t.formalTitle}
            </AppText>
            <AppText variant="secondary">{t.formalHint}</AppText>
            <AppText weight="semibold">{t.category}</AppText>
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {TAGS.map((id) => (
                <Chip key={id} id={id} on={category === id} onPress={() => setCategory(id)} />
              ))}
            </View>
            <AppText weight="semibold">{t.subject}</AppText>
            <TextInput accessibilityLabel={t.subject} value={subject} onChangeText={setSubject} maxLength={160} style={input} />
            <AppText weight="semibold">{t.details}</AppText>
            <TextInput accessibilityLabel={t.details} value={details} onChangeText={setDetails} multiline maxLength={5000} style={[input, { minHeight: 140, textAlignVertical: 'top' }]} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: minTarget }}>
              <AppText>{t.anonymous}</AppText>
              <Switch accessibilityLabel={t.anonymous} value={anonymous} onValueChange={setAnonymous} trackColor={{ true: palette.techBlue, false: palette.softSteel }} />
            </View>
            <Button label={t.submitComplaint} loading={busy} onPress={sendComplaint} />
            <Button label={t.cancel} variant="secondary" onPress={() => setFormal(false)} />
          </Card>
        )}
      </View>
    </Screen>
  );
}

/** Private: asks for the SMS phone check in place (never the first screen of the app). */
export default function Feedback() {
  const g = useGateT();
  return (
    <VerifyGate title={g.gateTitle} body={g.gateFeedback} verify={g.gateVerify} checkIn={g.gateCheckIn}>
      <FeedbackInner />
    </VerifyGate>
  );
}
