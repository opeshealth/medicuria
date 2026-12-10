/**
 * Department → stroke-icon path (24×24 line icons, one clean glyph per department).
 * Pure data so every group (patient, staff consoles) renders it with its own icon component.
 * Names are matched case-insensitively against common department/clinic words; anything unknown
 * falls back to the clinic-building glyph so every row still gets an icon (never a blank space).
 */
const MAP: [RegExp, string][] = [
  [/dent|tooth|dental/i, 'M12 4c-2.5-1.5-6-.5-6 2.5 0 4 2 5 2.5 11 .2 2.5 2 2.5 2.5 0l1-5.5 1 5.5c.5 2.5 2.3 2.5 2.5 0 .5-6 2.5-7 2.5-11 0-3-3.5-4-6-2.5Z'],
  [/eye|ophthal|vision|ophtalm/i, 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM12 12a3 3 0 1 0 0-.01'],
  [/ear|ent|audio|hearing|audition/i, 'M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4'],
  [/ped|baby|child|enfant|n\u00e9on|neon/i, 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM9 10h.01M15 10h.01M8 14c1.3 1.5 2.7 2 4 2s2.7-.5 4-2'],
  [/neuro|brain|psy/i, 'M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24A2.5 2.5 0 0 1 7.04 4 2.5 2.5 0 0 1 9.5 2ZM14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24A2.5 2.5 0 0 0 16.96 4 2.5 2.5 0 0 0 14.5 2Z'],
  [/pharm|pill|drug|médic/i, 'M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7ZM8.5 8.5l7 7'],
  [/lab|flask|micro|sample|analyse/i, 'M10 2v7L4.5 19a2 2 0 0 0 1.8 3h11.4a2 2 0 0 0 1.8-3L14 9V2M8 2h8M7 15h10'],
  [/radio|image|x[- ]?ray|scan|\u00e9cho|echo/i, 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10'],
  [/ortho|bone|skeleton\s*|os\b/i, 'M17 10c.7-.7 1.69 0 2.5 0a2.5 2.5 0 1 0 0-5 .5.5 0 0 1-.5-.5 2.5 2.5 0 1 0-5 0c0 .81.7 1.8 0 2.5L7 14c-.7.7-1.69 0-2.5 0a2.5 2.5 0 0 0 0 5c.28 0 .5.22.5.5a2.5 2.5 0 1 0 5 0c0-.81-.7-1.8 0-2.5Z'],
  [/cardio|cardiac|heart|matern|obs|obst|gyn/i, 'M12 21C5 15 3 11 3 8a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 3-2 7-9 13Z'],
  [/emerg|accid|crisis|urgence|siren/i, 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z'],
  [/derma|skin|allerg/i, 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10ZM2 21c0-3 1.9-5.4 5.1-6C9.5 14.5 12 13 13 12'],
  [/physio|rehab|kin/i, 'M22 12h-4l-3 9L9 3l-3 9H2'],
  [/vaccin|inject|syringe/i, 'M18 2l4 4M17 7l3-3M19 9l-8.7 8.7a2.4 2.4 0 0 1-3.4 0l-.6-.6a2.4 2.4 0 0 1 0-3.4L15 5M9 11l4 4M5 19l-3 3M14 4l6 6'],
  [/ward|hospital|bed|hospit/i, 'M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9'],
  [/emergency|trauma/i, 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z'],
  [/intern|m[ée]dec|general|consult|clinic/i, 'M4 3v5a6 6 0 0 0 12 0V3M4 3h2M14 3h2M10 14v3a4 4 0 0 0 8 0v-1M20 13a2 2 0 1 0 0-.01'],
];

/** Fallback: clinic building with a cross — reads clearly at 18–28px. */
const DEFAULT = 'M4 21V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v13M2 21h20M12 6v12M9 12h6';

export function deptIconPath(name: string | null | undefined): string {
  if (name) for (const [re, d] of MAP) if (re.test(name)) return d;
  return DEFAULT;
}
