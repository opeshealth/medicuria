import type {KeyboardEvent} from 'react';

/** Keep Tab on visible, enabled controls even when the browser would move focus to its chrome. */
export function containDialogFocus(event:KeyboardEvent<HTMLDialogElement>){
 if(event.key!=="Tab"||event.altKey||event.ctrlKey||event.metaKey)return;
 const dialog=event.currentTarget;
 const controls=Array.from(dialog.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href],[tabindex]'))
  .filter(element=>!element.matches(':disabled,[hidden],[inert]')&&!element.closest('[inert]')&&element.tabIndex>=0&&element.getClientRects().length>0&&getComputedStyle(element).visibility!=="hidden");
 const first=controls[0],last=controls.at(-1);
 if(!first){event.preventDefault();dialog.focus();return;}
 if(event.shiftKey&&(document.activeElement===first||document.activeElement===dialog)){
  event.preventDefault();last?.focus();
 }else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===dialog)){
  event.preventDefault();first.focus();
 }
}

/** Call after showModal(): React's autoFocus runs at mount while a persistent dialog may still be closed. */
export function focusDialogCancel(dialog:HTMLDialogElement|null){
 dialog?.querySelector<HTMLButtonElement>('[data-dialog-cancel]:not(:disabled)')?.focus();
}
