/**
 * Document viewer (drawing 22, .dview): the paper preview is the default and is what prints; Zoom enlarges the sheet;
 * Mobile view switches to a readable phone layout and back; Print sends the paper. The document's content comes from
 * its service: until that service exists the sheet shows the drawn layout (letterhead, title, column headings,
 * signatures) with a "Not connected" notice, never sample figures.
 */
import React, { useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { DrawnDoc, tr } from './spec';
import { ButtonGrid, NotConnected, R } from './ui';

const PAPER_WIDTH: Record<string, number> = { A4: 595, A5: 420, '80 mm': 227 };

export function DocumentViewer({ doc, title }: { doc: DrawnDoc | null; title: string }) {
  const { palette, language } = useA11y();
  const fr = language === 'fr';
  const [zoom, setZoom] = useState(false);
  const [phone, setPhone] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const paper = doc?.paper ?? 'A4';
  const head = (doc?.head ?? []).map((h) => tr(h, language));
  const signs = (doc?.signs ?? []).map((s) => tr(s, language));
  const print = () => {
    const w = globalThis as { print?: () => void };
    if (Platform.OS === 'web' && typeof w.print === 'function') { setNote(null); w.print(); return; }
    setNote(fr ? 'aucune imprimante n’est encore reliée à l’application' : 'no printer is linked to the app yet');
  };
  const sheet = (
    <View style={{ backgroundColor: palette.white, borderWidth: phone ? 0 : 1, borderColor: palette.silverMist, padding: phone ? space(4) : space(6), gap: space(3), width: phone ? '100%' : PAPER_WIDTH[paper] ?? 595, minHeight: phone ? undefined : (PAPER_WIDTH[paper] ?? 595) * (paper === '80 mm' ? 1.6 : 1.414) }}>
      <View style={{ alignItems: 'center', gap: 4, borderBottomWidth: 1, borderBottomColor: palette.silverMist, paddingBottom: space(3) }}>
        <AppText variant="caption" color={palette.slate}>{fr ? 'En-tête de l’établissement' : 'Hospital letterhead'}</AppText>
        <NotConnected reason={fr ? 'nom, adresse et sceau viennent des réglages de l’établissement' : 'name, address and seal come from the hospital settings'} />
      </View>
      <AppText accessibilityRole="header" weight="bold" style={{ fontSize: phone ? 20 : 18 }} color={palette.nightNavy}>{title}</AppText>
      {head.length ? (
        <View style={{ borderWidth: 1, borderColor: palette.silverMist, borderRadius: 4 }}>
          <View style={{ flexDirection: phone ? 'column' : 'row', backgroundColor: palette.glacier }}>
            {head.map((h, i) => <AppText key={i} variant="caption" weight="bold" style={{ flex: 1, padding: 6 }} color={palette.nightNavy}>{h}</AppText>)}
          </View>
          <View style={{ padding: space(2) }}>
            <NotConnected reason={fr ? 'les lignes du document viennent de son service' : 'the document lines come from its service'} />
          </View>
        </View>
      ) : <NotConnected reason={fr ? 'le contenu du document vient de son service' : 'the document content comes from its service'} />}
      {signs.length ? (
        <View style={{ flexDirection: 'row', gap: space(4), marginTop: space(6) }}>
          {signs.map((s, i) => (
            <View key={i} style={{ flex: 1, borderTopWidth: 1, borderTopColor: palette.slate, paddingTop: 4 }}>
              <AppText variant="caption" color={palette.slate}>{s}</AppText>
            </View>
          ))}
        </View>
      ) : null}
      <AppText variant="caption" color={palette.slate}>{(fr ? 'Format : ' : 'Paper: ') + paper}</AppText>
    </View>
  );
  return (
    <View style={{ gap: space(3) }}>
      <ButtonGrid items={[
        { label: zoom ? (fr ? 'Taille normale' : 'Normal size') : 'Zoom', icon: 'search', onPress: () => setZoom((z) => !z), disabled: phone },
        { label: phone ? (fr ? 'Vue papier' : 'Paper view') : (fr ? 'Vue mobile' : 'Mobile view'), icon: 'phone', onPress: () => setPhone((p) => !p) },
        { label: fr ? 'Imprimer' : 'Print', icon: 'download', onPress: print, go: true },
      ]} />
      {note ? <NotConnected reason={note} /> : null}
      <View style={{ backgroundColor: '#E4E9EE', borderRadius: R.card, padding: space(2), overflow: 'hidden' }}>
        {phone ? sheet : (
          <ScrollView horizontal contentContainerStyle={{ padding: space(2) }}>
            <View style={{ transform: [{ scale: zoom ? 1 : 0.55 }], transformOrigin: 'top left', marginBottom: zoom ? 0 : -((PAPER_WIDTH[paper] ?? 595) * 0.6), marginRight: zoom ? 0 : -((PAPER_WIDTH[paper] ?? 595) * 0.45) }}>
              {sheet}
            </View>
          </ScrollView>
        )}
      </View>
    </View>
  );
}
