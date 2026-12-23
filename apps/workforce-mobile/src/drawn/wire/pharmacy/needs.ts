/** The rights each pharmacy page and button asks for, as pharmacy-core checks them. */
import type { Needs } from '../types';
import type { NeedsMap } from '../supply/needs';

const READ: Needs = ['pharmacy.read'], GIVE: Needs = ['pharmacy.dispense'], ASK: Needs = ['pharmacy.stock.propose'], DECIDE: Needs = ['pharmacy.stock.approve'];
/** Steps the service keeps for a pharmacist: a technician has the right to dispense but not to decide on a substitute. */
const PHARMACIST: Needs = ['pharmacy.dispense+pharmacy.substitution.approve'];
const exceptions: Needs = ['pharmacy.exception.resolve'];

export const PHARMACY_NEEDS: NeedsMap = {
  dispense: [READ, { Dispense: GIVE }],
  'w-prescription-queue': [READ, { Verify: PHARMACIST, 'Ask the doctor': GIVE, 'Propose a substitute': ['pharmacy.reserve'], 'Put on hold': GIVE, 'Release hold': GIVE }],
  'w-patient-medications': [READ, { 'Add a pharmacy note': GIVE }],
  'w-medication-review': [READ, { 'Record decision': PHARMACIST }],
  'w-counselling': [READ, { 'Record counselling': PHARMACIST }],
  'w-drug-information': [READ], 'w-drug-interactions': [READ],
  'w-dispensing': [READ, { Prepare: GIVE, 'Second check': GIVE, 'Hand over': GIVE, 'Report an exception': exceptions }],
  stock: [READ],
  'w-stock-expiry': [READ, { 'Use first': ASK, 'Transfer to another point': ASK, 'Count this batch': ASK }],
  'w-returns-waste': [READ, { 'Record a return': ASK, 'Return to supplier': ASK, 'Record destruction': ASK, Approve: DECIDE, Refuse: DECIDE }],
  'w-inventory': [READ, {
    'Receive delivery': ASK, 'Register a batch': ASK, 'Adjust stock': ASK, 'Move between stores': ASK, 'Stock count': ASK, 'Quarantine or recall': ASK, 'Explain a count': ASK, 'Approve a count': DECIDE, 'Approve a transfer': DECIDE,
  }],
};
