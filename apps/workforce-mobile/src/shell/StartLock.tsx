/**
 * Keeps the PIN in front of every page: when the app opens with somebody still signed in, and when a link or an alert is tapped while
 * it is locked. The page that was asked for opens after the PIN.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useGlobalSearchParams, usePathname, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { colors } from '../theme';
import { sawPage, wayBack } from './locked';
import { staffHome } from './routes';
import { useSession } from './session';

export function StartLock() {
  const router = useRouter();
  const session = useSession();
  const at = useSegments() as readonly string[];
  const path = usePathname();
  const params = useGlobalSearchParams();
  const ready = !!useRootNavigationState()?.key;
  const to = wayBack(session, at);
  const page = at.join('/');
  useEffect(() => {
    if (!ready) return;
    sawPage(page.split('/'));
    if (to === 'sign-in') { router.replace('/' as never); return; }
    if (to !== 'lock') return;
    const rest = Object.entries(params).filter(([k, v]) => typeof v === 'string' && !page.includes(`[${k}]`)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v as string)}`);
    router.dismissTo({ pathname: '/lock', params: { next: path === '/' ? staffHome(session.role) : path + (rest.length ? `?${rest.join('&')}` : '') } } as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, to, page, path]);
  return to ? <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.clinicalNavy }]} accessibilityViewIsModal /> : null;
}
