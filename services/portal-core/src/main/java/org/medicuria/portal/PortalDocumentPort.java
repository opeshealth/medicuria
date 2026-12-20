package org.medicuria.portal;

import java.util.Map;
import java.util.UUID;
import org.medicuria.portal.Rules.Problem;

/** What the portal needs from the store. Every failure is a Problem with the store's own code, or document_store_unavailable. */
public interface PortalDocumentPort {
 Map<String,Object> store(UUID cell,UUID facility,UUID thread,UUID commandId,String fileName,String mediaType,String base64,String sha256);
 Map<String,Object> list(UUID cell,UUID facility,UUID thread);
 PortalDocumentStore.FileBytes file(UUID cell,UUID facility,UUID document);
 PortalDocumentPort UNAVAILABLE=new PortalDocumentPort(){
  public Map<String,Object> store(UUID c,UUID f,UUID t,UUID k,String n,String m,String b,String s){throw new Problem("document_store_not_configured");}
  public Map<String,Object> list(UUID c,UUID f,UUID t){throw new Problem("document_store_not_configured");}
  public PortalDocumentStore.FileBytes file(UUID c,UUID f,UUID d){throw new Problem("document_store_not_configured");}
 };
}
