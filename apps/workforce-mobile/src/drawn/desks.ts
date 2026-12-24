/** The desks of the phone drawing, and the one that fits a job title. */
import { SPEC } from './spec';
import { deskForTitle } from './deskTitle';

export const DESKS = Object.keys(SPEC.desks);
export const asDesk = (d: string | null | undefined) => (d && SPEC.desks[d] ? d : null);
/** The desk that fits a job title of the staff record, offered first; the person can always pick another. */
export const suggestDesk = (title: string | null | undefined) => asDesk(deskForTitle(title));
