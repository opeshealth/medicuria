"use client";
/**
 * The four pages of 16-blood-bank-mortuary.html that have an address of their own under /workforce/blood-bank/: Donors and collection, Blood
 * requests, Transfusion reactions and Discard register. They are drawn by the register engine (components/drawn-support/register). M15 is a gated
 * module: this page never switches it on; a gated read says "not switched on" and nothing else is read.
 */
import {RegisterScreen} from "../drawn-support/register/RegisterApp";

export type BloodPage="discard-register"|"transfusion-reactions"|"donors-and-collection"|"blood-requests";
const REGISTER:Record<BloodPage,string>={"discard-register":"discards","transfusion-reactions":"reactions","donors-and-collection":"donors","blood-requests":"requests"};

export function BloodDrawnPage({page}:{page:BloodPage}){return <RegisterScreen id={REGISTER[page]}/>;}
