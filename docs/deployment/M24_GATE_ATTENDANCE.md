# Hospital gate attendance

The staff member chooses entry or exit, then scans the QR on the gate desk or wall. The signed-in staff app submits the crossing against the employee linked to that account. An attendant can use an enrolled phone to scan an employee's issued badge instead. The employee can use this route without a phone. At the gate, the attendant checks the printed badge against the person presenting it before scanning. HR can revoke a lost badge and issue a replacement.

## Facility provisioning

Give the witness its own DNS hostname. A browser sending the attendant's client certificate includes credentials for the destination host. Host cookies cover all ports, so the workforce application's hostname must stay separate from the witness hostname. Use host-only session cookies for the workforce app.

1. Apply the M24 migrations, including `V004__m24_gate_attendance.sql`. Configure the workforce identity service to issue facility-scoped HR permissions for staff and attendants. Confirm the staff ID on the HR record before issuing a badge or linking a self-service account.
2. Select a dedicated gate host on the hospital LAN. Configure internal DNS, trusted HTTPS, reliable time and the actual on-site client subnets. Permit direct connections from those subnets to the listener. Keep WAN, remote-access VPN, guest networks and proxy gateways outside the admitted address ranges. The listener checks the direct peer address. A shared proxy or a NAT that combines off-site and on-site clients removes that distinction.
3. Issue a server TLS certificate matching the witness DNS name. Store its key and chain in a PKCS12 keystore. Use a separate PKCS12 truststore containing the CA that issues attendant handset certificates. Install a unique client-authentication certificate and its private key using the hospital's managed-device enrollment on each attendant phone. Confirm the selected browser or native build actually presents the certificate to the witness. Staff scanning the posted code need only trust the server certificate.
4. Generate a dedicated Ed25519 signing key for this facility. Keep the PKCS8 DER private key readable only by the witness service identity. Two named operators register the facility's witness: a DBA applies `deploy/production/commissioning/m24_gate_authority.sql` as `medicuria_hr_migrator` and gives each operator a personal login that may set only `medicuria_hr_commissioner`. In a transaction with `SET LOCAL ROLE medicuria_hr_commissioner` and the settings `medicuria.cell` and `medicuria.facility`, the first calls `medicuria_hr_commissioning.propose_gate(id, origin, key, reason, name)` and the second, within 24 hours, `medicuria_hr_commissioning.decide_gate(id, true, name)`. The origin is the exact HTTPS witness origin and the key is the base64 encoding of the signing public key's X.509 SubjectPublicKeyInfo DER. The same steps replace a key. Configure the intended cell and facility together. The HR runtime has read-only access to this table.
5. Generate a random UUID for each posted gate. Encode the exact text `Medicuria:GATE:1:<lowercase-uuid>` as a QR on the poster and enroll the same UUID in the witness configuration. Record which poster belongs to which gate. For each attendant handset, enroll the lowercase SHA-256 fingerprint of its DER leaf certificate and the gate at which it will be used.

The service reads a Java properties file. Replace every bracketed value with the facility's assigned value. The web origin and witness origin are independent. Enter origins without a trailing slash.

```properties
webOrigin=https://<workforce-web-host>
bindAddress=<gate-host-LAN-address>
port=<witness-port>
allowedClientNetworks=<on-site-CIDR>,<other-on-site-CIDR>
tlsKeyStore=/etc/medicuria/gate/server.p12
terminalTrustStore=/etc/medicuria/gate/attendant-ca.p12
signingKeyDer=/etc/medicuria/gate/signing-key.pk8
gate.<poster-uuid>=NORTH
terminal.<certificate-sha256-fingerprint>=NORTH
```

Gate labels accept 1–46 ASCII letters, digits, underscores or hyphens. A self scan signs the enrolled poster UUID. An attendant scan signs the gate label with a terminal prefix. Each proof covers a short-lived HR challenge bound to the command, operator, facility and requested action. The network status probe returns a nonce and never writes attendance.

## Package and start the witness

From `services/hr-payroll-core`, use the compiled classes from the same Java 25 build that produced the HR service.

```sh
jar --create --file m24-gate-witness.jar --main-class org.medicuria.hr.gate.GateWitness -C target/classes org/medicuria/hr/gate
java -jar m24-gate-witness.jar /etc/medicuria/gate/witness.properties
```

Inject `MEDICURIA_GATE_STORE_PASSWORD` through the service manager's secret facility when starting the process. Both PKCS12 stores use that password. Run the process as a dedicated local identity and persist its start command with the site's service manager. Configure handset trust, camera permission and local-network access for the selected app. Keep clocks on the witness and HR service synchronized. Changes to enrollment, TLS stores or signing keys take effect after restarting the witness. For signing-key rotation, coordinate the facility's public-key update with the cutover and repeat the crossing test.

## Handover at the actual gate

