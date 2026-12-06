import { demoLoginEnabled } from "./demo-login.mjs";

const unconfigured = () => Response.json({ error: "observation_service_not_configured" }, { status: 503 });

export async function listAlerts() {
  if (demoLoginEnabled(process.env)) {
    return Response.json({
      items: [
        {
          id: "obs-alert-1",
          patientId: "11111111-1111-4111-8111-111111111101",
          patientName: "Moussa Diop",
          code: "SPO2",
          value: "89",
          unit: "%",
          severity: "CRITICAL",
          observedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
          status: "OPEN",
        },
      ],
      total: 1,
    });
  }
  return unconfigured();
}

export async function changeAlert() { return unconfigured(); }
export async function listPolicies() { return demoLoginEnabled(process.env) ? Response.json({ items: [], total: 0 }) : unconfigured(); }
export async function proposePolicy() { return unconfigured(); }
export async function decidePolicy() { return unconfigured(); }
export async function listQuarantine() { return demoLoginEnabled(process.env) ? Response.json({ items: [], total: 0 }) : unconfigured(); }
export async function reenterQuarantine() { return unconfigured(); }
export async function resolveQuarantine() { return unconfigured(); }
export async function facilitySettings() {
  return demoLoginEnabled(process.env)
    ? Response.json({ configured: true, timeZone: "Africa/Dakar" })
    : unconfigured();
}
