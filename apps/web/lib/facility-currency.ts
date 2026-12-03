// Default currency of a new amount on a form. Branch claude/dec-settings supplies the hospital's currency by setting
// data-facility-currency on <html> (or by calling setFacilityCurrency); until then the present default applies. The user can still type another one.
export const PRESENT_CURRENCY="XAF";
let supplied:string|null=null;
export function setFacilityCurrency(code:string|null):void{supplied=code&&/^[A-Z]{3}$/.test(code)?code:null;}
export function facilityCurrency():string{
 if(supplied)return supplied;
 const html=typeof document==="undefined"?undefined:document.documentElement.dataset.facilityCurrency;
 return html&&/^[A-Z]{3}$/.test(html)?html:PRESENT_CURRENCY;
}
