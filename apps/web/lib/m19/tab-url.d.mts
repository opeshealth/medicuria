export declare const TABS: readonly ["S01", "S02", "S03", "S04", "S05", "S06", "S07", "setup"];
export declare function tabFromLocation(search?: string, hash?: string): (typeof TABS)[number] | null;
export declare function tabUrl(pathname: string, search: string, tab: (typeof TABS)[number]): string;