| Exercise | What to verify |
| --- | --- |
| Staff self check-in, then check-out | A staff phone can read the posted QR. The app confirms each requested movement and the two timestamps appear against that staff ID. Repeat with the attendee entering by poster and exiting by badge. |
| Attendant records a phone-free employee | At the gate, the attendant uses the enrolled phone, checks the badge and scans entry and exit. HR shows the employee as the subject and the attendant as the recording operator. |
| Interrupted request or repeated scan | Use the application's retry on an unconfirmed crossing. Check the result and confirm HR has a single crossing for the intended movement. |
| Wrong site or phone | A poster from another facility, an ordinary phone trying to act as the gate terminal and a revoked staff badge must each fail. Confirm the attendance history is unchanged. |
| Off-site access | Verify the witness cannot be reached through guest Wi-Fi, mobile data and remote VPN. Test from the actual network boundaries that staff can use. |
| Missed exit and Wi-Fi loss | Disconnecting from Wi-Fi can make network status unverified. Confirm that the last recorded entry stays open. Report a missed exit to HR for review before payroll approval. |
| Lost badge reply | Interrupt the reply while issuing a badge, then retry. The page confirms the issue without showing the code. Issue a replacement and confirm the unseen badge is refused. |
| Ended employment | Terminate a synthetic employee who holds a badge. The badge must fail, and must still fail after a rehire until HR issues a new one. |
| Lost device or replaced poster | Remove the handset's fingerprint or retired poster UUID from configuration and restart the listener. Revoke the handset's certificates and access according to hospital policy. Verify the old item fails and its enrolled replacement succeeds. |

Record the HR build revision, handset model and app version, network used, gate, test operator, result and review date. A fixed printed QR can be photographed. The self-service evidence shows a valid posted code was submitted from an admitted network. Its ability to locate the person depends on the network boundary and how the hospital supervises the gate. Attendance reports the last recorded crossing. Continuous physical presence requires separate evidence.


## Engineering evidence

