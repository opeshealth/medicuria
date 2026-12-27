"use client";
/** The templates of the hospital's documents: the designer of the documents page. It saves through the same service, with the same rights. */
import {TemplateDesigner} from "../../../forms-and-documents/TemplateDesigner";
import type {FormProps} from "./governed";

export const DocumentTemplates=({s,onSaved}:FormProps)=><TemplateDesigner name={s.labelEn} nameFr={s.labelFr} onSaved={onSaved}/>;
