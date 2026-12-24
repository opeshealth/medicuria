/**
 * The pass of a reviewer (the hospital's reviewer accounts only): the hospital's own signed paper that lets the app open another job without a
 * new PIN. It works once, for a short time, and each answer brings the next. The hospital decides who gets one and checks the account again each time.
 * Kept like the session token, and gone at sign-out.
 */
import { readKey, writeKey } from '../shell/storage';

const KEY = 'medicuria.reviewer.pass';
export const readPass = (): Promise<string | null> => readKey(KEY);
export const writePass = (pass: string | null): Promise<void> => writeKey(KEY, pass);