Backend revision `8b6c9a54cb6a23127912cabaad13debeb0d8548c` and client revision `ac05e92337a4e0651407a52e95d730c3fc24fb12` are on [PR #478](https://github.com/exerateanalytical/medicuria/pull/478). All test people and certificates were synthetic.

| Exercise | Observed result |
| --- | --- |
| Java 25, Maven `verify`, isolated PostgreSQL 18.6 with `MEDICURIA_HR_PG_TEST=1` | 53 passed, 0 failed, 0 errors, 0 skipped. Includes 32 database tests, six signed HTTP tests and 15 domain tests. Employee self-entry and assisted exit produced one completed visit. Concurrent assisted and self entry committed once. |
| `python -m unittest -v tests.test_m24_gate_witness` | Six real HTTPS tests passed. The witness checked LAN peer address, poster enrollment and the attendant’s client certificate. |
| `node --test packages/mobile-runtime/tests/attendance.test.mjs packages/mobile-runtime/tests/runtime.test.mjs` | 23 passed, zero skipped. Covered the two scan formats, grants and same-command retry after a lost reply. |
| `node tests/hr_attendance_capture_persistence.browser.mjs` with Chrome | 21 assertion groups passed with controlled HTTP responses. Chrome decoded the generated poster and badge images, confirmed the employee’s staff ID, tested a lost reply, and checked the French attendant view at 320 px. |
| Nursing, HR frontend and shell suites | Four nursing checks with browser execution enabled, 15 HR frontend checks and 37 shell/home checks passed. The fifteenth HR check verifies refusal of the workforce cookie host even on a different port. |
| `python tests/test_m24_openapi_contract.py` | 67 operations, 29 permissions. |
| Staff mobile build | App TypeScript, Android prebuild and Android/iOS Expo bundle exports passed. Both platforms discovered the gate certificate module. Signed native builds and physical device tests remain open. |

Print an enrolled gate poster with `node tools/m24_gate_poster.mjs <gate-uuid> <new-html-file>`. In the HR staff record, choose **Staff ID badge**, issue the badge for the active employee, and print it. The poster and badge contain different QR formats. Staff ID, entry or exit, and time appear on the confirmed receipt. Wi-Fi loss alone leaves an open entry on the record.


## Badge code handling · 2 December 2026

| Rule | Standard | Behaviour |
| --- | --- | --- |
| Show once, store a hash | OWASP ASVS 5.0, secret handling | The code reaches only the first reply. The idempotency receipt keeps the staff number and revision with a null code. A retry after a lost reply confirms the issue and asks HR for a replacement badge. |
| 128 random bits | OWASP ASVS 5.0, 11.5.1 | All bits of the code come from `SecureRandom`. The printed format is unchanged. |
| End with the employment | OWASP ASVS 5.0, session and token termination | Applying a termination revokes the badge with an audit event. A rehire needs a newly issued badge. |

Both faults were reproduced on PostgreSQL 18.6 before the repair: the receipt retained the code, and a badge from an ended employment recorded a crossing after a rehire. After the repair, Maven `verify` ran 54 tests with no failure or skip (33 database, six signed HTTP, 15 domain). The controlled Chrome suite passed 22 assertion groups, and the gate witness suite passed six tests. The earlier test that expected a replay to return the code now expects it to be withheld. Badges issued before this change keep their stored receipts: reissue them and remove those receipts before any site uses real staff badges.

A visit left open when employment ends stays open. HR records the missing exit through manual attendance.

## Desktop demo verification · 29 November 2026

The desktop demo ran the M24 backend from `8b6c9a54`. Three synthetic staff records were activated through separate HR officer and approver sessions. Two synthetic identities received facility-scoped grants. The third employee has a printed badge and no login. Source revision `3c785579a085162ccef5f02f791a2496ab39e198` includes the browser’s dedicated-host check.

| Demo identity | Staff ID | Confirmed workflow |
| --- | --- | --- |
| Attendance employee | `DEMO-GATE-EMP` | Signed in through the normal OIDC picker and scanned the posted QR for entry and exit. |
| Gate attendant | `DEMO-GATE-ATT` | Signed in separately. The enrolled demo client certificate authenticated its scan of the phone-free employee’s badge for entry and exit. |
| Phone-free employee | `DEMO-GATE-CARD` | HR issued the first badge from the employee’s record. Both assisted scans were attributed to this staff ID. |

Chrome decoded generated QR images through a test camera. Requests reached the deployed web proxy, real TLS witness, HR service and PostgreSQL 18.6. Each of four crossings returned HTTP 200 at intent, witness and punch. A database read found the two closed visits, each linked to one `DEVICE` attendance record in `CAPTURED` state with matching clock-in and clock-out times. Each employee’s card and visit were synthetic. Physical cameras, printers, managed handsets and an actual hospital network still require site verification.

The local launchers under `C:\medicuria\local-run\attendance-demo` open separate Chrome sessions for staff and attendants. The `print` subfolder holds the gate poster and the phone-free employee’s badge. These launchers resolve the dedicated demo gate hostname to loopback. The attendant launcher also presents the private demo client certificate. The desktop setup stores the certificate locally and leaves existing staff grants intact. The existing native demo client has a shared audience allowlist, so the demonstration used the workforce web app.

## Overlapping attendance · 3 December 2026

Approving an 08:00–16:00 import and an overlapping 12:00–16:00 manual record used to pay 12 hours for eight worked. Migration `V005__m24_attendance_counted_once.sql` and the HR service now count each worked minute once.

| Rule | Standard | Behaviour |
| --- | --- | --- |
| Closed-open intervals | SQL:2011 application-time periods | A shift that ends when the next one starts does not overlap it. Split and overnight shifts are unaffected. |
| One approval per worked minute | NIST SP 800-53 AC-5, separation of duties | Approval is refused with `409 attendance_overlap` and names the approved record. PostgreSQL repeats the check under a per-employee lock, so concurrent approvals have one winner. |
| Explicit resolution | NIST SP 800-53 AU-2 and AU-12, audit events | The reviewer returns the record with a reason, or attendance staff correct it to the time not already approved. Each step is audited and a correction keeps its link to the original. |
| Shared time paid once | Same closed-open intervals | Hourly pay uses the union of the approved intervals. Time also filed under an earlier work date, including an earlier pay period, belongs to the earlier one. |

### Records approved before the upgrade

Approved rows are never rewritten. `GET /attendance/overlaps` (`m24:attendance_review`) and the M24-S04 screen list up to 100 pairs, newest first, with the full total. Confidential staff appear only to reviewers with that grant.

A run calculated before V005 that contains such an overlap for an hourly employee cannot be approved or sent for payment. Reject it, or reverse it, then calculate again. If some payments in the run are already confirmed, only the affected employees are held back. Pay them through an approved adjustment in a later period. For a period already paid, compare the payslip with the listed overlap and use an approved pay adjustment for any difference.

Apply V005 with the HR service stopped, then start the matching service version. An older service version cannot create payroll runs after V005.

### Evidence

On disposable PostgreSQL 18.6 with the restricted runtime role, three new tests failed on the unfixed code: both overlapping approvals succeeded, one after the other and concurrently. With V005, Maven `verify` ran 59 tests with no failure or skip (38 database, six signed HTTP, 15 domain). The example pays eight hours. V005 also applied as a non-superuser owner to a V004 database holding two overlapping approved rows, and left those rows unchanged. The HR frontend suite passed 15 tests and the OpenAPI check matched 68 operations. Holding back only the affected employees in a partly confirmed run has no automated test of its own. The M24-S04 changes have not been opened in a browser. All data was synthetic.
