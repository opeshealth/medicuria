/**
 * What a new hospital reads on an empty stock or buying page: the first thing to set up and where. An empty list is normal at the start, so it is
 * never shown as a fault. Words only: who may do the step stays decided by the service.
 */
const START:Record<string,[string,string]>={
 items:["No item is registered yet. The stock office adds the first one here with “New item”.","Aucun article n’est encore enregistré. Le magasin ajoute le premier ici avec « Nouvel article »."],
 "stores-and-bins":["No bin is registered yet. The stock office adds the store first, then its bins, on this page.","Aucun casier n’est encore enregistré. Le magasin ajoute d’abord le magasin, puis ses casiers, sur cette page."],
 "batches-and-expiry":["No batch is in stock yet. A batch appears here once goods are received.","Aucun lot n’est encore en stock. Un lot apparaît ici dès que des marchandises sont reçues."],
 reorder:["No item is at or below its reorder point. An item without a reorder point never appears here: set it in the list of items.","Aucun article n’est au seuil de commande ou en dessous. Un article sans seuil n’apparaît jamais ici : fixez-le dans la liste des articles."],
 kits:["No kit is set up yet.","Aucun kit n’est encore défini."],
 "ward-par-levels":["No par level is set yet. The stock office sets how much each department keeps in its cupboard.","Aucune dotation n’est encore fixée. Le magasin fixe ce que chaque service garde dans son armoire."],
 "receiving-queue":["Nothing has been received yet. Goods are received from an order that was sent to a supplier.","Rien n’a encore été reçu. On réceptionne à partir d’une commande envoyée à un fournisseur."],
 suppliers:["No supplier is registered yet. Purchasing registers the first one; it must be approved before anything is ordered from it.","Aucun fournisseur n’est encore enregistré. Les achats enregistrent le premier ; il doit être approuvé avant toute commande."],
 "purchase-requisitions":["No purchase request yet.","Aucune demande d’achat pour l’instant."],
 "purchase-orders":["No order yet. An order starts from an approved purchase request.","Aucune commande pour l’instant. Une commande part d’une demande d’achat approuvée."],
 quotations:["No purchase request to compare yet. Quotations are kept with a purchase request.","Aucune demande d’achat à comparer pour l’instant. Les devis sont rattachés à une demande d’achat."],
 budgets:["No budget is set yet. Purchasing sets the first one here.","Aucun budget n’est encore fixé. Les achats fixent le premier ici."],
};
/** The words of an empty page, or null when its usual line says enough. */
export const startWords=(page:string,fr:boolean):string|null=>START[page]?.[fr?1:0]??null;

/** Lists a form chooses from: what is missing, and the page where it is added. */
const LISTS:Record<string,[string,string,string]>={
 items:["No item is registered yet.","Aucun article n’est encore enregistré.","/workforce/stores/items"],
 batch:["No batch is on the shelf yet. Goods must be received first.","Aucun lot n’est encore en rayon. Il faut d’abord recevoir des marchandises.","/workforce/stores/receiving-queue"],
 bins:["No bin is registered yet.","Aucun casier n’est encore enregistré.","/workforce/stores/stores-and-bins"],
 stores:["No store is registered yet.","Aucun magasin n’est encore enregistré.","/workforce/stores/stores-and-bins"],
 units:["No department is known to the stores yet. The administrator sets up the departments.","Aucun service n’est encore connu du magasin. L’administrateur définit les services.",""],
 suppliers:["No supplier is registered yet.","Aucun fournisseur n’est encore enregistré.","/workforce/procurement/suppliers"],
 orders:["No order exists yet. An order starts from an approved purchase request.","Aucune commande n’existe encore. Une commande part d’une demande d’achat approuvée.","/workforce/procurement/purchase-orders"],
 "open-orders":["No order is waiting for delivery. Goods are received from an order that was sent to a supplier.","Aucune commande n’attend de livraison. On réceptionne à partir d’une commande envoyée à un fournisseur.","/workforce/procurement/purchase-orders"],
};
export type Gap="empty"|"failed";
/** Why a choice of a form is empty. A list that could not be read is never called empty. */
export function gapWords(list:string,why:Gap,fr:boolean):{text:string;href:string}|null{
 const known=LISTS[list];if(!known)return null;
 return why==="empty"?{text:known[fr?1:0],href:known[2]}
  :{text:fr?"Une liste de ce formulaire n’a pas pu être lue. Fermez-le et rouvrez-le.":"A list of this form could not be read. Close it and open it again.",href:""};
}

type Shown={state:string;stale?:boolean};
const refused=(r:unknown)=>{const x=r as {kind?:string;status?:number;f?:{kind?:string}},k=x.kind??x.f?.kind;return k==="login"||k==="denied"||x.status===401||x.status===403;};
/**
 * The answer of a page that reads itself again every minute. One slow or lost answer must not turn a good list into an error: the rows stay and are
 * marked as older. A refusal (signed out, right taken away) always replaces them.
 */
export function keepShown<R extends Shown>(before:R,now:R):R{
 return before.state==="ok"&&now.state==="failed"&&!refused(now)?{...before,stale:true}:now;
}
export const staleWords=(fr:boolean)=>fr?"La dernière mise à jour n’a pas abouti : vous voyez la liste lue auparavant. La page réessaie d’elle-même."
 :"The last update did not come through: you see the list as it was read before. The page tries again by itself.";
