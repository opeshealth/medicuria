-- Account recovery ends the person's other sessions (drawing 22, G-S02 done step: "Other sessions on your account have been
-- signed out"). Recovery stamps sessions_valid_after in the same transaction as its CREDENTIAL_RECOVERED audit row; the web
-- server's per-request session check reads it over the back channel (GET /internal/sessions-valid-after) and refuses any session
-- issued before it. NULL means no recovery has happened. Row security on credentials (V003) already confines it to the cell.
BEGIN;
ALTER TABLE medicuria_signin.credentials ADD COLUMN sessions_valid_after timestamptz;
COMMIT;
