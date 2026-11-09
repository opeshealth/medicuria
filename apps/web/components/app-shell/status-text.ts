import type {ModuleStatus} from "../../lib/app-shell/module-status.mjs";

export const STATUS_LABEL:Record<"en"|"fr",Record<ModuleStatus,string>>={
 en:{available:"Available",off:"Switched off",setup:"Needs setup",role:"Your role has no access",unreachable:"Unreachable",check:"Checked when opened",signin:"Sign in"},
 fr:{available:"Disponible",off:"Désactivé",setup:"À configurer",role:"Votre rôle n’a pas accès",unreachable:"Injoignable",check:"Vérifié à l’ouverture",signin:"Connexion requise"},
};
export const STATUS_HINT:Record<"en"|"fr",Record<ModuleStatus,string>>={
 en:{available:"Your session holds a permission for this module.",off:"Off on this deployment until enabled with a written authorization.",setup:"A service or setting is missing on this deployment.",role:"Your signed-in role has no permission for this module.",unreachable:"The identity service did not answer for this module.",check:"The server decides access when you open a screen.",signin:"Sign in to see whether you have access."},
 fr:{available:"Votre session détient une permission pour ce module.",off:"Désactivé sur ce déploiement jusqu’à activation avec une autorisation écrite.",setup:"Un service ou un paramètre manque sur ce déploiement.",role:"Votre rôle connecté n’a aucune permission pour ce module.",unreachable:"Le service d’identité n’a pas répondu pour ce module.",check:"Le serveur décide de l’accès à l’ouverture d’un écran.",signin:"Connectez-vous pour savoir si vous avez accès."},
};
