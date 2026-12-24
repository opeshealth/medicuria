/** The rights each pharmacy page and button asks for, as pharmacy-core checks them. */
import type { Needs } from '../types';
import type { NeedsMap } from '../supply/needs';

const READ: Needs = ['pharmacy.read'], GIVE: Needs = ['pharmacy.dispense'], ASK: Needs = ['pharmacy.stock.propose'], DECIDE: Needs = ['pharmacy.stock.approve'];
/** Steps the service keeps for a pharmacist: a technician has the right to dispense but not to decide on a substitute. */
const PHARMACIST: Needs = ['pharmacy.dispense+pharmacy.substitution.approve'];
const exceptions: Needs = ['pharmacy.exception.resolve'];
/** The label is made from the doctor's own order; the profile names the patient. */
const LABEL: Needs = ['pharmacy.read+medication:read'], WHO: Needs = ['pharmacy.read+patient:read'];

export const PHARMACY_NEEDS: NeedsMap = {
  dispense: [READ, { 'Open full profile': WHO, 'Medicine label': LABEL, Dispense: GIVE }],
  'w-prescription-queue': [READ, { 'Open full profile': WHO, 'Medicine label': LABEL, 'Print medicine label': LABEL, Verify: PHARMACIST, 'Ask the doctor': GIVE, 'Propose a substitute': ['pharmacy.reserve'], 'Put on hold': GIVE, 'Release hold': GIVE, 'Resend prescription': ['pharmacy.reserve'] }],
  'w-patient-medications': [READ, { 'Open full profile': WHO, 'Add a pharmacy note': GIVE }],
  'w-medication-review': [READ, { 'Open full profile': WHO, 'Record decision': PHARMACIST }],
  'w-counselling': [READ, { 'Open full profile': WHO, 'Medicine label': LABEL, 'Record counselling': PHARMACIST }],
  'w-drug-information': [READ], 'w-drug-interactions': [READ],
  'w-dispensing': [READ, { Prepare: GIVE, 'Second check': GIVE, 'Hand over': GIVE, 'Report an exception': exceptions }],
  stock: [READ],
  'w-stock-expiry': [READ, { 'Use first': ASK, 'Transfer to another point': ASK, 'Count this batch': ASK }],
  'w-returns-waste': [READ, { 'Record a return': ASK, 'Return to supplier': ASK, 'Record destruction': ASK, Approve: DECIDE, Refuse: DECIDE }],
  'w-inventory': [READ, {
    'Receive delivery': ASK, 'Register a batch': ASK, 'Adjust stock': ASK, 'Move between stores': ASK, 'Stock count': ASK, 'Quarantine or recall': ASK, 'Explain a count': ASK, 'Approve a count': DECIDE, 'Approve a transfer': DECIDE,
  }],
};
