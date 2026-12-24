/**
 * Shift list filters shared by the shifts screen and the shift detail page:
 * everything, only scheduled shifts, rest days (no shift) and time off
 * (a shift the roster marks as absent — there is no separate leave entity).
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, radius, space } from '../theme';
import { useT } from '../i18n/profile';
import type { Shift } from './api';

export type ShiftFilter = 'all' | 'shifts' | 'dayoff' | 'timeoff';

export function shiftFilterOptions(t: ReturnType<typeof useT>): { key: ShiftFilter; label: string }[] {
  return [
    { key: 'all', label: t.filterAll },
    { key: 'shifts', label: t.filterShifts },
    { key: 'dayoff', label: t.filterDayOff },
    { key: 'timeoff', label: t.filterTimeOff },
  ];
}

/** Does one day (with its shifts) survive the filter? */
export function keepsDay(filter: ShiftFilter, shifts: Shift[]): boolean {
  if (filter === 'all') return true;
  if (filter === 'shifts') return shifts.length > 0;
  if (filter === 'dayoff') return shifts.length === 0;
  return shifts.some((s) => s.attendance?.status === 'absent');
}

/** Does one shift survive the filter? (Used for the recent list.) */
export function keepsShift(filter: ShiftFilter, s: Shift): boolean {
  if (filter === 'all' || filter === 'shifts') return true;
  if (filter === 'dayoff') return false;
  return s.attendance?.status === 'absent';
}

/** The choices above the list of shifts. */
export function ShiftFilterBar({ value, onChange }: { value: ShiftFilter; onChange: (v: ShiftFilter) => void }) {
  const { palette, highContrast } = useA11y();
  const t = useT();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={t.filterLabel} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {shiftFilterOptions(t).map((f) => {
        const on = value === f.key;
        return (
          <Pressable
            key={f.key}
            accessibilityRole="tab"
            accessibilityLabel={f.label}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(f.key)}
            style={{
              minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(3.5), borderRadius: radius.pill,
              borderWidth: on || highContrast ? 2 : 1,
              borderColor: highContrast ? '#000000' : on ? palette.techBlue : palette.silverMist,
              backgroundColor: on && !highContrast ? palette.primaryBg : palette.white,
            }}
          >
            <AppText variant="secondary" weight={on ? 'bold' : 'medium'} color={highContrast ? '#000000' : on ? palette.techBlue : palette.clinicalNavy}>{f.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
