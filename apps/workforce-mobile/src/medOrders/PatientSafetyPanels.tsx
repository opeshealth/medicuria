/** Mount points: allergies + medicine orders for a consultation (by visit id), and allergies + bed move for a ward patient. */
import React, { useEffect, useState } from 'react';
import { consultScope, type ConsultScope } from '../consult/orders';
import { AllergyPanel } from '../allergy/AllergyPanel';
import { BedMovePanel } from '../bedMove/BedMovePanel';
import { MedOrdersPanel } from './MedOrdersPanel';

export function ConsultSafetyPanels({ visitId }: { visitId: string }) {
  const [scope, setScope] = useState<ConsultScope | null>(null);
  useEffect(() => { let live = true; consultScope(visitId).then((s) => { if (live) setScope(s); }, () => undefined); return () => { live = false; }; }, [visitId]);
  if (!scope) return null; // the prescribing card above already shows a scope failure
  return <><AllergyPanel patientId={scope.patientId} /><MedOrdersPanel patientId={scope.patientId} /></>;
}

export function WardPatientPanels({ patientId, encounterId }: { patientId: string; encounterId: string }) {
  return <><AllergyPanel patientId={patientId} /><BedMovePanel encounterId={encounterId} /></>;
}
