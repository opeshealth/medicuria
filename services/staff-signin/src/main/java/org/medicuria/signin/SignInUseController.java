package org.medicuria.signin;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Whether anybody ever signed in with a staff ID, for the HR service (contracts/openapi/medicuria-staff-signin-leaving-v1.yaml; HR side:
 * StaffRemovalService). HR removes a staff record that was made by mistake only when nobody ever used it; a record that was used leaves through
 * the leaving case and keeps everything. Two booleans only: no name, no secret, no right, no date.
 *
 * <p>Caller: the HR service only, with the secret of its leaving orders (MEDICURIA_SIGNIN_LEAVING_SECRET). Read from the sign-in log of this
 * hospital, which is only ever added to.
 */
@RestController
class SignInUseController {
  private static final Pattern REF = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  /** The kinds of the sign-in log that only a person who got in can leave behind. */
  static final String USED = "'SIGNIN_GRANTED','FIRST_SIGNIN_COMPLETED','SCREEN_UNLOCKED','PIN_STEP_UP_GRANTED','SIGNED_OUT'";

  /** What the sign-in database knows; a seam for the tests. */
  interface Use {
    /** {has sign-in, ever signed in} for the staff ID, or for the account when no staff ID is given. */
    boolean[] of(UUID cell, String staffId, UUID person) throws Exception;
  }

  private final java.util.function.Supplier<UUID> cell;
  private final Use use;
  private final String secret;

  @Autowired
  SignInUseController(SignInServer server) {
    this(server::cell, new StoreUse(server::store), System.getenv().getOrDefault("MEDICURIA_SIGNIN_LEAVING_SECRET", ""));
  }
  SignInUseController(java.util.function.Supplier<UUID> cell, Use use, String secret) { this.cell = cell; this.use = use; this.secret = secret; }

  private static ResponseEntity<String> answer(int status, Map<String, ?> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }
  private static UUID ref(String s) { return s != null && REF.matcher(s).matches() ? UUID.fromString(s) : null; }

  /** Only the HR service may ask, and only about this hospital. A fault answers 503, so HR never takes silence for "never used". */
  @GetMapping("/internal/workforce/sign-in-use")
  ResponseEntity<String> signInUse(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "cell_id", required = false) String cellId, @RequestParam(value = "staff_id", required = false) String staffId,
      @RequestParam(value = "user_ref", required = false) String userRef) {
    if (!LeavingAccessController.hrCaller(secret, auth)) return answer(401, Map.of("error", "unauthorized"));
    UUID person = ref(userRef);
    boolean byId = staffId != null && !staffId.isEmpty();
    if ((byId && !StaffId.isValid(staffId)) || (userRef != null && !userRef.isEmpty() && person == null) || (!byId && person == null))
      return answer(400, Map.of("error", "invalid_request"));
    try {
      UUID home = cell.get();
      if (!home.equals(ref(cellId))) return answer(403, Map.of("error", "scope_denied"));
      boolean[] known = use.of(home, byId ? staffId : null, person);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("has_sign_in", known[0]);
      out.put("ever_signed_in", known[1]);
      return answer(200, out);
    } catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "sign-in use not read (" + e.getClass().getSimpleName() + ")");
      return answer(503, Map.of("error", "unavailable"));
    }
  }

  /** The sign-in database: the credential by staff ID or by account, then its lines in the log. */
  static final class StoreUse implements Use {
    private final java.util.function.Supplier<CredentialStore> store;
    StoreUse(java.util.function.Supplier<CredentialStore> store) { this.store = store; }
    @Override public boolean[] of(UUID cell, String staffId, UUID person) throws Exception {
      try (var c = store.get().connections().open()) {
        String id = staffId;
        boolean has = false;
        try (var s = c.prepareStatement(staffId != null
            ? "SELECT staff_id FROM medicuria_signin.credentials WHERE cell_id=? AND staff_id=?"
            : "SELECT staff_id FROM medicuria_signin.credentials WHERE cell_id=? AND user_ref=?")) {
          s.setObject(1, cell);
          if (staffId != null) s.setString(2, staffId); else s.setObject(2, person);
          try (var r = s.executeQuery()) { if (r.next()) { has = true; id = r.getString(1); } }
        }
        if (id == null) return new boolean[] {false, false};
        // The log is asked even without a credential row: a staff ID that once signed in stays used.
        try (var s = c.prepareStatement("SELECT 1 FROM medicuria_signin.audit WHERE cell_id=? AND staff_id=? AND kind IN(" + USED + ") LIMIT 1")) {
          s.setObject(1, cell); s.setString(2, id);
          try (var r = s.executeQuery()) { return new boolean[] {has, r.next()}; }
        }
      }
    }
  }
}
