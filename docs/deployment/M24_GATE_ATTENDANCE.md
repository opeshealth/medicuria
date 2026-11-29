# Hospital gate attendance

The staff member chooses entry or exit, then scans the QR on the gate desk or wall. The signed-in staff app submits the crossing against the employee linked to that account. An attendant can use an enrolled phone to scan an employee's issued badge instead. The employee can use this route without a phone. At the gate, the attendant checks the printed badge against the person presenting it before scanning. HR can revoke a lost badge and issue a replacement.

## Facility provisioning

1. Apply the M24 migrations, including `V004__m24_gate_attendance.sql`. Configure the workforce identity service to issue facility-scoped HR permissions for staff and attendants. Confirm the staff ID on the HR record before issuing a badge or linking a self-service account.
2. Select a dedicated gate host on the hospital LAN. Configure internal DNS, trusted HTTPS, reliable time and the actual on-site client subnets. Permit direct connections from those subnets to the listener. Keep WAN, remote-access VPN, guest networks and proxy gateways outside the admitted address ranges. The listener checks the direct peer address. A shared proxy or a NAT that combines off-site and on-site clients removes that distinction.
3. Issue a server TLS certificate matching the witness DNS name. Store its key and chain in a PKCS12 keystore. Use a separate PKCS12 truststore containing the CA that issues attendant handset certificates. Install a unique client-authentication certificate and its private key using the hospital's managed-device enrollment on each attendant phone. Confirm the selected browser or native build actually presents the certificate to the witness. Staff scanning the posted code need only trust the server certificate.
4. Generate a dedicated Ed25519 signing key for this facility. Keep the PKCS8 DER private key readable only by the witness service identity. Using the hospital's database provisioning identity, configure that facility's row in `synqoria_hr.gate_authorities` with the exact HTTPS witness origin and the base64 encoding of the signing public key's X.509 SubjectPublicKeyInfo DER. Configure the intended cell and facility together. The HR runtime has read-only access to this table.
5. Generate a random UUID for each posted gate. Encode the exact text `SYNQORIA:GATE:1:<lowercase-uuid>` as a QR on the poster and enroll the same UUID in the witness configuration. Record which poster belongs to which gate. For each attendant handset, enroll the lowercase SHA-256 fingerprint of its DER leaf certificate and the gate at which it will be used.

The service reads a Java properties file. Replace every bracketed value with the facility's assigned value. The web origin and witness origin are independent. Enter origins without a trailing slash.

```properties
webOrigin=https://<workforce-web-host>
bindAddress=<gate-host-LAN-address>
port=<witness-port>
allowedClientNetworks=<on-site-CIDR>,<other-on-site-CIDR>
tlsKeyStore=/etc/synqoria/gate/server.p12
terminalTrustStore=/etc/synqoria/gate/attendant-ca.p12
signingKeyDer=/etc/synqoria/gate/signing-key.pk8
gate.<poster-uuid>=NORTH
terminal.<certificate-sha256-fingerprint>=NORTH
```

Gate labels accept 1–46 ASCII letters, digits, underscores or hyphens. A self scan signs the enrolled poster UUID. An attendant scan signs the gate label with a terminal prefix. Each proof covers a short-lived HR challenge bound to the command, operator, facility and requested action. The network status probe returns a nonce and never writes attendance.

## Package and start the witness

From `services/hr-payroll-core`, use the compiled classes from the same Java 25 build that produced the HR service.

```sh
jar --create --file m24-gate-witness.jar --main-class org.synqoria.hr.gate.GateWitness -C target/classes org/synqoria/hr/gate
java -jar m24-gate-witness.jar /etc/synqoria/gate/witness.properties
```

Inject `SYNQORIA_GATE_STORE_PASSWORD` through the service manager's secret facility when starting the process. Both PKCS12 stores use that password. Run the process as a dedicated local identity and persist its start command with the site's service manager. Configure handset trust, camera permission and local-network access for the selected app. Keep clocks on the witness and HR service synchronized. Changes to enrollment, TLS stores or signing keys take effect after restarting the witness. For signing-key rotation, coordinate the facility's public-key update with the cutover and repeat the crossing test.

## Handover at the actual gate

| Exercise | What to verify |
| --- | --- |
| Staff self check-in, then check-out | A staff phone can read the posted QR. The app confirms each requested movement and the two timestamps appear against that staff ID. Repeat with the attendee entering by poster and exiting by badge. |
| Attendant records a phone-free employee | At the gate, the attendant uses the enrolled phone, checks the badge and scans entry and exit. HR shows the employee as the subject and the attendant as the recording operator. |
| Interrupted request or repeated scan | Use the application's retry on an unconfirmed crossing. Check the result and confirm HR has a single crossing for the intended movement. |
| Wrong site or phone | A poster from another facility, an ordinary phone trying to act as the gate terminal and a revoked staff badge must each fail. Confirm the attendance history is unchanged. |
| Off-site access | Verify the witness cannot be reached through guest Wi-Fi, mobile data and remote VPN. Test from the actual network boundaries that staff can use. |
| Missed exit and Wi-Fi loss | Disconnecting from Wi-Fi can make network status unverified. Confirm that the last recorded entry stays open. Report a missed exit to HR for review before payroll approval. |
| Lost device or replaced poster | Remove the handset's fingerprint or retired poster UUID from configuration and restart the listener. Revoke the handset's certificates and access according to hospital policy. Verify the old item fails and its enrolled replacement succeeds. |

Record the HR build revision, handset model and app version, network used, gate, test operator, result and review date. A fixed printed QR can be photographed. The self-service evidence shows a valid posted code was submitted from an admitted network. Its ability to locate the person depends on the network boundary and how the hospital supervises the gate. Attendance reports the last recorded crossing. Continuous physical presence requires separate evidence.
