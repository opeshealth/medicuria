/** The bed icon the drawings put beside every bed that is named (a list, a card, a banner, the label of a chooser). It takes the size and the
 *  colour of the words after it and is hidden from screen readers: the words name the bed. */
import {BedIcon} from "./drawn-glyphs";
import s from "./word-icon.module.css";

export function BedMark(){return <BedIcon aria-hidden="true" className={s.bed} data-bed-mark=""/>;}
