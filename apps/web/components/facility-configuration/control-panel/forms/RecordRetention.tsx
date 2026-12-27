"use client";
/** How long each kind of record is kept, and what happens to it afterwards: the panel of the privacy page. */
import {RetentionPolicies} from "../../../privacy/GovernancePanels";
import type {FormProps} from "./governed";

export const RecordRetention=({locale,onSaved}:FormProps)=><RetentionPolicies lang={locale} onSaved={onSaved}/>;
