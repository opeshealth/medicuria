"use client";
import jsQR from "jsqr";
import {Camera,CheckCircle2,QrCode,Search,ShieldAlert,ShieldX,Upload,X} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {call} from "../../lib/m19/client";
import {formatMinor} from "../../lib/m19/format";
import {decimalsFor} from "../../lib/m19/amount";
import {styles,useBilling,useBillingFlow} from "./ui";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type VerifyResult = Record<string, any>;

const L = {
  en: {
    title: "Official Document & QR Code Authenticity Verification",
    subtitle: "Scan a printed Medicuria QR code (camera or image upload) or enter the Document Number and Verification Code to verify authenticity.",
    docLabel: "Document Number",
    docPlaceholder: "e.g. RCP-26-410, INV-2026-0812, AV-2026-0901",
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
    title: "Vérification d'authenticité des documents officiels & QR",
    subtitle: "Scannez le QR code du document imprimé (caméra ou image) ou saisissez le numéro de document et le code de vérification.",
    docLabel: "Numéro de document",
    docPlaceholder: "ex. RCP-26-410, INV-2026-0812, AV-2026-0901",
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
    const sig = (u.searchParams.get("sig") || "").trim();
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

export function VerifyPanel({publicMode = false, initialDoc = "", initialSig = ""}: {publicMode?: boolean; initialDoc?: string; initialSig?: string}) {
  const billing = useBilling();
  const flow = useBillingFlow();
  const [publicLang, setPublicLang] = useState<"en" | "fr">("fr");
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
          const res = await fetch(`/api/operations/m19/verify?${params.toString()}`, {cache: "no-store"});
          const data = await res.json();
          if (!res.ok) {
            setErr(String(data?.error || "verify_unavailable"));
            setResult(null);
          } else {
            setResult(data);
          }
        } else {
          const r = await call<VerifyResult>("GET", "verify", {
            query: {doc: cleanDoc, sig: cleanSig || undefined},
          });
          if (!r.ok) {
            setErr(r.code || "verify_unavailable");
            setResult(null);
          } else {
            setResult(r.data);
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
        setRecent(r.data.recent);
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

  const fmtAmt = (minor: number, currency: string) => {
    const dec = publicMode ? (currency === "XAF" ? 0 : 2) : (decimalsFor(billing.digits, currency) ?? (currency === "XAF" ? 0 : 2));
    return formatMinor(minor, dec, currency, lang);
  };

  const statusTone =
    result?.status === "VALID"
      ? styles.verifyValid
      : result?.status === "CANCELLED"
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
          : tx.statusNotFound;

  return (
    <div className={styles.stack}>
      <section className={styles.panel} aria-labelledby="verify-heading">
        <div className={styles.toolbar}>
          <div>
            <h2 id="verify-heading">{tx.title}</h2>
            <p className={styles.hint}>{tx.subtitle}</p>
          </div>
          {publicMode && (
            <div className={styles.row}>
              <select
                aria-label="Language"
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
            {err}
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
              {result.qrDataUrl && <img src={result.qrDataUrl} alt={`QR ${result.docNumber}`} className={styles.qrThumb} />}
            </div>

            <p>{result.message}</p>

            {result.found && (
              <div className={styles.grid}>
                <div>
                  <div className={styles.hint}>{tx.docType}</div>
                  <strong>{result.docCode}</strong> · {result.title}
                </div>
                <div>
                  <div className={styles.hint}>{tx.issuer}</div>
                  <strong>{result.issuerName}</strong>
                  <div className={styles.hint}>{result.issuerTaxId}</div>
                </div>
                <div>
                  <div className={styles.hint}>{tx.counterparty}</div>
                  <strong>{result.counterparty}</strong>
                </div>
                <div>
                  <div className={styles.hint}>{tx.amount}</div>
                  <strong>{fmtAmt(Number(result.amountMinor || 0), String(result.currency || "XAF"))}</strong>
                </div>
                <div>
                  <div className={styles.hint}>{tx.issuedAt}</div>
                  <strong>{String(result.issuedAt || "—").slice(0, 19).replace("T", " ")}</strong>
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
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{tx.docLabel}</th>
                  <th scope="col">{tx.docType}</th>
                  <th scope="col">{tx.counterparty}</th>
                  <th scope="col" className={styles.num}>{tx.amount}</th>
                  <th scope="col">{tx.sigLabel}</th>
                  <th scope="col">{tx.quickCheck}</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((d) => (
                  <tr key={d.docNumber}>
                    <td><strong>{d.docNumber}</strong></td>
                    <td>{d.docCode}</td>
                    <td>{d.counterparty}</td>
                    <td className={styles.num}>{fmtAmt(Number(d.amountMinor || 0), String(d.currency || "XAF"))}</td>
                    <td className={styles.monoCode}><code>{d.signature}</code></td>
                    <td>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSecondary}`}
                        onClick={() => {
                          setDocInput(String(d.docNumber));
                          setSigInput(String(d.signature));
                          void runVerify(String(d.docNumber), String(d.signature));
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
