/**
 * The answer "Arrived" the triage form starts with, from how the patient was registered. Only an ambulance is certain: "without appointment" (WALK_IN)
 * says nothing about walking, a wheelchair or a stretcher, so it stays empty and the nurse is asked. A signed note never says what nobody chose.
 * The number is the place in the form's list (NurseTriage arrivedOpts): walking, wheelchair, stretcher, ambulance.
 */
export const arrivalAnswer=channel=>channel==="AMBULANCE"?"3":"";
