/** Remembers, in memory only, the record or list a page was opened from. */
import type { WireRow } from './types';

/** The record a form or document was opened from (kept in memory: records never go into a route). */
const opened = new Map<string, WireRow>();
export const rememberRow = (row: WireRow) => { opened.set(row.id, row); if (opened.size > 50) opened.delete(opened.keys().next().value!); };
export const rowById = (id: string | undefined) => (id ? opened.get(id) ?? null : null);
export const forgetRows = () => { opened.clear(); lists.clear(); };

/** The list last shown on each page, for "Preview and print this list". */
const lists = new Map<string, WireRow[]>();
export const rememberList = (screen: string, rows: WireRow[]) => { lists.set(screen, rows); };
export const listOf = (screen: string) => lists.get(screen) ?? null;
