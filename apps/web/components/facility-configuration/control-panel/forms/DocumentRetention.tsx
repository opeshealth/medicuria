"use client";
/** How long each kind of document is kept: the catalogue form of the documents page. */
import {RetentionCatalogueForm} from "../../../forms-and-documents/RetentionCatalogueForm";
import type {FormProps} from "./governed";

export const DocumentRetention=({locale,onSaved}:FormProps)=><RetentionCatalogueForm lang={locale} onSaved={onSaved}/>;
