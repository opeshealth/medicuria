# Plan: Staff ID and secret PIN — V1

> **Older document.** Parts of it are wrong now. For sign-in today. This plan is finished, read [08-security-and-privacy.md](../spec/08-security-and-privacy.md).

Spec: `SPEC-staff-id-and-pin.md` (approved by the owner 2026-12-09, all recommendations D1–D8).

Order (each slice tested before the next):

1. **Core rules** — `services/staff-signin`: `StaffId` (format, Damm check digit, normalise), `PinPolicy`, `SecretHasher` (argon2id), `SignInLimiter` (5 → 15 min, 10 → admin unlock). Pure Java, unit tests. No behaviour change anywhere.
2. **Database** — staff credential tables (staff ID, password hash, PIN hash, must-set flags, failure counts, locks), per-hospital ID sequence, RLS, audit rows without secrets. Postgres integration tests.
3. **HR onboarding** — `StaffService.onboard` asks the sign-in service for the next ID instead of HR typing one; prefix and PIN settings in the admin panel (settings table accepts the text prefix).
4. **Sign-in service HTTP + OIDC** — staff ID form, password/PIN choice, first-sign-in password+PIN gate before any code is issued, rate limit per address, same message for every refusal. Issues the tokens the web already accepts.
5. **Demo issuer** — same form with demo credentials; persona buttons only when demo mode is on.
6. **Web screens** — My profile shows staff ID and "change PIN"; access admin gets staff ID column, unlock, reset PIN. EN/FR, 320/768/1024/1440 screenshots.
7. **Existing staff** — audited one-off "assign staff IDs" admin action, old numbers kept.

Risks: the live server has 8 GB RAM (one more small Java service); sign-in is the front door, so each slice lands with refusal-path tests.
