// Reads the service's page/size lists (GET /heads, /conflicts, /transfers, /reconciliations) page by page. The service accepts a size of 1 to 100.
import { apiCall } from "./enrollment.ts";
import type { Api, EnrollResult } from "./enrollment.ts";

export type Head = { recordType: string; recordKey: string; ownershipEpoch: number; headVersion: number; frozen: boolean };
/** `pages` counts the pages read from the start of the list. `next` is the first page not read yet, or null when the whole list has been read. */
export type Part<T> = { items: T[]; pages: number; next: number | null };
export const HEAD_PAGE = 100, HEAD_PAGES_PER_READ = 5;

export async function readPage<T>(api: Api, path: string, page: number, size: number): Promise<EnrollResult<Part<T>>> {
 const r = await apiCall<{ items?: unknown; total?: unknown } | null>(api, "GET", `${path}?page=${page}&size=${size}`);
 if (!r.ok) return r;
 const items = r.value?.items, total = r.value?.total;
 if (!Array.isArray(items) || typeof total !== "number") return { ok: false, code: "protocol_error", status: 200 };
 return { ok: true, value: { items: items as T[], pages: page + 1, next: items.length > 0 && (page + 1) * size < total ? page + 1 : null } };
}

/** Later copies replace earlier ones: a row added during paging moves its neighbours to the next page, where they are read again. */
export function mergeBy<T>(key: (x: T) => unknown, ...lists: T[][]): T[] {
 return [...new Map(lists.flat().map(x => [key(x), x])).values()];
}

/**
 * The service lists every record type together, sorted by type. Starting at `from`, reads on until a usable record of this type is found, for at most
 * HEAD_PAGES_PER_READ pages. `upTo` (a refresh) reads all pages before it, whatever they contain.
 */
export async function readHeads(api: Api, recordType: string, from: number, upTo = 0): Promise<EnrollResult<Part<Head>>> {
 const items: Head[] = [];
 for (let page = from, n = 1; ; page++, n++) {
  const r = await readPage<Head>(api, "/heads", page, HEAD_PAGE);
  if (!r.ok) return r;
  items.push(...r.value.items.filter(h => h.recordType === recordType));
  const enough = upTo > 0 ? page + 1 >= upTo : n >= HEAD_PAGES_PER_READ || items.some(h => !h.frozen);
  if (r.value.next === null || enough) return { ok: true, value: { items, pages: page + 1, next: r.value.next } };
 }
}
