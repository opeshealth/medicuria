// Amounts in the stores and purchasing pages are written as at the cash desk.
import test from "node:test";
import assert from "node:assert/strict";
import {amountText,currencyDigits,takeCurrencyNames} from "./currency-names.ts";
import {frenchRoleTitle} from "./app-shell/role-titles-fr.mjs";

const plain=s=>s.replace(/[\u00a0\u202f]/g," ");
test("the figure first, then the hospital's name of the currency, in both languages",()=>{
 assert.equal(plain(amountText(5000,"XAF","en")),"5 000 XAF","the code until the names are read");
 takeCurrencyNames({items:[{code:"XAF",en:"FCFA",fr:"FCFA"},{code:"EUR"}]});
 assert.equal(plain(amountText(5000,"XAF","en")),"5 000 FCFA");assert.equal(plain(amountText("1250000","XAF ","fr")),"1 250 000 FCFA");
 assert.equal(plain(amountText(-500,"XAF","fr")),"-500 FCFA");
 takeCurrencyNames({error:"denied"});assert.equal(plain(amountText(1,"XAF","en")),"1 FCFA","a refused read changes nothing");
});
test("the currency's own decimals, and no guess where something is missing",()=>{
 assert.equal(currencyDigits("EUR"),2);assert.equal(plain(amountText(123456,"EUR","fr")),"1 234,56 EUR");
 assert.equal(plain(amountText(5000,null,"en")),"5 000");for(const v of [null,undefined,"","x"])assert.equal(amountText(v,"XAF","en"),"—");
});
test("the billing officer's title is French on a French page",()=>assert.equal(frenchRoleTitle("Billing officer"),"Agent de facturation"));
