import React from 'react';
import { View } from 'react-native';
import { AppText, Button, Icon } from '../components';
import type { IconName } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';

const ROLE_ICONS: Record<string, IconName> = {
  doctor: 'stethoscope', nurse: 'thermometer', lab: 'flask', pharmacy: 'pill', cashier: 'cash',
  security: 'shield', gate: 'shield', admin: 'dashboard', reception: 'users',
};

type Props = {
  title: string;
  body: string;
  roles: { role: string; label: string }[];
  /** App-language role names (falls back to the server label). */
  names: Record<string, string>;
  a11yLabel: (role: string) => string;
  busy: string | null;
  error: string | null;
  onPick: (role: string) => void;
  children?: React.ReactNode;
};

/** "Try the demo": one button per role (demo mode only; the server decides the account, no password). */
export function DemoRoleButtons({ title, body, roles, names, a11yLabel, busy, error, onPick, children }: Props) {
  const { palette } = useA11y();
  return (
    <View style={{ gap: space(2) }} accessibilityRole="summary">
      <AppText variant="headline" accessibilityRole="header">{title}</AppText>
      <AppText variant="secondary" color={palette.slate}>{body}</AppText>
      {children}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {roles.map(({ role, label }) => {
          const name = names[role] ?? label;
          return (
            <View key={role} style={{ flexBasis: '46%', flexGrow: 1 }}>
              <Button
                variant="secondary"
                label={name}
                icon={<Icon name={ROLE_ICONS[role] ?? 'profile'} size={20} color={palette.clinicalNavy} />}
                accessibilityLabel={a11yLabel(name)}
                loading={busy === role}
                disabled={busy !== null && busy !== role}
                onPress={() => onPick(role)}
              />
            </View>
          );
        })}
      </View>
      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
    </View>
  );
}
