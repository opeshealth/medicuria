/**
 * Close rules for InFrontDialog, kept free of React so node:test can check them.
 * "close": shut the dialog. "ask": keep it open and show the inline discard bar (v2.2 D01, no stacked modal).
 * "block": keep it open and do nothing (a command is in flight, or the dialog is a safety lock).
 */
export type CloseReason="escape"|"backdrop"|"close"|"done";
export type CloseDecision="close"|"ask"|"block";

export function decideClose({reason,dirty,busy,dismissible}:{reason:CloseReason;dirty:boolean;busy:boolean;dismissible:boolean}):CloseDecision{
 if(busy)return "block";
 // "done" is the caller closing after a confirmed save or an explicit Discard: always allowed when not busy.
 if(reason==="done")return "close";
 if(!dismissible)return "block";
 return dirty?"ask":"close";
}

/** Text of the dialog chrome in both languages. */
export const IN_FRONT_TEXT={
 en:{close:"Close",cancel:"Cancel",confirm:"Confirm",discardTitle:"Discard unsaved changes?",discardBody:"What you typed in this form has not been saved.",keep:"Keep editing",discard:"Discard changes"},
 fr:{close:"Fermer",cancel:"Annuler",confirm:"Confirmer",discardTitle:"Abandonner les modifications non enregistrées ?",discardBody:"Ce que vous avez saisi dans ce formulaire n’a pas été enregistré.",keep:"Continuer la saisie",discard:"Abandonner les modifications"},
} as const;
