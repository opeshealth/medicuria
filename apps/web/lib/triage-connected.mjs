import { demoLoginEnabled } from "./demo-login.mjs";

export async function readActiveAcuityLabels() {
  if (demoLoginEnabled(process.env)) {
    return Response.json({
      policyId: "synthetic-triage-policy-1",
      labels: [
        { code: "RED", rank: 1, en: "Immediate (Red)", fr: "Immédiat (Rouge)" },
        { code: "ORANGE", rank: 2, en: "Very Urgent (Orange)", fr: "Très urgent (Orange)" },
        { code: "YELLOW", rank: 3, en: "Urgent (Yellow)", fr: "Urgent (Jaune)" },
        { code: "GREEN", rank: 4, en: "Standard (Green)", fr: "Standard (Vert)" },
      ],
    });
  }
  return Response.json({ error: "triage_service_not_configured" }, { status: 503 });
}

export async function readQueueAnnotations() {
  if (demoLoginEnabled(process.env)) {
    return Response.json({ items: [], annotations: [] });
  }
  return Response.json({ error: "triage_service_not_configured" }, { status: 503 });
}

export async function writeTriageCommand() {
  return Response.json({ error: "triage_service_not_configured" }, { status: 503 });
}
