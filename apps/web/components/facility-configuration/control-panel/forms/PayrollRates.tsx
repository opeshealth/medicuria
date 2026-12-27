"use client";
/** The rates the payroll calculates with, field by field: the rates screen of the payroll page, without the button that takes a whole document as text. */
import {DwRoot} from "../../../hr/dw/Dw";
import {Deductions} from "../../../hr/pay/Deductions";
import {PayProvider} from "../../../hr/pay/kit";
import type {FormProps} from "./governed";

export const PayrollRates=({onSaved}:FormProps)=><PayProvider><DwRoot n={11}><Deductions embedded formOnly onSaved={onSaved}/></DwRoot></PayProvider>;
