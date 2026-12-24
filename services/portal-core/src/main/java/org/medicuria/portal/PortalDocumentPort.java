package org.medicuria.portal;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.medicuria.portal.Rules.Problem;

/** What the portal needs from the store. Every failure is a Problem with the store's own code, or document_store_unavailable. */
public interface PortalDocumentPort {
 Map<String,Object> store(UUID cell,UUID facility,UUID thread,UUID commandId,String fileName,String mediaType,String base64,String sha256);
 Map<String,Object> list(UUID cell,UUID facility,UUID thread);
 PortalDocumentStore.FileBytes file(UUID cell,UUID facility,UUID document);
 /** The patient's signed documents in the archive: itemId, title, language, signedAt. */
 default List<Map<String,Object>> signed(UUID cell,UUID facility,UUID subject){throw new Problem("document_store_not_configured");}
 /** One signed document of this patient with its page (html). Anything that is not exactly that is a Problem. */
 default Map<String,Object> signed(UUID cell,UUID facility,UUID subject,UUID document){throw new Problem("document_store_not_configured");}
 PortalDocumentPort UNAVAILABLE=new PortalDocumentPort(){
  public Map<String,Object> store(UUID c,UUID f,UUID t,UUID k,String n,String m,String b,String s){throw new Problem("document_store_not_configured");}
  public Map<String,Object> list(UUID c,UUID f,UUID t){throw new Problem("document_store_not_configured");}
  public PortalDocumentStore.FileBytes file(UUID c,UUID f,UUID d){throw new Problem("document_store_not_configured");}
 };
}
