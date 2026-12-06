import { demoLoginEnabled } from "./demo-login.mjs";

export async function readNoteSignatureWorklist(_request) {
  if (demoLoginEnabled(process.env)) {
    return Response.json({
      items: [
        {
          id: "note-sig-01",
          noteId: "note-sig-01",
          patientId: "11111111-1111-4111-8111-111111111101",
          patientName: "Moussa Diop",
          encounterId: "22222222-2222-4222-8222-222222222201",
          noteType: "ADMISSION_NOTE",
          authorName: "Dr. Amina Diallo",
          updatedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
          status: "AWAITING_SIGNATURE",
        },
        {
          id: "note-sig-02",
          noteId: "note-sig-02",
          patientId: "11111111-1111-4111-8111-111111111102",
          patientName: "Aminata Fall",
          encounterId: "22222222-2222-4222-8222-222222222202",
          noteType: "PROGRESS_NOTE",
          authorName: "Dr. Amina Diallo",
          updatedAt: new Date(Date.now() - 50 * 60_000).toISOString(),
          status: "AWAITING_SIGNATURE",
        },
      ],
      total: 2,
    });
  }
  return Response.json({ error: "clinical_service_not_configured" }, { status: 503 });
}
