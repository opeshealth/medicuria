package org.medicuria.safety;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * The hospital's own words beside a standard list (V1621), such as a further reason why the scanner was not used. The administrator keeps them in the
 * reception and triage settings; the database function reads them, so the same answer stands here and in the trigger that guards the table.
 */
public final class HospitalWords {
 private HospitalWords(){}
 /** The shape of every code, standard or the hospital's own. */
 public static final Pattern CODE=Pattern.compile("^[A-Z][A-Z0-9_]{2,39}$");
 /** Whether the hospital added {@code code} to this list, by the settings in force. {@code list} is the name of the setting, for example scanReasons. */
 public static boolean known(Connection c,TrustedAccessContext a,String list,String code)throws SQLException{
  if(code==null||!CODE.matcher(code).matches())return false;
  return SafetySql.one(c,"SELECT hospital_own_word(?,?,?,?)",r->r.getBoolean(1),a.tenantId(),a.facilityId(),list,code).orElse(false);
 }
}
