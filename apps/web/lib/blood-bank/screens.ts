/** Screen ids live outside the "use client" workbench so server components (generateStaticParams) can read them as a real array. */
export const SCREEN_IDS=["M15-S01","M15-S02","M15-S03","M15-S04","M15-S05","M15-S06"] as const;
export type Screen=typeof SCREEN_IDS[number];
