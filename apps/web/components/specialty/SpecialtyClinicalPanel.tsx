"use client";
/** Structured entry for a specialty record. Every field starts empty and nothing is suggested or graded. */

import {DateInput} from "../ui/DateInput";
import { useState } from "react";
import { CheckCircle2, ClipboardList, ClipboardPlus, Info, Plus, Trash2 } from "lucide-react";
import type { Locale, Stage } from "../../lib/specialty/package-screens";
import { MEASUREMENT_SETS, buildMeasurementSummary, buildFindingsSummary, FINDING_STATUS, type FindingStatus } from "../../lib/specialty/clinical-panel";
import styles from "./specialty-clinical.module.css";

export interface SpecialtyClinicalPanelProps {
  packageCode: string;
  stage: Stage;
  lang: Locale;
  disabled?: boolean;
  onInsertSummary: (summary: string, targetGroupIndex?: number) => void;
}

/**
 * Structured entry helpers for the specialty record (Issue #71).
 * Every field starts EMPTY: nothing is pre-filled, nothing is suggested, and no value is calculated or graded here.
 * Scores and calculators (gestational age and EDD, FHR alerts, PEWS, maintenance fluids, NEWS2, MAP, BMI bands,
 * body-surface-area dosing, Barthel totals) need a clinically approved formula and thresholds before they may be
 * shown, so they are not offered until the hospital's clinical approval is recorded.
 */
const T = {
  en: {
    measures: "Measurements as taken",
    findings: "Structured findings",
    badge: "Clinician-entered values only",
    insert: "Insert summary into record",
    insertFindings: "Insert structured findings",
    empty: "Enter at least one value first.",
    approval: "Calculated scores and alerts are not available: they require clinical approval of the formula and thresholds by this hospital before use. Record measured values only.",
    category: "Category",
    finding: "Finding or measurement",
    status: "Status",
    note: "Clinical note",
    choose: "Choose…",
    add: "Add finding",
    remove: "Remove finding",
  },
  fr: {
    measures: "Mesures relevées",
    findings: "Constatations structurées",
    badge: "Valeurs saisies par le clinicien uniquement",
    insert: "Insérer le résumé dans le dossier",
    insertFindings: "Insérer les constatations",
    empty: "Saisissez d’abord au moins une valeur.",
    approval: "Les scores et alertes calculés ne sont pas disponibles : la formule et les seuils doivent d’abord être approuvés cliniquement par cet hôpital. Saisissez uniquement les valeurs mesurées.",
    category: "Catégorie",
    finding: "Constat ou mesure",
    status: "Statut",
    note: "Note clinique",
    choose: "Choisir…",
    add: "Ajouter une constatation",
    remove: "Retirer la constatation",
  },
} as const;

function ApprovalNote({ lang }: { lang: Locale }) {
  return (
    <p className={styles.approvalNote} role="note">
      <Info size={16} aria-hidden="true" /> {T[lang].approval}
    </p>
  );
}

/** Measurements of a specialty, put into the text as a summary. */
function MeasurementTool({ setKey, stage, lang, disabled, onInsertSummary }: { setKey: string; stage: Stage; lang: Locale; disabled?: boolean; onInsertSummary: SpecialtyClinicalPanelProps["onInsertSummary"] }) {
  const t = T[lang];
  const set = MEASUREMENT_SETS[setKey];
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState("");
  const insert = () => {
    const summary = buildMeasurementSummary(set, values, lang);
    if (!summary) { setProblem(t.empty); return; }
    setProblem("");
    onInsertSummary(summary, set.targetGroup[stage]);
  };
  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><ClipboardList size={18} aria-hidden="true" /> {set.title[lang]}</h3>
        <span className={styles.badge}>{t.badge}</span>
      </div>
      <ApprovalNote lang={lang} />
      <div className={styles.grid4}>
        {set.fields.map(field => {
          const id = `spec-${setKey}-${field.key}`;
          return (
            <label key={field.key} className={styles.field} htmlFor={id}>
              {field.label[lang]}{field.unit ? ` (${field.unit})` : ""}
              <DateInput
                id={id}
                type={field.type === "date" ? "date" : "text"}
                inputMode={field.type === "number" ? "decimal" : undefined}
                autoComplete="off"
                maxLength={120}
                value={values[field.key] ?? ""}
                onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))}
              />
            </label>
          );
        })}
      </div>
      <div className={styles.summaryBar}>
        <div className={styles.metrics} role="status" aria-live="polite">{problem}</div>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {t.insert}
        </button>
      </div>
    </div>
  );
}

type Row = { id: number; category: string; finding: string; status: FindingStatus | ""; note: string };

/** Findings as rows, put into the text as a summary. */
function StructuredClinicalBuilder({ lang, disabled, onInsertSummary }: { lang: Locale; disabled?: boolean; onInsertSummary: SpecialtyClinicalPanelProps["onInsertSummary"] }) {
  const t = T[lang];
  const [rows, setRows] = useState<Row[]>([{ id: 1, category: "", finding: "", status: "", note: "" }]);
  const [problem, setProblem] = useState("");
  const update = (id: number, patch: Partial<Row>) => setRows(curr => curr.map(r => (r.id === id ? { ...r, ...patch } : r)));
  const insert = () => {
    const summary = buildFindingsSummary(rows, lang);
    if (!summary) { setProblem(t.empty); return; }
    setProblem("");
    onInsertSummary(summary, 0);
  };
  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><CheckCircle2 size={18} aria-hidden="true" /> {t.findings}</h3>
        <span className={styles.badge}>{t.badge}</span>
      </div>
      <div className={styles.builderRows}>
        {rows.map((row, index) => (
          <div key={row.id} className={styles.builderRow}>
            <input aria-label={`${t.category} ${index + 1}`} placeholder={t.category} autoComplete="off" maxLength={120} value={row.category} onChange={e => update(row.id, { category: e.target.value })} />
            <input aria-label={`${t.finding} ${index + 1}`} placeholder={t.finding} autoComplete="off" maxLength={240} value={row.finding} onChange={e => update(row.id, { finding: e.target.value })} />
            <select aria-label={`${t.status} ${index + 1}`} value={row.status} onChange={e => update(row.id, { status: e.target.value as Row["status"] })}>
              <option value="">{t.choose}</option>
              {FINDING_STATUS.map(s => <option key={s.code} value={s.code}>{s[lang]}</option>)}
            </select>
            <input aria-label={`${t.note} ${index + 1}`} placeholder={t.note} autoComplete="off" maxLength={500} value={row.note} onChange={e => update(row.id, { note: e.target.value })} />
            <button type="button" className={styles.iconBtn} disabled={rows.length === 1} onClick={() => setRows(curr => curr.filter(r => r.id !== row.id))} aria-label={`${t.remove} ${index + 1}`}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <div className={styles.summaryBar}>
        <button type="button" className={styles.secondaryBtn} onClick={() => setRows(curr => [...curr, { id: Math.max(0, ...curr.map(r => r.id)) + 1, category: "", finding: "", status: "", note: "" }])}>
          <Plus size={16} aria-hidden="true" /> {t.add}
        </button>
        <div className={styles.metrics} role="status" aria-live="polite">{problem}</div>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {t.insertFindings}
        </button>
      </div>
    </div>
  );
}

export function SpecialtyClinicalPanel(props: SpecialtyClinicalPanelProps) {
  const key = props.packageCode.toUpperCase();
  if (Object.hasOwn(MEASUREMENT_SETS, key)) {
    return <MeasurementTool key={key + props.stage} setKey={key} stage={props.stage} lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
  }
  return <StructuredClinicalBuilder key={key + props.stage} lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
}
