/** Why a held reading is released or discarded: plain words to choose from; the service keeps the code. Nobody types a code. */
import type {Code} from "../registry/governed-codes";
export const RELEASE_REASONS:readonly Code[]=[
 {code:"MEASURED_AGAIN_SAME",en:"Measured again, same value",fr:"Mesuré à nouveau, même valeur"},
 {code:"CHECKED_AT_BEDSIDE",en:"Checked at the bedside, correct",fr:"Vérifié au lit du patient, exact"},
 {code:"PATIENT_AND_DEVICE_CONFIRMED",en:"Right patient and right device confirmed",fr:"Bon patient et bon appareil confirmés"},
];
export const DISCARD_REASONS:readonly Code[]=[
 {code:"WRONG_PATIENT",en:"Wrong patient",fr:"Mauvais patient"},
 {code:"DEVICE_FAULT",en:"Device fault or poor signal",fr:"Appareil défectueux ou mauvais signal"},
 {code:"ENTRY_ERROR",en:"Entered wrongly",fr:"Erreur de saisie"},
 {code:"CANNOT_BE_CONFIRMED",en:"Cannot be confirmed",fr:"Ne peut pas être confirmé"},
];
