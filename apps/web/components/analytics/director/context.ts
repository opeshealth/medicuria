/**
 * Puts together what every page receives as `w`: the data, the shared pieces, the printouts and the forms.
 * The parts are built in this order because each uses only those before it. The types come from the code, so a new value is known to all pages.
 */
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {useDirectorData,type DirectorData} from "./data";
import {useAlsoReads,type AlsoReads} from "./also-reads";
import {directorDocuments,type DirectorDocuments} from "./documents";
import {directorForms,type DirectorForms} from "./Forms";
import {directorPieces,type DirectorPieces} from "./pieces";

export type Director=DirectorData&AlsoReads&DirectorPieces&DirectorDocuments&DirectorForms;

export function useDirector(state:ShellState,profile:string|null):Director{
 const data=useDirectorData(state,profile);
 const also=useAlsoReads(data);
 const base={...data,...also,...directorPieces(data)};
 return {...base,...directorDocuments(base),...directorForms(base)};
}
