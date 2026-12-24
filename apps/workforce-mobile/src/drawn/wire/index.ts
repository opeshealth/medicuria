/** Joins every drawn page to the hospital's services. Each group of desks has its own folder here. */
import type { FormWire, HomeWire, OpenWire, ScreenWire, Wire, DocWire, MissingWire } from './types';
import * as reception from './reception';
import * as shared from './shared';
import * as doctor from './doctor';
import * as ward from './ward';
import * as lab from './lab';
import * as pharmacy from './pharmacy';
import * as supply from './supply';
import * as money from './money';
import * as office from './office';

const PARTS = [reception, shared, doctor, ward, lab, pharmacy, supply, money, office];
export const SCREENS: Record<string, ScreenWire> = Object.assign({}, ...PARTS.map((p) => p.SCREENS));
export const HOME: Record<string, HomeWire> = Object.assign({}, ...PARTS.map((p) => p.HOME));

/** One desk's own wiring wins over the shared one for the same page. */
export const wireOf = (desk: string, screen: string): ScreenWire | null => SCREENS[`${desk}:${screen}`] ?? SCREENS[screen] ?? null;
export const isForm = (w: Wire | undefined): w is FormWire => !!w && (w.kind === undefined || w.kind === 'form');
export const isOpen = (w: Wire | undefined): w is OpenWire => w?.kind === 'open';
export const isDoc = (w: Wire | undefined): w is DocWire => w?.kind === 'doc';
export const isMissing = (w: Wire | undefined): w is MissingWire => w?.kind === 'missing';
