/**
 * Document viewer (drawing 22, .dview): the paper preview is the default and is what prints; Zoom enlarges the sheet;
 * Mobile view switches to a readable phone layout and back; Print opens the device's own print page; Share gives a PDF.
 * The letterhead comes from the hospital's settings and the content from its service. Never sample figures.
 */
import React, { useState } from 'react';
import { Image, Platform, ScrollView, View } from 'react-native';
import * as PrintModule from 'expo-print';
import { SvgXml } from 'react-native-svg';
import * as Sharing from 'expo-sharing';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { useSession } from '../shell/session';
import { space } from '../theme';
import { useHospitalIdentity } from '../hospital/identity';
import { useLayout } from './layout';
import { Facts, Note } from './parts';
import { documentHtml, paperOf, type Paper } from './printHtml';
import { qrSvg } from './qr';
import { ButtonGrid, R } from './ui';
import { showDateTime } from './wire/util';

const PAPER_WIDTH: Record<string, number> = { A4: 595, A5: 420, '80 mm': 227, Label: 283 };

/** A browser prints the page it shows, so the paper is printed from a frame of its own. */
function printInBrowser(html: string): Promise<void> {
  return new Promise((done, failed) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    frame.onload = () => {
      const w = frame.contentWindow;
      if (!w) { frame.remove(); failed(new Error('no frame')); return; }
      w.onafterprint = () => frame.remove();
      try { w.focus(); w.print(); done(); } catch (e) { frame.remove(); failed(e); }
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

/** Shows a paper before it is printed or shared. */
export function DocumentViewer({ doc }: { doc: Omit<Paper, 'footer'> }) {
  const { palette, language } = useA11y();
  const fr = language === 'fr', lang = fr ? 'fr' : 'en';
  const { wide } = useLayout();
  const h = useHospitalIdentity();
  const { name } = useSession();
  const [zoom, setZoom] = useState(false);
  const [phone, setPhone] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [at] = useState(() => new Date().toISOString());
  const footer = `${fr ? 'Imprimé le' : 'Printed'} ${showDateTime(at, lang)}${name ? ` · ${name}` : ''} · Medicuria`;
  const html = () => documentHtml({ ...doc, footer }, h, lang);
  const run = async (job: () => Promise<unknown>, failed: string) => { if (busy) return; setBusy(true); setNote(null); try { await job(); } catch { setNote(failed); } finally { setBusy(false); } };
  const print = () => run(() => (Platform.OS === 'web' ? printInBrowser(html()) : PrintModule.printAsync({ html: html() })), fr ? 'L’impression n’a pas abouti. Vérifiez l’imprimante, puis réessayez.' : 'It was not printed. Check the printer, then try again.');
  const share = () => run(async () => {
    const f = await PrintModule.printToFileAsync({ html: html() });
    await Sharing.shareAsync(f.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: doc.title });
  }, fr ? 'Le PDF n’a pas pu être préparé.' : 'The PDF could not be prepared.');

  const paper = paperOf(doc.paper), width = PAPER_WIDTH[paper] ?? 595;
  const scale = zoom || wide || width < 330 ? 1 : 0.55;
  const contact = [h.address, h.city, h.phone, h.email].filter(Boolean).join(' · ');
  const sheet = (
    <View style={{ backgroundColor: palette.white, borderWidth: phone ? 0 : 1, borderColor: palette.silverMist, padding: phone ? space(4) : paper === '80 mm' || paper === 'Label' ? space(3) : space(6), gap: space(3), width: phone ? '100%' : width }}>
      <View style={{ alignItems: 'center', gap: 4, borderBottomWidth: 1, borderBottomColor: palette.silverMist, paddingBottom: space(3) }}>
        {h.sealUri ? <Image source={{ uri: h.sealUri }} style={{ width: 64, height: 64 }} resizeMode="contain" accessible={false} /> : null}
        <AppText weight="bold" center color={palette.nightNavy} style={{ fontSize: 17 }}>{h.name ?? 'Medicuria'}</AppText>
        {contact ? <AppText variant="caption" weight="regular" center color={palette.slate}>{contact}</AppText> : null}
      </View>
      <AppText accessibilityRole="header" weight="bold" style={{ fontSize: phone ? 20 : 18 }} color={palette.nightNavy}>{doc.title}</AppText>
      {doc.number ? <AppText variant="secondary" color={palette.slate}>{doc.number}</AppText> : null}
      <Facts facts={doc.facts} />
      {doc.qr ? <SvgXml xml={qrSvg(doc.qr)} width={96} height={96} /> : null}
      {doc.text.map((p, i) => <AppText key={i} color={palette.nightNavy} style={{ fontSize: 14 }}>{p}</AppText>)}
      {doc.lines.length ? phone ? doc.lines.map((l, i) => (
        <View key={i} style={{ borderTopWidth: 1, borderTopColor: palette.silverMist, paddingTop: space(2) }}><Facts facts={l.map((c, k) => [doc.head[k] ?? '', c])} /></View>
      )) : (
        <View style={{ borderWidth: 1, borderColor: palette.silverMist }}>
          {[doc.head, ...doc.lines].filter((l) => l.length).map((l, i) => (
            <View key={i} style={{ flexDirection: 'row', borderTopWidth: i ? 1 : 0, borderTopColor: palette.silverMist, backgroundColor: i === 0 && doc.head.length ? palette.glacier : palette.white }}>
              {l.map((c, k) => <AppText key={k} variant="caption" weight={i === 0 && doc.head.length ? 'bold' : 'regular'} style={{ flex: 1, padding: 6 }} color={palette.nightNavy}>{c}</AppText>)}
            </View>
          ))}
        </View>
      ) : null}
      {doc.totals.length ? <Facts facts={doc.totals} /> : null}
      {doc.signs.length ? (
        <View style={{ flexDirection: 'row', gap: space(4), marginTop: space(8) }}>
          {doc.signs.map((s, i) => <View key={i} style={{ flex: 1, borderTopWidth: 1, borderTopColor: palette.slate, paddingTop: 4 }}><AppText variant="caption" color={palette.slate}>{s}</AppText></View>)}
        </View>
      ) : null}
      <AppText variant="caption" weight="regular" color={palette.slate}>{footer}</AppText>
    </View>
  );
  const [height, setHeight] = useState(0);
  return (
    <View style={{ gap: space(3) }}>
      <ButtonGrid wide items={[
        { label: fr ? 'Imprimer' : 'Print', icon: 'records', onPress: () => { void print(); }, go: true, disabled: busy },
        ...(Platform.OS === 'web' ? [] : [{ label: fr ? 'Partager en PDF' : 'Share as PDF', icon: 'share' as const, onPress: () => { void share(); }, disabled: busy }]),
        ...(wide || width < 330 ? [] : [{ label: zoom ? (fr ? 'Taille normale' : 'Normal size') : 'Zoom', icon: 'search' as const, onPress: () => setZoom((z) => !z), disabled: phone }]),
        { label: phone ? (fr ? 'Vue papier' : 'Paper view') : (fr ? 'Vue mobile' : 'Mobile view'), icon: 'phone', onPress: () => setPhone((p) => !p) },
      ]} />
      {note ? <Note tone="bad" text={note} /> : null}
      <View style={{ backgroundColor: '#E4E9EE', borderRadius: R.card, padding: space(2), overflow: 'hidden', alignItems: wide ? 'center' : undefined }}>
        {phone ? sheet : (
          <ScrollView horizontal contentContainerStyle={{ padding: space(2) }}>
            <View onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
              style={{ transform: [{ scale }], transformOrigin: 'top left', marginBottom: -height * (1 - scale), marginRight: -width * (1 - scale) }}>
              {sheet}
            </View>
          </ScrollView>
        )}
      </View>
    </View>
  );
}
