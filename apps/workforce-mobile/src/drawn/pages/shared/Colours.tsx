/** Colour guide (drawing 22, "w-colours"): what each colour means, always with its word. The poster prints the same lines. */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../../components';
import { useA11y } from '../../../a11y/A11yProvider';
import { space } from '../../../theme';
import { Columns } from '../../layout';
import { tr } from '../../spec';
import { Card, PageHead, Vb } from '../../ui';
import { GUIDE, GUIDE_NOTE, SWATCH } from '../../wire/shared/colours';
import type { Ctx } from '../../wire/types';

export function Colours({ ctx, title }: { ctx: Ctx; title: string }) {
  const { palette } = useA11y();
  const router = useRouter();
  const t = (s: string) => tr(s, ctx.lang);
  return (
    <>
      <PageHead icon="eye" title={title} sub={t('Never act on colour alone: read the word beside it|Ne jamais agir sur la couleur seule : lire le mot à côté')} />
      <Vb icon="records" label={t('Preview and print poster|Aperçu et impression de l’affiche')} onPress={() => router.push({ pathname: '/(staff)/desk/doc', params: { screen: 'w-colours', a: 'Preview and print poster', of: 'page' } } as never)} />
      <Columns>
        {GUIDE.map((g) => (
          <Card key={g.heading}>
            <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy}>{t(g.heading)}</AppText>
            {g.rows.map((r, i) => (
              <View key={r.name} style={{ flexDirection: 'row', gap: space(3), alignItems: 'flex-start', borderTopWidth: i ? 1 : 0, borderTopColor: palette.silverMist, paddingTop: i ? space(2) : 0 }}>
                <View accessibilityElementsHidden importantForAccessibility="no" style={{ width: 22, height: 22, borderRadius: 4, borderWidth: 1, borderColor: palette.silverMist, backgroundColor: SWATCH[r.colour], marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <AppText weight="bold" color={palette.nightNavy}>{t(r.name)}</AppText>
                  <AppText variant="secondary" color={palette.slate}>{t(r.meaning)}</AppText>
                </View>
              </View>
            ))}
          </Card>
        ))}
      </Columns>
      <AppText variant="caption" color={palette.slate}>{t(GUIDE_NOTE)}</AppText>
    </>
  );
}
