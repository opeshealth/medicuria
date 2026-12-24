/** A field filled by the camera, or typed when there is no camera. */
import React, { useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { AppText, RowAction } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, radius, space, type } from '../theme';
import { useTxT } from './i18n';

/** A code read by the camera (bag barcode or wristband), or typed when the camera is not allowed. The value is sent as read; nothing is corrected. */
export function ScanField({ label, value, onChange, testID }: { label: string; value: string; onChange: (v: string) => void; testID?: string }) {
  const t = useTxT();
  const { palette, highContrast, textScale } = useA11y();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const got = useRef(false);
  const start = async () => {
    const p = permission?.granted ? permission : await requestPermission();
    if (!p.granted) return;
    got.current = false;
    setScanning(true);
  };
  return (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="medium">{label}</AppText>
      {scanning ? (
        <View style={{ height: 220, borderRadius: radius.md, overflow: 'hidden' }} accessibilityLabel={label}>
          <CameraView style={{ flex: 1 }} facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128', 'code39', 'datamatrix', 'pdf417', 'ean13', 'codabar'] }}
            onBarcodeScanned={({ data }) => { if (got.current) return; got.current = true; setScanning(false); onChange(data); }} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
        <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} testID={testID}
          style={{ flex: 1, minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist,
            borderRadius: radius.sm, paddingHorizontal: space(3), color: palette.nightNavy, backgroundColor: palette.white, fontSize: type.body * textScale }} />
        <RowAction label={scanning ? t.stopScan : t.scan} icon={scanning ? 'close' : 'scan'} onPress={scanning ? () => setScanning(false) : start} />
      </View>
      {permission && !permission.granted && !permission.canAskAgain ? <AppText variant="caption" color={palette.warning}>{t.cameraDenied}</AppText> : null}
    </View>
  );
}
