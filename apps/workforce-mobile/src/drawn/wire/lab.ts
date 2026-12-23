/** The laboratory group: lab, radiologist, sonographer and bloodbank desks. Each part sits in ./lab/. */
import { BENCH, labHome } from './lab/bench';
import { BENCH2 } from './lab/bench2';
import { BLOOD, bloodHome } from './lab/blood';
import { IMAGING, echoHome, radiologyHome } from './lab/imaging';
import { bloodRefusals, imagingRefusals, labRefusals, worded } from './lab/refusals';
import type { HomeMap, ScreenMap } from './types';

export const SCREENS: ScreenMap = { ...worded({ ...BENCH, ...BENCH2 }, labRefusals), ...worded(IMAGING, imagingRefusals), ...worded(BLOOD, bloodRefusals) };
export const HOME: HomeMap = { lab: labHome, radiologist: radiologyHome, sonographer: echoHome, bloodbank: bloodHome };
