export type Locale="en"|"fr";
export type TreeNode={id:string;key:string;recordType:string;status:string;version:number;title:string;parentRef:string;parentKey:string|null;
 departmentRef:string;effectiveAt:string;versions:number;parentMissing:boolean;inCycle:boolean;children:string[]};
export type Hierarchy={nodes:TreeNode[];roots:string[];truncated:boolean};
export type VisibleRow={node:TreeNode;level:number;hasChildren:boolean;expanded:boolean};
export type Change={field:string;inForce:string;proposed:string};
export type Dependent={module:string;recordType:string;status:string;relation:string;count:number};
export type Publication={publicationId:string;itemId:string;schemaVersion:string;itemVersion:number;effectiveAt:string;publishedAt:string;supersededAt:string|null;kind:string};
export type Impact={itemId:string;key:string;recordType:string;status:string;version:number;proposedEffectiveAt:string;changes:Change[];inForce:Publication|null;
 dependents:Dependent[];descendantKeys:string[];history:Publication[];approval:{action:string;present:boolean;validUntil:string|null}|null;publishBlockers:string[];rollbackAvailable:boolean};
/** Depth-first visible rows. A node reached twice (bad data) is rendered once so the tree always terminates. */
export function visibleRows(tree:Hierarchy,expanded:ReadonlySet<string>):VisibleRow[]{
 const byKey=new Map(tree.nodes.map(n=>[n.key,n]));
 const rows:VisibleRow[]=[];
 const seen=new Set<string>();
 const visit=(key:string,level:number)=>{
  const node=byKey.get(key);
  if(!node||seen.has(key))return;
  seen.add(key);
  const open=expanded.has(key);
  rows.push({node,level,hasChildren:node.children.length>0,expanded:open});
  if(open)node.children.forEach(child=>visit(child,level+1));
 };
 tree.roots.forEach(root=>visit(root,1));
 return rows;
}
export function allKeys(tree:Hierarchy){return tree.nodes.map(n=>n.key);}
export type TreeMove={focus?:string;toggle?:string};
/** WAI-ARIA tree keyboard model over the currently visible rows. */
export function treeKey(rows:VisibleRow[],current:string,key:string):TreeMove|null{
 const at=rows.findIndex(r=>r.node.key===current);
 if(at<0)return null;
 const row=rows[at];
 switch(key){
  case "ArrowDown":return at<rows.length-1?{focus:rows[at+1].node.key}:{};
  case "ArrowUp":return at>0?{focus:rows[at-1].node.key}:{};
  case "Home":return {focus:rows[0].node.key};
  case "End":return {focus:rows[rows.length-1].node.key};
  case "ArrowRight":
   if(!row.hasChildren)return {};
   return row.expanded?{focus:row.node.children.find(c=>rows.some(r=>r.node.key===c))}:{toggle:row.node.key};
  case "ArrowLeft":
   if(row.hasChildren&&row.expanded)return {toggle:row.node.key};
   return row.node.parentKey&&rows.some(r=>r.node.key===row.node.parentKey)?{focus:row.node.parentKey}:{};
  default:return null;
 }
}
export const REVIEWABLE=new Set(["REVIEWED","SERVICE_REVIEWED","PUBLISHED","SERVICE_PUBLISHED","SUPERSEDED"]);
export function actionsFor(status:string):string[]{
 return ({REVIEWED:["PUBLISH"],SERVICE_REVIEWED:["PUBLISH_SERVICE"],PUBLISHED:["SUPERSEDE"],SERVICE_PUBLISHED:["DEPRECATE_SERVICE"],SUPERSEDED:["ROLLBACK"]} as Record<string,string[]>)[status]||[];
}
/** Publication gates apply to publish and rollback only; superseding and deprecating have no evidence gate. */
export function actionBlocked(action:string,impact:Impact){
 return ["PUBLISH","PUBLISH_SERVICE","ROLLBACK"].includes(action)&&(impact.publishBlockers.length>0||(action==="ROLLBACK"&&!impact.rollbackAvailable));
}
export function transitionBody(action:string,impact:Impact,commandId:string){
 const fields:Record<string,string>={};
 if((action==="PUBLISH"||action==="PUBLISH_SERVICE")&&impact.inForce&&impact.inForce.itemId!==impact.itemId)fields.supersedesRef=impact.inForce.itemId;
 return {action,expectedVersion:impact.version,commandId,fields};
}
export const STRINGS={
 en:{opsNav:"Workspace navigation",allModules:"Back to your workspace",tree:"Configuration hierarchy",filter:"Filter by key or title",expandAll:"Expand all",collapseAll:"Collapse all",refresh:"Refresh",loading:"Loading authorized configuration…",empty:"No configuration nodes are recorded for this facility.",
  truncated:"Only the 500 most recently changed records are shown.",parentMissing:"Parent not found",cycle:"Circular parent reference",details:"Node details",key:"Key",type:"Type",status:"Status",version:"Version",versions:"Recorded versions",parent:"Parent reference",department:"Department",effective:"Effective",open:"Open configuration node",noSelection:"Select an item to see its details.",
  signin:"Verified staff sign-in required",signinLink:"Sign in with hospital identity",unavailable:"Hospital operations temporarily unavailable",forbidden:"You do not have access to this information.",
  queue:"Changes awaiting decision",queueEmpty:"No reviewed or published configuration is available.",changes:"Changed values",noChanges:"No differences from the version in force.",field:"Field",inForce:"In force",proposed:"Proposed",dependents:"Dependent workflows",noDependents:"No open dependent records were found.",module:"Module",type2:"Type",relation:"Relation",count:"Count",descendants:"Affected child nodes",none:"None",
  approval:"Impact approval",approvalPresent:"Independent approval recorded, valid until",approvalMissing:"No valid independent approval is recorded for this version.",approvalNotNeeded:"No approval step applies in this state.",blockers:"Publication blockers",history:"Publication history and rollback",published:"Published",superseded:"Superseded",kind:"Kind",schema:"Schema version",effectiveProposed:"Proposed effective time",immediately:"On publication",
  confirmTitle:"Confirm this configuration decision",confirmBody:"This records an audited decision for {key} at version {version}. The server checks permission, independent approval and version before applying it.",confirm:"Confirm",cancel:"Cancel",busy:"Processing…",done:"Decision recorded.",failed:"Not completed: ",action_PUBLISH:"Publish reviewed configuration",action_PUBLISH_SERVICE:"Publish reviewed service",action_SUPERSEDE:"Withdraw publication",action_DEPRECATE_SERVICE:"Retire service",action_ROLLBACK:"Roll back to this version",
  blocker_impact_approval_missing:"An independent impact approval is required.",blocker_change_impact_required:"A reviewed impact summary is required.",blocker_effective_date_precedes_prior_publication:"The effective time is earlier than a prior publication.",blocker_invalid_effective_at:"The effective time is not valid."},
 fr:{opsNav:"Navigation de l’espace de travail",allModules:"Retour à votre espace de travail",tree:"Hiérarchie de configuration",filter:"Filtrer par clé ou titre",expandAll:"Tout développer",collapseAll:"Tout réduire",refresh:"Actualiser",loading:"Chargement de la configuration autorisée…",empty:"Aucun nœud de configuration n'est enregistré pour cet établissement.",
  truncated:"Seuls les 500 enregistrements modifiés le plus récemment sont affichés.",parentMissing:"Parent introuvable",cycle:"Référence parente circulaire",details:"Détails du nœud",key:"Clé",type:"Type",status:"Statut",version:"Version",versions:"Versions enregistrées",parent:"Référence parente",department:"Service",effective:"Entrée en vigueur",open:"Ouvrir le nœud de configuration",noSelection:"Sélectionnez un élément pour afficher ses détails.",
  signin:"Connexion du personnel vérifiée requise",signinLink:"Se connecter avec l'identité hospitalière",unavailable:"Opérations hospitalières temporairement indisponibles",forbidden:"Vous n'avez pas accès à ces informations.",
  queue:"Modifications en attente de décision",queueEmpty:"Aucune configuration révisée ou publiée n'est disponible.",changes:"Valeurs modifiées",noChanges:"Aucune différence avec la version en vigueur.",field:"Champ",inForce:"En vigueur",proposed:"Proposé",dependents:"Processus dépendants",noDependents:"Aucun enregistrement dépendant ouvert n'a été trouvé.",module:"Module",type2:"Type",relation:"Relation",count:"Nombre",descendants:"Nœuds enfants concernés",none:"Aucun",
  approval:"Approbation de l'impact",approvalPresent:"Approbation indépendante enregistrée, valable jusqu'au",approvalMissing:"Aucune approbation indépendante valide n'est enregistrée pour cette version.",approvalNotNeeded:"Aucune étape d'approbation ne s'applique dans cet état.",blockers:"Obstacles à la publication",history:"Historique des publications et retour arrière",published:"Publié",superseded:"Remplacé",kind:"Nature",schema:"Version du schéma",effectiveProposed:"Entrée en vigueur proposée",immediately:"À la publication",
  confirmTitle:"Confirmer cette décision de configuration",confirmBody:"Ceci enregistre une décision auditée pour {key} à la version {version}. Le serveur vérifie l'autorisation, l'approbation indépendante et la version avant de l'appliquer.",confirm:"Confirmer",cancel:"Annuler",busy:"Traitement…",done:"Décision enregistrée.",failed:"Non effectué : ",action_PUBLISH:"Publier la configuration révisée",action_PUBLISH_SERVICE:"Publier le service révisé",action_SUPERSEDE:"Retirer la publication",action_DEPRECATE_SERVICE:"Retirer le service",action_ROLLBACK:"Revenir à cette version",
  blocker_impact_approval_missing:"Une approbation indépendante de l'impact est requise.",blocker_change_impact_required:"Un résumé d'impact révisé est requis.",blocker_effective_date_precedes_prior_publication:"L'entrée en vigueur précède une publication antérieure.",blocker_invalid_effective_at:"L'entrée en vigueur n'est pas valide."}
} as const;
export type Strings=Record<keyof typeof STRINGS.en,string>;
