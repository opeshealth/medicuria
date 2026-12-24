/** The seal of the hospital, or Medicuria's while the hospital has none. */
import React from 'react';
import { Image } from 'react-native';
import { useHospitalIdentity } from './identity';

/** The hospital's seal; the Medicuria seal until the hospital has entered its own. `white` is for dark-blue pages: the white Medicuria seal, or the hospital's own seal on a white disc so its colours show. */
export function HospitalSeal({ size, white }: { size: number; white?: boolean }) {
  const h = useHospitalIdentity();
  const fallback = white ? require('../../assets/medicuria-seal-white.png') : require('../../assets/medicuria-seal.png');
  return (
    <Image source={h.sealUri ? { uri: h.sealUri } : fallback} style={{ width: size, height: size, alignSelf: 'center', ...(white && h.sealUri ? { backgroundColor: '#FFFFFF', borderRadius: size / 2 } : null) }} resizeMode="contain"
      accessibilityIgnoresInvertColors accessible accessibilityLabel={h.name ?? 'Medicuria'} />
  );
}
