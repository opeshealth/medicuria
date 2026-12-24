/** The phone accepts the same readings as the computer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';
import { VITAL_FIELDS, canConfirm as webConfirm } from '../../web/lib/triage-vitals.mjs';

const { VITAL_LIMITS, canConfirm } = await app('src/triage/vitalLimits.ts');
const WEB = { temp: 'temperature', pulse: 'heartRate', bp_sys: 'systolic', bp_dia: 'diastolic', spo2: 'spo2', rr: 'respRate', pain: 'pain', weight: 'weight', height: 'height' };

test('the phone accepts exactly what the triage page of the computer accepts', () => {
  assert.deepEqual(Object.keys(VITAL_LIMITS).sort(), Object.keys(WEB).sort());
  for (const [k, web] of Object.entries(WEB)) {
    const f = VITAL_FIELDS.find((x) => x.key === web);
    assert.deepEqual([...VITAL_LIMITS[k]], [f.min, f.max], k);
  }
});
test('an unusual reading may be confirmed on the phone exactly where the computer allows it', () => {
  for (const [k, web] of Object.entries(WEB)) for (const n of [0, 0.2, 3, 18, 19, 25, 28.5, 29, 45.5, 49, 81, 101, 251, 301, 401, 999]) {
    assert.equal(canConfirm(k, n), webConfirm(web, String(n)), `${k} ${n}`);
  }
});
