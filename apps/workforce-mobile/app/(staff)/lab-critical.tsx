/** Dangerous laboratory results still open, and the calls made about them. */
import React from 'react';
import { ScrollView } from 'react-native';
import { Screen } from '../../src/components';
import { space } from '../../src/theme';
import { CriticalList } from '../../src/lab/BenchLists';

/** Lab staff: open critical results and contact attempts (POST /clinical/lab/critical/{id}/attempts). */
export default function LabCriticalScreen() {
  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: space(8) }}>
        <CriticalList />
      </ScrollView>
    </Screen>
  );
}
