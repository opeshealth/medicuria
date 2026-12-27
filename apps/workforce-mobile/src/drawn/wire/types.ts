/**
 * How a drawn page (spec.generated.json) is joined to the hospital's services. Each job group keeps its own file in this folder
 * and exports SCREENS and HOME; index.ts merges them. Rules:
 *  - a list comes from a service, or the page says why there is none; sample rows never appear;
 *  - a button either works (form, page, document) or is named in `missing` with the reason in plain words, before anyone types;
 *  - a send uses the key it is given, so sending again after a lost answer can never record it twice.
 * Buttons are keyed by their English label in the drawing. Strings are "English|French".
 */
import type { ComponentType } from 'react';
import type { Bi } from '../spec';

export type Lang = 'en' | 'fr';
export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'plain';
export type Ctx = { lang: Lang; desk: string; userId: string };

export type WireRow = {
  /** Unique in the list. */
  id: string;
  title: string;
  sub?: string;
  status?: { label: Bi; tone?: Tone };
  /** The patient or the request goes first (triage priority 1, STAT, urgent): the line is red whatever its step. Set from the service's own field, never from words. */
  urgent?: boolean;
  /** Shown when the record is opened. Empty values are left out. A value that must be seen (an allergy) names its tone. */
  facts?: [Bi, string | number | null | undefined, Tone?][];
  /** English labels of the page's tabs or filter buttons this row belongs to ("Waiting"). "All" is automatic. */
  tags?: string[];
  /** A sentence about the list ("Not every department is shown"): it stands above the lines, is not counted and cannot be opened. */
  notice?: boolean;
  /** The service's own record, for the forms (ids, revision). */
  raw?: unknown;
};
export type WireList = {
  load(ctx: Ctx): Promise<WireRow[]>;
  /** Asked for before the list is read, when the service needs a word to look for (patients). */
  search?: { label: Bi; min?: number; load(ctx: Ctx, text: string): Promise<WireRow[]> };
  empty?: Bi;
  /** Drawn tabs (English) the hospital's system has nothing to fill with: left out, so an empty "Low · 0" is never read as "nothing is low". */
  noTabs?: readonly string[];
  /** The page is text, not a list of records: no number beside its name. */
  uncounted?: boolean;
};

export type Option = { value: string; label: string };
export type WireField = {
  l: Bi;
  /** text, textarea, number, date, time, datetime, select, checkbox, tel, email, scan (a code read by the camera, or typed) */
  ty: string;
  req?: boolean;
  o?: Bi[];
  /** Choices read from a service; the chosen `value` is what submit receives. */
  options?: (ctx: Ctx, row: WireRow | null) => Promise<Option[]>;
  /** Looks further than `options`, in the whole registry, when what the person wants is not in the list. */
  find?: (ctx: Ctx, text: string) => Promise<Option[]>;
  /** Shown only when this is true. A hidden field is never required and is sent as ''. */
  when?: (values: Values) => boolean;
  hint?: Bi;
};
/** Typed values by field position. A drawn choice gives its English label; a service choice gives its `value`; a tick gives "yes". */
export type Values = Record<string, string>;
/** Answers known before the person starts; a field left undefined stays empty. */
export type Prefill = { [field: string]: string | undefined };
export type Outcome = {
  /** 'sent': the hospital answered yes. 'queued': kept on the phone and sent by itself when the network returns. */
  kind: 'sent' | 'queued';
  message?: Bi;
  /** Route to open next. */
  open?: string;
};
export type SubmitArgs = { values: Values; row: WireRow | null; key: string; ctx: Ctx };
/**
 * Rights, any one of which opens the page or button (names as the services check them, medicuria/permissions.ts P). Several groups that must all be held
 * are written "a+b". "service:nutrition" means an account at that service. Without `needs` everybody at the desk sees it.
 */
export type Needs = readonly string[];
export type FormWire = {
  needs?: Needs;
  kind?: 'form';
  /** Used instead of the drawn fields when the service needs more or other answers. Keep the drawn wording and order where it fits. */
  fields?: WireField[];
  /** The fields as this hospital's settings make them, read when the form opens; when they cannot be read the form keeps `fields`. */
  fieldsRead?: (ctx: Ctx, row: WireRow | null) => Promise<WireField[]>;
  /** Why the form cannot be used in this hospital now, read when it opens and said before anyone types; null when it can. */
  blocked?: (ctx: Ctx) => Promise<Bi | null>;
  /** Title and button wording when the drawing has no form for this button. */
  title?: Bi;
  submitLabel?: Bi;
  /** Short plain note above the fields. */
  note?: Bi;
  /** A further note that is read first, for example a value of this hospital; null when there is nothing to say. */
  noteRead?: () => Promise<Bi | null>;
  /** Values filled in from the record. */
  initial?: (ctx: Ctx, row: WireRow | null) => Prefill | Promise<Prefill>;
  /** Extra checks: messages to show, or empty. Required and format checks are done already. */
  check?: (values: Values, ctx: Ctx, row: WireRow | null) => Bi[];
  submit(args: SubmitArgs): Promise<Outcome>;
};
export type OpenWire = { needs?: Needs; kind: 'open'; href: (row: WireRow | null, ctx: Ctx) => string };
export type DocData = {
  /** Heading of the paper, when the name of its button is not one. */
  title?: Bi;
  /** A code to scan on the paper: the full reference alone, never a name. */
  qr?: string;
  /** Reference shown under the title. */
  number?: string;
  facts?: [Bi, string | number | null | undefined, Tone?][];
  /** Column headings when they differ from the drawing's. */
  head?: Bi[];
  lines?: string[][];
  totals?: [Bi, string][];
  text?: string[];
};
export type DocWire = { needs?: Needs; kind: 'doc'; load(ctx: Ctx, row: WireRow | null): Promise<DocData> };
export type MissingWire = { kind: 'missing'; why: Bi };
export type Wire = FormWire | OpenWire | DocWire | MissingWire;

export type Figure = { label: Bi; value: string; tone?: Tone };
export type ScreenWire = {
  /** Who sees this page in the menu, the bottom bar and on the home page. */
  needs?: Needs;
  list?: WireList;
  /** Figures on top of the page. */
  figures?: (ctx: Ctx) => Promise<Figure[]>;
  /** Page buttons. `offered` answers no when the hospital switched the step off; the page asks again each time it is drawn. */
  actions?: Record<string, Wire & { offered?: () => boolean }>;
  /** Buttons of one record. `when` hides a button that does not fit the record's state. */
  rowActions?: Record<string, Wire & { when?: (row: WireRow) => boolean }>;
  /** Why there is no list, in plain words, when the hospital's system cannot give one yet. */
  noList?: Bi;
  /** A page with a layout of its own replaces everything under the page controls. */
  page?: ComponentType<{ ctx: Ctx; title: string }>;
};
/** "Needs attention now" on a desk's home: only lines with something to do are returned. */
export type HomeWire = (ctx: Ctx) => Promise<{ label: Bi; count: number; screen: string; tone?: Tone }[]>;
/** Keyed by screen id ("arrivals"), or "desk:screen" when one desk differs. */
export type ScreenMap = Record<string, ScreenWire>;
export type HomeMap = Record<string, HomeWire>;
