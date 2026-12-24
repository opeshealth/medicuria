/**
 * Staff directory (every staff member): hr-payroll-core GET staff-directory (staff:read or staff:self_profile). The service returns only
 * name, position and department, so there is no call button: phone numbers are not part of the response.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, ListRow, Screen, StateView } from '../../src/components';
import { space } from '../../src/theme';
import { Field } from '../../src/doctor/ui';
import { staffDirectory, type DirectoryRow } from '../../src/self/api';
import { selfError, useSelfText } from '../../src/self/text';

type Load = { kind: 'loading' } | { kind: 'ok'; items: DirectoryRow[] } | { kind: 'fail'; message: string };

export default function StaffDirectory() {
  const t = useSelfText();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [q, setQ] = useState('');
  const refresh = useCallback(async () => {
    try { setLoad({ kind: 'ok', items: await staffDirectory() }); } catch (e) { setLoad({ kind: 'fail', message: selfError(e, t, t.dirError) }); }
  }, [t]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void refresh(); }, [refresh]);

  const shown = useMemo(() => {
    if (load.kind !== 'ok') return [];
    const n = q.trim().toLowerCase();
    if (!n) return load.items;
    return load.items.filter((r) => [r.displayName, r.role, r.department].some((v) => (v ?? '').toLowerCase().includes(n)));
  }, [load, q]);

  return (
    <Screen accessibilityLabel={t.dirTitle} avoidKeyboard>
      <Stack.Screen options={{ title: t.dirTitle }} />
      <View style={{ gap: space(3) }}>
        <Field label={t.search} value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
        <AppText variant="secondary">{t.noPhone}</AppText>
        {load.kind === 'loading' ? <StateView kind="loading" message={t.dirLoading} /> : null}
        {load.kind === 'fail' ? <StateView kind="error" message={load.message} onRetry={() => { setLoad({ kind: 'loading' }); void refresh(); }} /> : null}
        {load.kind === 'ok' && shown.length === 0 ? <StateView kind="empty" message={t.dirEmpty} /> : null}
        {shown.map((r) => (
          <ListRow key={r.id} title={r.displayName || '—'}
            values={[...(r.role ? [{ label: t.job, value: r.role }] : []), ...(r.department ? [{ label: t.department, value: r.department }] : [])]} />
        ))}
      </View>
    </Screen>
  );
}
