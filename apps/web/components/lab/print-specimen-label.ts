/** Opens the labels of one print in the one print preview (components/print). False when there is no label to print. */
import {printDocument} from "../print/PrintPreview";
import {labelDoc,type LabelData} from "./specimen-label";
export function printLabels(labels:LabelData[]):boolean{
 if(!labels.length||typeof document==="undefined")return false;
 printDocument(labelDoc(labels),labels[0].lang);
 return true;
}
