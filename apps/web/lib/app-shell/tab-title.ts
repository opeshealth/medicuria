/**
 * The name on the browser tab of every staff page, kept in one place: AppShell calls it whenever the open page changes. Many drawn pages are views of
 * one address (/workforce?desk=patients), and the server gives that address one title: every page of the reception was called "My work". The tab
 * takes the words of the menu line, or fixed words below. It never reads the page or the record, so a patient's name cannot reach the tab,
 * the browser's history or the name of a printed file.
 */
type Lang="en"|"fr";
type MenuLine={label:string;href:string};
/** Views that no menu line opens: they are reached from a button of another page. */
const OFF_MENU:Record<string,Record<Lang,string>>={"/workforce?desk=identify":{en:"Confirm identity",fr:"Confirmer l’identité"}};

/** The title for the open page, or null when the page's own title from the server is the right one: the home, or a page below a menu line. */
export function menuTabTitle(page:string,line:MenuLine|null,lang:Lang):string|null{
 const here=new URL(page,"https://medicuria.invalid"),desk=here.searchParams.get("desk");
 const own=desk?OFF_MENU[here.pathname+"?desk="+desk]?.[lang]:undefined;
 const name=own??(line&&new URL(line.href,here).pathname===here.pathname?line.label:null);
 return name?name+" · Medicuria":null;
}

/** own: the title the page itself gave; given: the title written here. */
export type KeptTitle={own:string|null;given:string|null};
/** Writes the wanted title. With null it puts the page's own title back, because React does not write again a title that stayed the same for it. */
export function keepTabTitle(doc:{title:string},wanted:string|null,kept:KeptTitle):void{
 if(doc.title!==kept.given)kept.own=doc.title;
 const next=wanted??kept.own;
 if(next&&doc.title!==next)doc.title=next;
 kept.given=wanted;
}
