/** Nurses, wards, emergency and theatre. The pages are in ward/. */
import type { HomeMap, ScreenMap } from './types';
import { EMERGENCY, emergencyHome } from './ward/emergency';
import { NURSE, nurseHome } from './ward/nurse';
import { THEATRE, theatreHome } from './ward/theatre';
import { guarded } from './ward/rights';
import { WARD, wardHome } from './ward/ward';

export const SCREENS: ScreenMap = guarded({ ...NURSE, ...WARD, ...EMERGENCY, ...THEATRE });
export const HOME: HomeMap = { nurse: nurseHome, ward_nurse: wardHome, emergency: emergencyHome, theatre: theatreHome };
