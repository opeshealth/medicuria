"use client";
/** "Is this receipt or invoice real?": the public page /verify and the staff page "Check a document". Asks the billing service through
 * /api/operations/billing-and-cashier/verify. It shows the service's answer as it is; a document that could not be checked is never called genuine. */
import jsQR from "jsqr";
import {Camera,CheckCircle2,QrCode,Search,ShieldAlert,ShieldX,Upload,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {call} from "../../lib/billing-and-cashier/client";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {translate} from "../../lib/billing-and-cashier/i18n";
import {showTime} from "../../lib/facility-profile";
import {styles,useBilling,useBillingFlow} from "./ui";

/** The verification answer: the service's own field names (documentId, generatedAt, verificationCode, contentDigest) and the names this panel shows. */
type VerifyResult = {
  status?: string;
  found?: boolean;
  documentId?: string;
  docNumber?: string;
  /** The receipt or invoice number printed on the paper. */
  documentNumber?: string;
  /** Where the receipt or invoice stands now: PAID, REFUND_REQUESTED, REFUND_APPROVED, REFUNDED, ISSUED, SETTLED, DISPUTED or CANCELLED. */
  recordState?: string;
  patientRef?: string;
  patientName?: string;
  /** COUNTER_SALE: a pharmacy counter sale. The paper names its customer, and no patient. */
  accountKind?: string;
  customerName?: string;
  amountMinor?: number;
  currency?: string;
  /** Other documents that carry the same number (receipts and invoices are numbered separately). */
  alternatives?: {docCode?: string; documentNumber?: string; lookup?: string}[];
  docCode?: string;
  generatedAt?: string;
  issuedAt?: string;
  copyNo?: number;
  duplicate?: boolean;
  verificationCode?: string;
  signature?: string;
  contentDigest?: string;
  sha256?: string;
  recent?: VerifyResult[];
};

const L = {
  en: {
    languageLabel: "Language",
    title: "Official Document & QR Code Authenticity Verification",
    subtitle: "Scan a printed Medicuria QR code (camera or image upload) or enter the Document Number and Verification Code to verify authenticity.",
    // The billing check answers only signed-in staff (contract BillingApi_get_verify): the answer carries what the hospital knows of the paper.
    staffOnly: "The answer is given to signed-in hospital staff only. Without a staff sign-in, show the paper to the hospital's cashier, who checks it for you.",
    docLabel: "Document Number",
    docPlaceholder: "Document number printed on the paper",
    sigLabel: "Verification Code (optional)",
    sigPlaceholder: "e.g. A1B2C3D4E5F60708",
    verifyBtn: "Verify document",
    scanCamera: "Scan QR with camera",
    stopCamera: "Stop camera",
    uploadQr: "Upload QR image",
    scanningHint: "Point camera at the QR code on the printed A4 document…",
    qrNoMatch: "No readable QR code found in the selected image.",
    camDenied: "Camera unavailable or permission denied. Upload a QR image or type the document number instead.",
    statusValid: "VALID & AUTHENTIC",
    statusCancelled: "CANCELLED / VOIDED",
    statusMismatch: "SIGNATURE MISMATCH",
    statusNotFound: "DOCUMENT NOT FOUND",
    statusFound: "DOCUMENT ON RECORD — enter the verification code to check it",
    docType: "Document code",
    issuer: "Issuing institution",
    counterparty: "Patient / Counterparty",
    amount: "Document amount",
    issuedAt: "Issued at",
    copyNo: "Print copy #",
    sha256: "SHA-256 fingerprint",
    recentTitle: "Recently Issued & Verifiable Official Documents",
    quickCheck: "Verify",
    checking: "Verifying…",
    signInLink: "Staff sign in",
  },
  fr: {
    languageLabel: "Langue",
    title: "Vérification d'authenticité des documents officiels & QR",
    subtitle: "Scannez le QR code du document imprimé (caméra ou image) ou saisissez le numéro de document et le code de vérification.",
    staffOnly: "La réponse est donnée seulement au personnel connecté de l’hôpital. Sans connexion, montrez le document à la caisse de l’hôpital, qui le contrôle pour vous.",
    docLabel: "Numéro de document",
    docPlaceholder: "Numéro de document imprimé sur le papier",
    sigLabel: "Code de vérification (facultatif)",
    sigPlaceholder: "ex. A1B2C3D4E5F60708",
    verifyBtn: "Vérifier le document",
    scanCamera: "Scanner le QR (caméra)",
    stopCamera: "Arrêter la caméra",
    uploadQr: "Importer image QR",
    scanningHint: "Placez le QR code du document A4 devant la caméra…",
    qrNoMatch: "Aucun QR code lisible détecté dans cette image.",
    camDenied: "Caméra indisponible ou refusée. Importez une image QR ou saisissez le numéro manuellement.",
    statusValid: "DOCUMENT AUTHENTIQUE",
    statusCancelled: "DOCUMENT ANNULÉ",
    statusMismatch: "SIGNATURE INVALIDE",
    statusNotFound: "DOCUMENT INTROUVABLE",
    statusFound: "DOCUMENT ENREGISTRÉ — saisissez le code de vérification pour le contrôler",
    docType: "Type de document",
    issuer: "Établissement émetteur",
    counterparty: "Patient / Tiers",
    amount: "Montant du document",
    issuedAt: "Émis le",
    copyNo: "Exemplaire n°",
    sha256: "Empreinte SHA-256",
    recentTitle: "Documents officiels récents enregistrés",
    quickCheck: "Vérifier",
    checking: "Vérification…",
    signInLink: "Connexion personnel",
  },
} as const;

export function parseQrPayload(raw: string): {doc: string; sig: string} {
  const txt = String(raw || "").trim();
  if (!txt) return {doc: "", sig: ""};
  try {
    const u = txt.startsWith("http") ? new URL(txt) : new URL(txt, "https://medicuria.local");
    const doc = (u.searchParams.get("doc") || "").trim();
    // Copies printed before 20 December 2026 carry the verification code as "code"; later ones as "sig".
    const sig = (u.searchParams.get("sig") || u.searchParams.get("code") || "").trim();
    if (doc) return {doc: doc.toUpperCase(), sig: sig.toUpperCase()};
  } catch {
    /* fallback below */
  }
  if (txt.includes("|")) {
    const [d, s] = txt.split("|");
    return {doc: (d || "").trim().toUpperCase(), sig: (s || "").trim().toUpperCase()};
  }
  return {doc: txt.toUpperCase(), sig: ""};
}

/** The service's answer in the shape this panel shows: document number = the printed receipt or invoice number (the stored copy id when it has none),
 * verification code = first 16 digest characters. A stored copy listed without a status is on record, never "not found". */
export function normalizeVerify(raw: VerifyResult | null | undefined): VerifyResult | null {
  if (!raw || typeof raw !== "object") return null;
  const status = raw.status === "MISMATCH" ? "SIGNATURE_MISMATCH" : String(raw.status ?? (raw.documentId ? "FOUND" : "NOT_FOUND"));
  return {
    status,
    found: status !== "NOT_FOUND",
    documentId: raw.documentId,
    docNumber: String(raw.documentNumber ?? raw.documentId ?? raw.docNumber ?? ""),
    docCode: raw.docCode,
    recordState: raw.recordState,
    patientRef: raw.patientRef,
    patientName: raw.patientName,
    accountKind: raw.accountKind,
    customerName: raw.customerName,
    amountMinor: raw.amountMinor,
    currency: raw.currency,
    alternatives: raw.alternatives,
    issuedAt: raw.generatedAt ?? raw.issuedAt,
    copyNo: raw.copyNo,
    duplicate: raw.duplicate,
    signature: String(raw.verificationCode ?? raw.signature ?? ""),
    sha256: raw.contentDigest ?? raw.sha256,
  };
}

/** Why a check gave no answer, in words. A reason that is not listed is said as "could not be checked", never shown as a code. */
const NO_ANSWER: Record<string, [string, string]> = {
  sign_in_required: ["This check needs a staff sign-in. Ask the hospital's cashier to check the paper.", "Cette vérification demande une connexion du personnel. Demandez à la caisse de l’hôpital de contrôler le document."],
  identity_denied: ["Type the number printed on the paper first.", "Saisissez d’abord le numéro imprimé sur le document."],
  invalid_document_number: ["This is not a document number. Type the number printed on the paper.", "Ce n’est pas un numéro de document. Saisissez le numéro imprimé sur le document."],
  invalid_signature: ["This is not a verification code. Type the 16 characters printed on the paper.", "Ce n’est pas un code de vérification. Saisissez les 16 caractères imprimés sur le document."],
  forbidden: ["Your job does not allow this check.", "Votre fonction ne permet pas cette vérification."],
};
const noAnswer = (code: string, lang: "en" | "fr") =>
  (NO_ANSWER[code] ?? ["The document could not be checked. This does not mean it is false. Try again.", "Le document n’a pas pu être vérifié. Cela ne veut pas dire qu’il est faux. Réessayez."])[lang === "fr" ? 1 : 0];

export function VerifyPanel({publicMode = false, initialDoc = "", initialSig = ""}: {publicMode?: boolean; initialDoc?: string; initialSig?: string}) {
  const billing = useBilling();
  const flow = useBillingFlow();
  // The public page opens in the language of the person (own choice, then the hospital, then the browser), until they choose here.
  const [shellLang] = useShellLanguage();
  const [chosenLang, setPublicLang] = useState<"en" | "fr" | null>(null);
  const publicLang = chosenLang ?? shellLang;
  const lang = publicMode ? publicLang : billing.lang;
  const tx = L[lang];

  const [docInput, setDocInput] = useState(() => (initialDoc || flow.carry.docNumber || "").toUpperCase());
  const [sigInput, setSigInput] = useState(() => (initialSig || flow.carry.signature || "").toUpperCase());
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [recent, setRecent] = useState<VerifyResult[]>([]);
  const [camActive, setCamActive] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const tr of streamRef.current.getTracks()) tr.stop();
      streamRef.current = null;
    }
    setCamActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const runVerify = useCallback(
    async (docNo: string, sigNo = "") => {
      const cleanDoc = docNo.trim().toUpperCase();
      const cleanSig = sigNo.trim().toUpperCase();
      if (!cleanDoc) return;
      setLoading(true);
      setErr("");
      try {
        if (publicMode) {
          const params = new URLSearchParams({doc: cleanDoc});
          if (cleanSig) params.set("sig", cleanSig);
          const res = await fetch(`/api/operations/billing-and-cashier/verify?${params.toString()}`, {cache: "no-store"});
          const data = await res.json();
          if (!res.ok) {
            setErr(String(data?.error || "verify_unavailable"));
            setResult(null);
          } else {
            setResult(normalizeVerify(data));
          }
        } else {
          const r = await call<VerifyResult>("GET", "verify", {
            query: {doc: cleanDoc, sig: cleanSig || undefined},
          });
          if (!r.ok) {
            setErr(r.code || "verify_unavailable");
            setResult(null);
          } else {
            setResult(normalizeVerify(r.data));
          }
        }
      } catch {
        setErr("verify_unavailable");
      } finally {
        setLoading(false);
      }
    },
    [publicMode],
  );

  // Sync carried doc/sig when navigating from PrintPreview
  useEffect(() => {
    const carriedDoc = initialDoc || flow.carry.docNumber;
    const carriedSig = initialSig || flow.carry.signature || "";
    if (carriedDoc) {
      setDocInput(carriedDoc.toUpperCase());
      setSigInput(carriedSig.toUpperCase());
      void runVerify(carriedDoc, carriedSig);
    }
  }, [initialDoc, initialSig, flow.carry.docNumber, flow.carry.signature, runVerify]);

  // Load recent verifiable documents for staff inside BillingWorkbench
  useEffect(() => {
    if (publicMode) return;
    let active = true;
    const ctl = new AbortController();
    void call<VerifyResult>("GET", "verify", {signal: ctl.signal}).then((r) => {
      if (active && r.ok && Array.isArray(r.data?.recent)) {
        setRecent((r.data.recent as VerifyResult[]).map((x) => normalizeVerify(x)).filter((x): x is VerifyResult => x !== null));
      }
    });
    return () => {
      active = false;
      ctl.abort();
    };
  }, [publicMode, result]);

  const handleImageUpload = async (file: File) => {
    setErr("");
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("img_error"));
        img.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext("2d");
      URL.revokeObjectURL(url);
      if (!ctx) {
        setErr(tx.qrNoMatch);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height);
      if (!decoded?.data) {
        setErr(tx.qrNoMatch);
        return;
      }
      const parsed = parseQrPayload(decoded.data);
      setDocInput(parsed.doc);
      setSigInput(parsed.sig);
      if (parsed.doc) void runVerify(parsed.doc, parsed.sig);
    } catch {
      setErr(tx.qrNoMatch);
    }
  };

  const startCamera = async () => {
    setErr("");
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setErr(tx.camDenied);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: "environment"}});
      streamRef.current = stream;
      setCamActive(true);
      const canvas = document.createElement("canvas");
      const scanFrame = () => {
        const vid = videoRef.current;
        if (!streamRef.current || !vid) return;
        if (vid.readyState >= 2 && vid.videoWidth > 0) {
          canvas.width = vid.videoWidth;
          canvas.height = vid.videoHeight;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code?.data) {
              const parsed = parseQrPayload(code.data);
              stopCamera();
              setDocInput(parsed.doc);
              setSigInput(parsed.sig);
              if (parsed.doc) void runVerify(parsed.doc, parsed.sig);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch {
      stopCamera();
      setErr(tx.camDenied);
    }
  };

  // The document kind by its name, never by its catalogue code, in the language of this page (the public page has no billing frame around it).
  const docName = (code: unknown) => translate(lang, "opt." + String(code ?? ""));

  const statusTone =
    result?.status === "VALID"
      ? styles.verifyValid
      : result?.status === "CANCELLED" || result?.status === "FOUND"
        ? styles.verifyWarn
        : result
          ? styles.verifyBad
          : "";

  const statusText =
    result?.status === "VALID"
      ? tx.statusValid
      : result?.status === "CANCELLED"
        ? tx.statusCancelled
        : result?.status === "SIGNATURE_MISMATCH"
          ? tx.statusMismatch
          : result?.status === "FOUND"
            ? tx.statusFound
            : tx.statusNotFound;

  return (
    <div className={styles.stack}>
      <section className={styles.panel} aria-labelledby="verify-heading">
        <div className={styles.toolbar}>
          <div>
            <h2 id="verify-heading">{tx.title}</h2>
            <p className={styles.hint}>{tx.subtitle}</p>
            {publicMode && <p className={styles.hint}>{tx.staffOnly}</p>}
          </div>
          {publicMode && (
            <div className={styles.row}>
              <select
                aria-label={tx.languageLabel}
                className={styles.input}
                value={publicLang}
                onChange={(e) => setPublicLang(e.target.value === "en" ? "en" : "fr")}
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
              <a href="/login" className={`${styles.btn} ${styles.btnSecondary}`}>{tx.signInLink}</a>
            </div>
          )}
        </div>

        <form
          className={styles.grid}
          onSubmit={(e) => {
            e.preventDefault();
            void runVerify(docInput, sigInput);
          }}
        >
          <div className={styles.field}>
            <label htmlFor="vf-doc">{tx.docLabel}</label>
            <input
              id="vf-doc"
              className={styles.input}
              value={docInput}
              onChange={(e) => setDocInput(e.target.value.toUpperCase())}
              placeholder={tx.docPlaceholder}
              required
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="vf-sig">{tx.sigLabel}</label>
            <input
              id="vf-sig"
              className={styles.input}
              value={sigInput}
              onChange={(e) => setSigInput(e.target.value.toUpperCase())}
              placeholder={tx.sigPlaceholder}
            />
          </div>
          <div className={styles.row}>
            <button type="submit" className={styles.btn} disabled={loading || !docInput.trim()}>
              <Search aria-hidden="true" />
              {loading ? tx.checking : tx.verifyBtn}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => (camActive ? stopCamera() : void startCamera())}
            >
              {camActive ? <X aria-hidden="true" /> : <Camera aria-hidden="true" />}
              {camActive ? tx.stopCamera : tx.scanCamera}
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => fileRef.current?.click()}
            >
              <Upload aria-hidden="true" />
              {tx.uploadQr}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImageUpload(f);
                e.target.value = "";
              }}
            />
          </div>
        </form>

        {camActive && (
          <div className={styles.subCard}>
            <p className={styles.hint}>{tx.scanningHint}</p>
            <video ref={videoRef} playsInline muted className={styles.videoPreview} />
          </div>
        )}

        {err && (
          <p role="alert" className={`${styles.notice} ${styles.noticeBad}`}>
            {/^[a-z_]+$/.test(err) ? noAnswer(err, lang) : err}
          </p>
        )}

        {result && (
          <article className={`${styles.verifyCard} ${statusTone}`} aria-live="polite">
            <div className={styles.toolbar}>
              <div className={styles.row}>
                {result.status === "VALID" ? (
                  <CheckCircle2 aria-hidden="true" />
                ) : result.status === "CANCELLED" ? (
                  <ShieldAlert aria-hidden="true" />
                ) : (
                  <ShieldX aria-hidden="true" />
                )}
                <strong>{statusText}</strong>
                <span className={`${styles.badge} ${result.status === "VALID" ? styles.ok : result.status === "CANCELLED" ? styles.warn : styles.bad}`}>
                  {result.docNumber}
                </span>
              </div>
            </div>

            {result.found && (
              <div className={styles.grid}>
                <div>
                  <div className={styles.hint}>{tx.docType}</div>
                  <strong>{docName(result.docCode)}</strong>
                </div>
                <div>
                  <div className={styles.hint}>{tx.issuedAt}</div>
                  <strong>{result.issuedAt && Number.isFinite(Date.parse(result.issuedAt)) ? showTime(result.issuedAt) : "—"}</strong>
                </div>
                <div>
                  <div className={styles.hint}>{tx.copyNo}</div>
                  <strong>#{result.copyNo ?? 1}</strong>
                </div>
                <div className={styles.monoCode}>
                  <div className={styles.hint}>{tx.sha256}</div>
                  <code>{result.signature}</code> · <span className={styles.hint}>{result.sha256}</span>
                </div>
              </div>
            )}
          </article>
        )}
      </section>

      {!publicMode && recent.length > 0 && (
        <section className={styles.panel} aria-labelledby="vf-recent">
          <div className={styles.row}>
            <QrCode aria-hidden="true" />
            <h2 id="vf-recent">{tx.recentTitle}</h2>
          </div>
          <div className="list-rows-wrap">
            <table className="list-rows">
              <caption className="visually-hidden">{tx.recentTitle}</caption>
              <thead>
                <tr>
                  <th scope="col">{tx.docLabel}</th>
                  <th scope="col">{tx.docType}</th>
                  <th scope="col">{tx.sigLabel}</th>
                  <th scope="col">{tx.quickCheck}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((d) => (
                  <tr key={d.documentId ?? d.docNumber}>
                    <td data-primary><b>{d.docNumber}</b></td>
                    <td>{docName(d.docCode)}</td>
                    <td className={styles.monoCode}><code>{d.signature}</code></td>
                    <td data-action>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSecondary}`}
                        onClick={() => {
                          const id = String(d.documentId ?? d.docNumber);
                          setDocInput(id);
                          setSigInput(String(d.signature));
                          void runVerify(id, String(d.signature));
                        }}
                      >
                        <Search aria-hidden="true" />
                        {tx.quickCheck}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
