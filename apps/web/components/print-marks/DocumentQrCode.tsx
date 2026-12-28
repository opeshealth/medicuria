"use client";
/** QR code of a printed document, for its check. A sample or preview is marked as such. */
import {useMemo} from "react";
import qrcode from "qrcode-generator";
import {formReference} from "../../lib/app-shell/workforce-routes.mjs";

type Locale = "en" | "fr";

export interface DocumentQrCodeProps {
  /** Canonical template or report identifier (e.g., P04, DOC-M08-01, REP-DAILY). */
  templateId: string;
  /** Document title for accessible alt text. */
  title: string;
  /** Optional record reference UUID or report run ID when bound to a live record. */
  reference?: string | null;
  /** Document verification status tag. */
  mode?: "sample" | "preview" | "report" | "issued";
  /** Optional SHA-256 content fingerprint (or deterministic code derived from templateId + ref). */
  digest?: string | null;
  /** Display locale. */
  locale: Locale;
  /** Compact inline variant for thermal receipts, labels, or cards. */
  compact?: boolean;
}

/** Deterministic lightweight 16-hex verification tag when no backend SHA-256 digest is present. */
function stableFingerprint(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

const LABELS = {
  en: {
    heading: "Document verification QR",
    sample: "Template verification code",
    preview: "Live preview verification",
    report: "Report verification QR",
    issued: "Verified document QR",
    ref: "Ref",
    code: "Code",
    hash: "Check",
    scanHint: "Scan to verify template identity & provenance.",
    alt: "Verification QR code for",
  },
  fr: {
    heading: "Code QR de vérification",
    sample: "Code de vérification du modèle",
    preview: "Vérification de l’aperçu en direct",
    report: "Code QR du rapport",
    issued: "Code QR de document vérifié",
    ref: "Réf.",
    code: "Code",
    hash: "Empreinte",
    scanHint: "Scanner pour vérifier l’identité et la provenance du document.",
    alt: "Code QR de vérification pour",
  },
} as const;

/** QR code of a document, drawn in the browser; nothing is sent to an outside service. A sample says that it is one. */
export function DocumentQrCode({
  templateId,
  title,
  reference,
  mode = "sample",
  digest,
  locale,
  compact = false,
}: DocumentQrCodeProps) {
  const t = LABELS[locale];
  const refValue = reference?.trim() || "TEMPLATE";
  // The readable reference only: an internal form or module code is never printed (it stays in the QR payload for verification).
  const shownCode = formReference(templateId);
  const shortHash = useMemo(() => {
    if (digest && digest.trim().length >= 8) return digest.trim().slice(0, 16).toUpperCase();
    return stableFingerprint(`${templateId}|${refValue}|${mode}`).toUpperCase();
  }, [digest, mode, refValue, templateId]);

  const payload = useMemo(() => {
    const params = new URLSearchParams({
      doc: templateId,
      ref: refValue,
      mode: mode.toUpperCase(),
      chk: shortHash,
    });
    return `https://medicuria.com/verify?${params.toString()}`;
  }, [mode, refValue, shortHash, templateId]);

  const dataUrl = useMemo(() => {
    try {
      const qr = qrcode(0, "M");
      qr.addData(payload);
      qr.make();
      return qr.createDataURL(4, 2);
    } catch {
      return "";
    }
  }, [payload]);

  if (!dataUrl) return null;

  return (
    <aside
      className={`syn-doc-qr-box${compact ? " is-compact" : ""}`}
      data-qr-payload={payload}
      aria-label={`${t.heading}: ${title}`}
    >
      <img
        src={dataUrl}
        alt={`${t.alt} ${title}`}
        width={compact ? 64 : 84}
        height={compact ? 64 : 84}
        className="syn-doc-qr-img"
      />
      <div className="syn-doc-qr-meta" data-lines="">
        <strong>{t[mode]}</strong>
        {shownCode ? (
          <span>
            {t.code}: <code>{shownCode}</code>
          </span>
        ) : null}
        {reference ? (
          <span>
            {t.ref}: <code>{reference.length > 18 ? reference.slice(0, 18) + "…" : reference}</code>
          </span>
        ) : null}
        <span>
          {t.hash}: <code>{shortHash}</code>
        </span>
        {!compact && <small>{t.scanHint}</small>}
      </div>
    </aside>
  );
}
