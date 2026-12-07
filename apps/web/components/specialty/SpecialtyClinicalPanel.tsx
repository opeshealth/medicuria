"use client";

import { useMemo, useState } from "react";
import { Calculator, CheckCircle2, ClipboardPlus, Plus, Trash2 } from "lucide-react";
import { calculateNews2, calculatePews } from "../dashboards/kit/clinical-scores";
import type { Locale, Stage } from "../../lib/specialty/package-screens";
import styles from "./specialty-clinical.module.css";

export interface SpecialtyClinicalPanelProps {
  packageCode: string;
  stage: Stage;
  lang: Locale;
  disabled?: boolean;
  onInsertSummary: (summary: string, targetGroupIndex?: number) => void;
}

type FindingRow = {
  id: string;
  category: string;
  finding: string;
  status: "NORMAL" | "ABNORMAL" | "MONITOR" | "URGENT";
  note: string;
};

/* ---------- 1. OBSTETRICS & GYNAECOLOGY (P01) ---------- */
function ObstetricsTool({ lang, disabled, onInsertSummary }: Omit<SpecialtyClinicalPanelProps, "packageCode" | "stage">) {
  const fr = lang === "fr";
  const [lmp, setLmp] = useState("");
  const [g, setG] = useState("2");
  const [p, setP] = useState("1");
  const [a, setA] = useState("0");
  const [l, setL] = useState("1");
  const [fh, setFh] = useState("");
  const [fhr, setFhr] = useState("142");
  const [presentation, setPresentation] = useState("Cephalic");
  const [dilation, setDilation] = useState("");
  const [bp, setBp] = useState("118/74");
  const [proteinuria, setProteinuria] = useState("Negative");

  const calc = useMemo(() => {
    if (!lmp) return null;
    const start = new Date(`${lmp}T00:00:00Z`);
    if (Number.isNaN(start.getTime())) return null;
    const today = new Date();
    const diffDays = Math.floor((today.getTime() - start.getTime()) / 86_400_000);
    const weeks = Math.max(0, Math.floor(diffDays / 7));
    const days = Math.max(0, diffDays % 7);
    const edd = new Date(start.getTime() + 280 * 86_400_000);
    const trimester = weeks < 14 ? 1 : weeks < 28 ? 2 : 3;
    return {
      ga: `${weeks}w ${days}d`,
      edd: edd.toISOString().slice(0, 10),
      trimester,
    };
  }, [lmp]);

  const fhrNum = Number(fhr);
  const fhrAlert = Number.isFinite(fhrNum) && fhr !== "" && (fhrNum < 110 || fhrNum > 160);

  const insert = () => {
    const lines = [
      `GPAL: G${g || "0"} P${p || "0"} A${a || "0"} L${l || "0"}`,
      calc ? `LMP: ${lmp} · GA: ${calc.ga} (T${calc.trimester}) · EDD: ${calc.edd}` : "LMP: Not entered",
      `BP: ${bp || "—"} mmHg · Proteinuria: ${proteinuria}`,
      `Fundal height: ${fh ? `${fh} cm` : "—"} · FHR: ${fhr ? `${fhr} bpm` : "—"} · Presentation: ${presentation}`,
      dilation ? `Partogram cervical dilation: ${dilation} cm` : null,
    ].filter(Boolean).join("\n");
    onInsertSummary(lines, 0);
  };

  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><Calculator size={18} aria-hidden="true" /> {fr ? "Calculateur obstétrical & Partogramme" : "Obstetric EDD / GA Calculator & Partogram Summary"}</h3>
        <span className={styles.badge}>{fr ? "Modèle clinique dédié" : "Dedicated clinical template"}</span>
      </div>
      <div className={styles.grid4}>
        <label className={styles.field}>{fr ? "Date des dernières règles (DDR)" : "Last menstrual period (LMP)"}<input type="date" value={lmp} onChange={e => setLmp(e.target.value)} /></label>
        <label className={styles.field}>Gravida (G)<input type="number" min={0} max={20} value={g} onChange={e => setG(e.target.value)} /></label>
        <label className={styles.field}>Para (P)<input type="number" min={0} max={20} value={p} onChange={e => setP(e.target.value)} /></label>
        <label className={styles.field}>Abortus / Living (A / L)<div className={styles.pair}><input type="number" min={0} value={a} onChange={e => setA(e.target.value)} aria-label="Abortus" /><input type="number" min={0} value={l} onChange={e => setL(e.target.value)} aria-label="Living" /></div></label>
        <label className={styles.field}>{fr ? "Hauteur utérine (cm)" : "Fundal height (cm)"}<input type="number" step="0.5" value={fh} onChange={e => setFh(e.target.value)} placeholder="32" /></label>
        <label className={styles.field}>{fr ? "RCF (bpm)" : "Fetal heart rate (bpm)"}<input type="number" value={fhr} onChange={e => setFhr(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Présentation" : "Presentation"}
          <select value={presentation} onChange={e => setPresentation(e.target.value)}>
            <option value="Cephalic">{fr ? "Céphalique" : "Cephalic"}</option>
            <option value="Breech">{fr ? "Siège" : "Breech"}</option>
            <option value="Transverse">{fr ? "Transverse" : "Transverse"}</option>
            <option value="Oblique">{fr ? "Oblique" : "Oblique"}</option>
          </select>
        </label>
        <label className={styles.field}>{fr ? "Dilatation cervicale (cm)" : "Cervical dilation (cm)"}<input type="number" min={0} max={10} step="0.5" value={dilation} onChange={e => setDilation(e.target.value)} placeholder="0–10" /></label>
        <label className={styles.field}>{fr ? "Tension artérielle" : "Blood pressure"}<input value={bp} onChange={e => setBp(e.target.value)} placeholder="120/76" /></label>
        <label className={styles.field}>{fr ? "Protéinurie bandelette" : "Urine protein dipstick"}
          <select value={proteinuria} onChange={e => setProteinuria(e.target.value)}>
            <option value="Negative">{fr ? "Négative" : "Negative"}</option>
            <option value="Trace">Trace</option>
            <option value="1+">1+</option>
            <option value="2+">2+</option>
            <option value="3+">3+</option>
          </select>
        </label>
      </div>
      <div className={styles.summaryBar}>
        <div className={styles.metrics}>
          <span><strong>{fr ? "Âge gestationnel" : "Gestational age"}:</strong> {calc ? calc.ga : "—"}</span>
          <span><strong>{fr ? "Date prévue (DPA)" : "Estimated EDD"}:</strong> {calc ? calc.edd : "—"}</span>
          <span><strong>{fr ? "Formule" : "Formula"}:</strong> G{g || 0}P{p || 0}A{a || 0}L{l || 0}</span>
          {fhrAlert && <span className={styles.alertChip}>{fr ? "Alerte RCF hors 110–160 bpm" : "FHR alert: outside 110–160 bpm"}</span>}
        </div>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {fr ? "Insérer dans le dossier" : "Insert summary into record"}
        </button>
      </div>
    </div>
  );
}

/* ---------- 2. PAEDIATRICS & NEONATOLOGY (P02) ---------- */
function PediatricsTool({ lang, disabled, onInsertSummary }: Omit<SpecialtyClinicalPanelProps, "packageCode" | "stage">) {
  const fr = lang === "fr";
  const [weightKg, setWeightKg] = useState("14");
  const [ageBand, setAgeBand] = useState<"infant" | "toddler" | "child" | "adolescent">("toddler");
  const [rr, setRr] = useState("28");
  const [hr, setHr] = useState("115");
  const [spo2, setSpo2] = useState("98");
  const [capRefill, setCapRefill] = useState("2");
  const [behaviour, setBehaviour] = useState<"playing" | "sleeping" | "irritable" | "lethargic">("playing");
  const [vaccineStatus, setVaccineStatus] = useState("Up to date");

  const pews = useMemo(() => {
    const behaviorScore: 0 | 1 | 2 | 3 = behaviour === "lethargic" ? 3 : behaviour === "irritable" ? 2 : behaviour === "sleeping" ? 1 : 0;
    const cap = Number(capRefill);
    const hrVal = Number(hr);
    const hrUpper = ageBand === "infant" ? 160 : ageBand === "toddler" ? 140 : ageBand === "child" ? 120 : 100;
    const cardiovascularScore: 0 | 1 | 2 | 3 = cap >= 5 || hrVal >= hrUpper + 30 ? 3 : cap >= 4 || hrVal >= hrUpper + 20 ? 2 : cap >= 3 || hrVal >= hrUpper + 10 ? 1 : 0;
    const rrVal = Number(rr);
    const spo2Val = Number(spo2);
    const rrUpper = ageBand === "infant" ? 50 : ageBand === "toddler" ? 40 : ageBand === "child" ? 30 : 22;
    const respiratoryScore: 0 | 1 | 2 | 3 = spo2Val <= 90 || rrVal >= rrUpper + 20 ? 3 : spo2Val <= 93 || rrVal >= rrUpper + 10 ? 2 : spo2Val <= 95 || rrVal > rrUpper ? 1 : 0;
    return calculatePews({ behaviorScore, cardiovascularScore, respiratoryScore });
  }, [ageBand, rr, hr, spo2, capRefill, behaviour]);

  const fluids = useMemo(() => {
    const w = Number(weightKg);
    if (!Number.isFinite(w) || w <= 0) return null;
    // Holliday-Segar 4-2-1 maintenance fluid calculation
    const mlHr = w <= 10 ? w * 4 : w <= 20 ? 40 + (w - 10) * 2 : 60 + (w - 20);
    return { mlHr: Math.round(mlHr * 10) / 10, mlDay: Math.round(mlHr * 24) };
  }, [weightKg]);

  const insert = () => {
    const lines = [
      `Weight: ${weightKg || "—"} kg · Age band: ${ageBand}`,
      fluids ? `Holliday-Segar maintenance fluids: ${fluids.mlHr} mL/hr (${fluids.mlDay} mL/24h)` : null,
      `PEWS Score: ${pews.total} (${pews.band}) — RR ${rr}/min, HR ${hr} bpm, SpO2 ${spo2}%, Cap refill ${capRefill}s, Behaviour: ${behaviour}`,
      `Immunization status: ${vaccineStatus}`,
    ].filter(Boolean).join("\n");
    onInsertSummary(lines, 1);
  };

  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><Calculator size={18} aria-hidden="true" /> {fr ? "Score PEWS & Hydratation pondérale (4-2-1)" : "Paediatric PEWS Scorer & Holliday-Segar Fluid Calculator"}</h3>
        <span className={styles.badge}>{fr ? "Modèle clinique dédié" : "Dedicated clinical template"}</span>
      </div>
      <div className={styles.grid4}>
        <label className={styles.field}>{fr ? "Poids (kg)" : "Weight (kg)"}<input type="number" step="0.1" min={0.5} value={weightKg} onChange={e => setWeightKg(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Tranche d'âge" : "Age band"}
          <select value={ageBand} onChange={e => setAgeBand(e.target.value as typeof ageBand)}>
            <option value="infant">{fr ? "Nourrisson (<1 an)" : "Infant (<1y)"}</option>
            <option value="toddler">{fr ? "Tout-petit (1–4 ans)" : "Toddler (1–4y)"}</option>
            <option value="child">{fr ? "Enfant (5–11 ans)" : "Child (5–11y)"}</option>
            <option value="adolescent">{fr ? "Adolescent (12+ ans)" : "Adolescent (12+y)"}</option>
          </select>
        </label>
        <label className={styles.field}>{fr ? "Fréq. respiratoire (/min)" : "Respiratory rate (/min)"}<input type="number" value={rr} onChange={e => setRr(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Fréq. cardiaque (bpm)" : "Heart rate (bpm)"}<input type="number" value={hr} onChange={e => setHr(e.target.value)} /></label>
        <label className={styles.field}>SpO2 (%)<input type="number" value={spo2} onChange={e => setSpo2(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "TRC (secondes)" : "Capillary refill (sec)"}<input type="number" step="0.5" value={capRefill} onChange={e => setCapRefill(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Comportement" : "Behaviour"}
          <select value={behaviour} onChange={e => setBehaviour(e.target.value as typeof behaviour)}>
            <option value="playing">{fr ? "Éveillé / joue" : "Playing / appropriate"}</option>
            <option value="sleeping">{fr ? "Endormi" : "Sleeping"}</option>
            <option value="irritable">{fr ? "Irritable" : "Irritable"}</option>
            <option value="lethargic">{fr ? "Léthargique / confus" : "Lethargic / confused"}</option>
          </select>
        </label>
        <label className={styles.field}>{fr ? "Statut vaccinal" : "Immunization status"}
          <select value={vaccineStatus} onChange={e => setVaccineStatus(e.target.value)}>
            <option value="Up to date">{fr ? "À jour" : "Up to date"}</option>
            <option value="Catch-up needed">{fr ? "Rattrapage requis" : "Catch-up needed"}</option>
            <option value="Unverified">{fr ? "Non vérifié" : "Unverified"}</option>
          </select>
        </label>
      </div>
      <div className={styles.summaryBar}>
        <div className={styles.metrics}>
          <span className={pews.total >= 5 ? styles.alertChip : undefined}><strong>PEWS:</strong> {pews.total} ({pews.band})</span>
          <span><strong>{fr ? "Perfusion d'entretien" : "Maintenance fluids"}:</strong> {fluids ? `${fluids.mlHr} mL/hr (${fluids.mlDay} mL/24h)` : "—"}</span>
        </div>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {fr ? "Insérer dans le dossier" : "Insert summary into record"}
        </button>
      </div>
    </div>
  );
}

/* ---------- 3. CARDIOLOGY / ICU TELEMETRY (P03) ---------- */
function CardiologyTool({ lang, disabled, onInsertSummary }: Omit<SpecialtyClinicalPanelProps, "packageCode" | "stage">) {
  const fr = lang === "fr";
  const [sbp, setSbp] = useState("128");
  const [dbp, setDbp] = useState("78");
  const [hr, setHr] = useState("76");
  const [rr, setRr] = useState("16");
  const [spo2, setSpo2] = useState("97");
  const [temp, setTemp] = useState("36.8");
  const [nyha, setNyha] = useState("NYHA II");
  const [rhythm, setRhythm] = useState("Sinus rhythm");
  const [lvef, setLvef] = useState("55");

  const news2 = useMemo(() => {
    return calculateNews2({
      respiratoryRate: Number(rr) || undefined,
      spo2: Number(spo2) || undefined,
      systolicBp: Number(sbp) || undefined,
      heartRate: Number(hr) || undefined,
      temperatureC: Number(temp) || undefined,
      avpu: "A",
    });
  }, [rr, spo2, sbp, hr, temp]);

  const map = useMemo(() => {
    const s = Number(sbp), d = Number(dbp);
    if (!Number.isFinite(s) || !Number.isFinite(d) || s <= 0 || d <= 0) return null;
    return { map: Math.round((s + 2 * d) / 3), pp: s - d };
  }, [sbp, dbp]);

  const insert = () => {
    const lines = [
      `BP: ${sbp}/${dbp} mmHg (MAP ${map?.map ?? "—"} mmHg, PP ${map?.pp ?? "—"} mmHg) · HR: ${hr} bpm · RR: ${rr}/min · SpO2: ${spo2}% · Temp: ${temp}°C`,
      `NEWS2: ${news2.total} (${news2.band})`,
      `ECG Rhythm: ${rhythm} · Functional Class: ${nyha} · LVEF: ${lvef ? `${lvef}%` : "Not assessed"}`,
    ].join("\n");
    onInsertSummary(lines, 1);
  };

  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><Calculator size={18} aria-hidden="true" /> {fr ? "Télémétrie hémodynamique, PAM & NEWS2" : "Cardiology / ICU Telemetry, MAP & NEWS2 Flowsheet"}</h3>
        <span className={styles.badge}>{fr ? "Modèle clinique dédié" : "Dedicated clinical template"}</span>
      </div>
      <div className={styles.grid4}>
        <label className={styles.field}>{fr ? "PAS / PAD (mmHg)" : "Systolic / Diastolic BP"}<div className={styles.pair}><input type="number" value={sbp} onChange={e => setSbp(e.target.value)} aria-label="Systolic BP" /><input type="number" value={dbp} onChange={e => setDbp(e.target.value)} aria-label="Diastolic BP" /></div></label>
        <label className={styles.field}>{fr ? "FC (bpm)" : "Heart rate (bpm)"}<input type="number" value={hr} onChange={e => setHr(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "FR (/min)" : "Resp rate (/min)"}<input type="number" value={rr} onChange={e => setRr(e.target.value)} /></label>
        <label className={styles.field}>SpO2 (%)<input type="number" value={spo2} onChange={e => setSpo2(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Température (°C)" : "Temperature (°C)"}<input type="number" step="0.1" value={temp} onChange={e => setTemp(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Rythme ECG" : "12-Lead ECG rhythm"}
          <select value={rhythm} onChange={e => setRhythm(e.target.value)}>
            <option value="Sinus rhythm">{fr ? "Rythme sinusal" : "Sinus rhythm"}</option>
            <option value="Atrial fibrillation">{fr ? "Fibrillation auriculaire" : "Atrial fibrillation"}</option>
            <option value="Sinus tachycardia">{fr ? "Tachycardie sinusale" : "Sinus tachycardia"}</option>
            <option value="ST-elevation / ischaemic changes">{fr ? "Sus-décalage ST / ischémie" : "ST-elevation / ischaemic changes"}</option>
            <option value="AV block">{fr ? "Bloc AV" : "AV block"}</option>
          </select>
        </label>
        <label className={styles.field}>{fr ? "Classe NYHA" : "NYHA class"}
          <select value={nyha} onChange={e => setNyha(e.target.value)}>
            <option value="NYHA I">NYHA I</option>
            <option value="NYHA II">NYHA II</option>
            <option value="NYHA III">NYHA III</option>
            <option value="NYHA IV">NYHA IV</option>
          </select>
        </label>
        <label className={styles.field}>LVEF (%)<input type="number" min={10} max={85} value={lvef} onChange={e => setLvef(e.target.value)} /></label>
      </div>
      <div className={styles.summaryBar}>
        <div className={styles.metrics}>
          <span className={news2.total >= 5 ? styles.alertChip : undefined}><strong>NEWS2:</strong> {news2.total} ({news2.band})</span>
          <span className={map && map.map < 65 ? styles.alertChip : undefined}><strong>{fr ? "PAM" : "MAP"}:</strong> {map ? `${map.map} mmHg` : "—"}</span>
          <span><strong>{fr ? "Pression pulsée" : "Pulse pressure"}:</strong> {map ? `${map.pp} mmHg` : "—"}</span>
        </div>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {fr ? "Insérer dans le dossier" : "Insert summary into record"}
        </button>
      </div>
    </div>
  );
}

/* ---------- 4. ENDOCRINOLOGY & CHRONIC / HIV-TB COHORT (P06) ---------- */
function EndocrinologyCohortTool({ lang, disabled, onInsertSummary }: Omit<SpecialtyClinicalPanelProps, "packageCode" | "stage">) {
  const fr = lang === "fr";
  const [heightCm, setHeightCm] = useState("170");
  const [weightKg, setWeightKg] = useState("74");
  const [hba1c, setHba1c] = useState("7.2");
  const [fbg, setFbg] = useState("126");
  const [viralLoad, setViralLoad] = useState("Undetectable (<20 copies/mL)");
  const [cd4, setCd4] = useState("");
  const [adherence, setAdherence] = useState("≥95% (Good)");
  const [dotsPhase, setDotsPhase] = useState("Not applicable");

  const bmi = useMemo(() => {
    const h = Number(heightCm) / 100, w = Number(weightKg);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 0 || w <= 0) return null;
    const val = Math.round((w / (h * h)) * 10) / 10;
    const cls = val < 18.5 ? "Underweight" : val < 25 ? "Normal" : val < 30 ? "Overweight" : "Obese";
    return { val, cls };
  }, [heightCm, weightKg]);

  const insert = () => {
    const lines = [
      `Anthropometry: ${weightKg} kg, ${heightCm} cm · BMI: ${bmi ? `${bmi.val} kg/m² (${bmi.cls})` : "—"}`,
      `Metabolic markers: HbA1c ${hba1c || "—"}% · Fasting Glucose ${fbg || "—"} mg/dL`,
      `Chronic Cohort / HIV-TB Status: Viral Load ${viralLoad}${cd4 ? ` · CD4 ${cd4} cells/µL` : ""} · DOTS Phase: ${dotsPhase}`,
      `Medication adherence: ${adherence}`,
    ].join("\n");
    onInsertSummary(lines, 1);
  };

  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><Calculator size={18} aria-hidden="true" /> {fr ? "Suivi métabolique, IMC & Cohorte chronique (VIH/TB)" : "Metabolic BMI, HbA1c & Chronic / HIV-TB Cohort Tracker"}</h3>
        <span className={styles.badge}>{fr ? "Modèle clinique dédié" : "Dedicated clinical template"}</span>
      </div>
      <div className={styles.grid4}>
        <label className={styles.field}>{fr ? "Taille (cm)" : "Height (cm)"}<input type="number" value={heightCm} onChange={e => setHeightCm(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Poids (kg)" : "Weight (kg)"}<input type="number" step="0.1" value={weightKg} onChange={e => setWeightKg(e.target.value)} /></label>
        <label className={styles.field}>HbA1c (%)<input type="number" step="0.1" value={hba1c} onChange={e => setHba1c(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Glycémie à jeun (mg/dL)" : "Fasting glucose (mg/dL)"}<input type="number" value={fbg} onChange={e => setFbg(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Charge virale / Statut cohorte" : "Viral load / Cohort status"}
          <select value={viralLoad} onChange={e => setViralLoad(e.target.value)}>
            <option value="Not applicable (NCD only)">{fr ? "Sans objet (MNT seule)" : "Not applicable (NCD only)"}</option>
            <option value="Undetectable (<20 copies/mL)">{fr ? "Indétectable (<20 cp/mL)" : "Undetectable (<20 copies/mL)"}</option>
            <option value="Suppressed (<1000 copies/mL)">{fr ? "Supprimée (<1000 cp/mL)" : "Suppressed (<1000 copies/mL)"}</option>
            <option value="Unsuppressed (≥1000 copies/mL)">{fr ? "Non supprimée (≥1000 cp/mL)" : "Unsuppressed (≥1000 copies/mL)"}</option>
          </select>
        </label>
        <label className={styles.field}>CD4 (cells/µL)<input type="number" value={cd4} onChange={e => setCd4(e.target.value)} placeholder="Optional" /></label>
        <label className={styles.field}>{fr ? "Phase DOTS (TB)" : "TB DOTS phase"}
          <select value={dotsPhase} onChange={e => setDotsPhase(e.target.value)}>
            <option value="Not applicable">{fr ? "Sans objet" : "Not applicable"}</option>
            <option value="Intensive (2HRZE)">{fr ? "Intensive (2HRZE)" : "Intensive (2HRZE)"}</option>
            <option value="Continuation (4HR)">{fr ? "Continuation (4HR)" : "Continuation (4HR)"}</option>
            <option value="Completed">{fr ? "Terminée" : "Completed"}</option>
          </select>
        </label>
        <label className={styles.field}>{fr ? "Observance" : "Adherence"}
          <select value={adherence} onChange={e => setAdherence(e.target.value)}>
            <option value="≥95% (Good)">{fr ? "≥95% (Bonne)" : "≥95% (Good)"}</option>
            <option value="85–94% (Fair)">{fr ? "85–94% (Moyenne)" : "85–94% (Fair)"}</option>
            <option value="<85% (Needs support)">{fr ? "<85% (Appui requis)" : "<85% (Needs support)"}</option>
          </select>
        </label>
      </div>
      <div className={styles.summaryBar}>
        <div className={styles.metrics}>
          <span><strong>{fr ? "IMC" : "BMI"}:</strong> {bmi ? `${bmi.val} kg/m² (${bmi.cls})` : "—"}</span>
          <span><strong>HbA1c:</strong> {hba1c ? `${hba1c}%` : "—"}</span>
          <span><strong>{fr ? "Observance" : "Adherence"}:</strong> {adherence}</span>
        </div>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {fr ? "Insérer dans le dossier" : "Insert summary into record"}
        </button>
      </div>
    </div>
  );
}

/* ---------- 5. ONCOLOGY BSA & CHEMOTHERAPY REGIMEN (P07) ---------- */
function OncologyTool({ lang, disabled, onInsertSummary }: Omit<SpecialtyClinicalPanelProps, "packageCode" | "stage">) {
  const fr = lang === "fr";
  const [heightCm, setHeightCm] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [regimen, setRegimen] = useState("");
  const [cycle, setCycle] = useState("");
  const [dosePerM2, setDosePerM2] = useState("");
  const [ecog, setEcog] = useState("");
  const [tnm, setTnm] = useState("");
  const [toxicity, setToxicity] = useState("Grade 0 (None)");

  const bsa = useMemo(() => {
    const h = Number(heightCm), w = Number(weightKg);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 0 || w <= 0) return null;
    // Mosteller BSA = sqrt((height_cm * weight_kg) / 3600)
    return Math.round(Math.sqrt((h * w) / 3600) * 100) / 100;
  }, [heightCm, weightKg]);

  const totalDose = useMemo(() => {
    const d = Number(dosePerM2);
    if (!bsa || !Number.isFinite(d) || d <= 0) return null;
    return Math.round(bsa * d * 10) / 10;
  }, [bsa, dosePerM2]);

  const insert = () => {
    const lines = [
      `Staging: ${tnm || "—"} · ECOG Performance Status: ${ecog}`,
      `Mosteller BSA: ${bsa ? `${bsa} m²` : "—"} (Height ${heightCm} cm, Weight ${weightKg} kg)`,
      `Regimen: ${regimen} · Cycle #${cycle} · Calculated dose (${dosePerM2} mg/m²): ${totalDose ? `${totalDose} mg` : "—"}`,
      `CTCAE Toxicity Grade: ${toxicity}`,
    ].join("\n");
    onInsertSummary(lines, 0);
  };

  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><Calculator size={18} aria-hidden="true" /> {fr ? "Surface corporelle (Mosteller) & Protocole de chimiothérapie" : "Oncology Mosteller BSA & Chemotherapy Cycle Calculator"}</h3>
        <span className={styles.badge}>{fr ? "Modèle clinique dédié" : "Dedicated clinical template"}</span>
      </div>
      <div className={styles.grid4}>
        <label className={styles.field}>{fr ? "Taille (cm)" : "Height (cm)"}<input type="number" value={heightCm} onChange={e => setHeightCm(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Poids (kg)" : "Weight (kg)"}<input type="number" step="0.1" value={weightKg} onChange={e => setWeightKg(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Protocole" : "Regimen"}<input value={regimen} onChange={e => setRegimen(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Cycle n°" : "Cycle #"}<input type="number" min={1} max={36} value={cycle} onChange={e => setCycle(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Dose cible (mg/m²)" : "Target dose (mg/m²)"}<input type="number" step="1" value={dosePerM2} onChange={e => setDosePerM2(e.target.value)} /></label>
        <label className={styles.field}>ECOG PS
          <select value={ecog} onChange={e => setEcog(e.target.value)}>
            <option value="">{fr ? "Choisir…" : "Choose…"}</option>
            <option value="0">0 — Fully active</option>
            <option value="1">1 — Restricted strenuous activity</option>
            <option value="2">2 — Ambulatory &gt;50% waking hours</option>
            <option value="3">3 — Limited self-care</option>
            <option value="4">4 — Completely disabled</option>
          </select>
        </label>
        <label className={styles.field}>{fr ? "Stade TNM" : "TNM staging"}<input value={tnm} onChange={e => setTnm(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Toxicité CTCAE" : "CTCAE toxicity"}
          <select value={toxicity} onChange={e => setToxicity(e.target.value)}>
            <option value="Grade 0 (None)">Grade 0 (None)</option>
            <option value="Grade 1 (Mild)">Grade 1 (Mild)</option>
            <option value="Grade 2 (Moderate)">Grade 2 (Moderate)</option>
            <option value="Grade 3 (Severe — hold/adjust)">Grade 3 (Severe — hold/adjust)</option>
            <option value="Grade 4 (Life-threatening)">Grade 4 (Life-threatening)</option>
          </select>
        </label>
      </div>
      <div className={styles.summaryBar}>
        <div className={styles.metrics}>
          <span><strong>{fr ? "Surface corporelle (Mosteller)" : "Mosteller BSA"}:</strong> {bsa ? `${bsa} m²` : "—"}</span>
          <span><strong>{fr ? "Dose calculée" : "Calculated dose"}:</strong> {totalDose ? `${totalDose} mg` : "—"}</span>
          <span><strong>ECOG:</strong> {ecog}</span>
        </div>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {fr ? "Insérer dans le dossier" : "Insert summary into record"}
        </button>
      </div>
    </div>
  );
}

/* ---------- 6. REHABILITATION & SURGICAL RECOVERY FUNCTIONAL SCORER (P08) ---------- */
function RehabilitationTool({ lang, disabled, onInsertSummary }: Omit<SpecialtyClinicalPanelProps, "packageCode" | "stage">) {
  const fr = lang === "fr";
  const [mobility, setMobility] = useState("10");
  const [transfers, setTransfers] = useState("10");
  const [feeding, setFeeding] = useState("10");
  const [bathing, setBathing] = useState("5");
  const [dressing, setDressing] = useState("10");
  const [stairs, setStairs] = useState("5");
  const [pain, setPain] = useState("3");
  const [asa, setAsa] = useState("ASA II");

  const barthelSubset = Number(mobility) + Number(transfers) + Number(feeding) + Number(bathing) + Number(dressing) + Number(stairs);
  const maxScore = 60;
  const pct = Math.round((barthelSubset / maxScore) * 100);

  const insert = () => {
    const lines = [
      `Functional Independence (Barthel Core): ${barthelSubset}/${maxScore} (${pct}%)`,
      `Mobility ${mobility}/15 · Transfers ${transfers}/15 · Feeding ${feeding}/10 · Bathing ${bathing}/5 · Dressing ${dressing}/10 · Stairs ${stairs}/10`,
      `Pain NRS: ${pain}/10 · Perioperative / Physical Status: ${asa}`,
    ].join("\n");
    onInsertSummary(lines, 0);
  };

  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><Calculator size={18} aria-hidden="true" /> {fr ? "Score fonctionnel (Barthel) & Récupération péri-opératoire" : "Functional Independence (Barthel) & Perioperative Readiness"}</h3>
        <span className={styles.badge}>{fr ? "Modèle clinique dédié" : "Dedicated clinical template"}</span>
      </div>
      <div className={styles.grid4}>
        <label className={styles.field}>{fr ? "Mobilité (0–15)" : "Mobility (0–15)"}<select value={mobility} onChange={e => setMobility(e.target.value)}><option value="0">0 — Immobile</option><option value="5">5 — Wheelchair</option><option value="10">10 — Walks with help</option><option value="15">15 — Independent</option></select></label>
        <label className={styles.field}>{fr ? "Transferts (0–15)" : "Transfers (0–15)"}<select value={transfers} onChange={e => setTransfers(e.target.value)}><option value="0">0 — Unable</option><option value="5">5 — Major help</option><option value="10">10 — Minor help</option><option value="15">15 — Independent</option></select></label>
        <label className={styles.field}>{fr ? "Alimentation (0–10)" : "Feeding (0–10)"}<select value={feeding} onChange={e => setFeeding(e.target.value)}><option value="0">0 — Dependent</option><option value="5">5 — Needs help</option><option value="10">10 — Independent</option></select></label>
        <label className={styles.field}>{fr ? "Toilette (0–5)" : "Bathing (0–5)"}<select value={bathing} onChange={e => setBathing(e.target.value)}><option value="0">0 — Dependent</option><option value="5">5 — Independent</option></select></label>
        <label className={styles.field}>{fr ? "Habillage (0–10)" : "Dressing (0–10)"}<select value={dressing} onChange={e => setDressing(e.target.value)}><option value="0">0 — Dependent</option><option value="5">5 — Needs help</option><option value="10">10 — Independent</option></select></label>
        <label className={styles.field}>{fr ? "Escaliers (0–10)" : "Stairs (0–10)"}<select value={stairs} onChange={e => setStairs(e.target.value)}><option value="0">0 — Unable</option><option value="5">5 — Needs help</option><option value="10">10 — Independent</option></select></label>
        <label className={styles.field}>{fr ? "Douleur EN (0–10)" : "Pain NRS (0–10)"}<input type="number" min={0} max={10} value={pain} onChange={e => setPain(e.target.value)} /></label>
        <label className={styles.field}>{fr ? "Classe ASA" : "ASA physical status"}
          <select value={asa} onChange={e => setAsa(e.target.value)}>
            <option value="ASA I">ASA I</option>
            <option value="ASA II">ASA II</option>
            <option value="ASA III">ASA III</option>
            <option value="ASA IV">ASA IV</option>
          </select>
        </label>
      </div>
      <div className={styles.summaryBar}>
        <div className={styles.metrics}>
          <span><strong>{fr ? "Autonomie Barthel" : "Barthel core score"}:</strong> {barthelSubset}/{maxScore} ({pct}%)</span>
          <span><strong>{fr ? "Douleur" : "Pain"}:</strong> {pain}/10</span>
        </div>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {fr ? "Insérer dans le dossier" : "Insert summary into record"}
        </button>
      </div>
    </div>
  );
}

/* ---------- UNIFIED STRUCTURED CLINICAL FORM BUILDER (FOR REMAINING PACKAGES) ---------- */
function StructuredClinicalBuilder({ packageCode, lang, disabled, onInsertSummary }: Omit<SpecialtyClinicalPanelProps, "stage">) {
  const fr = lang === "fr";
  const presets: Record<string, FindingRow[]> = {
    DENTISTRY: [
      { id: "d1", category: "Tooth FDI #", finding: "16 / 26", status: "ABNORMAL", note: "Occlusal caries — restoration planned" },
      { id: "d2", category: "Periodontium", finding: "Probing depth ≤3 mm", status: "NORMAL", note: "No bleeding on probing" },
    ],
    DERMATOLOGY: [
      { id: "s1", category: "Morphology", finding: "Erythematous plaque", status: "ABNORMAL", note: "Well-demarcated, extensor surfaces" },
      { id: "s2", category: "BSA Affected", finding: "4% BSA", status: "MONITOR", note: "Moderate pruritus (4/10)" },
    ],
  };

  const [rows, setRows] = useState<FindingRow[]>(() =>
    presets[packageCode] ?? [
      { id: "r1", category: fr ? "Examen ciblé" : "Targeted examination", finding: "", status: "NORMAL", note: "" },
      { id: "r2", category: fr ? "Score / Mesure" : "Clinical measurement", finding: "", status: "MONITOR", note: "" },
    ],
  );

  const updateRow = (id: string, patch: Partial<FindingRow>) =>
    setRows(curr => curr.map(r => (r.id === id ? { ...r, ...patch } : r)));

  const addRow = () =>
    setRows(curr => [...curr, { id: `row-${Date.now()}`, category: "", finding: "", status: "NORMAL", note: "" }]);

  const removeRow = (id: string) =>
    setRows(curr => curr.filter(r => r.id !== id));

  const insert = () => {
    const valid = rows.filter(r => r.category.trim() || r.finding.trim() || r.note.trim());
    if (!valid.length) return;
    const summary = valid
      .map(r => `- ${r.category.trim() || "Finding"}: ${r.finding.trim() || "—"} [${r.status}]${r.note.trim() ? ` — ${r.note.trim()}` : ""}`)
      .join("\n");
    onInsertSummary(summary, 0);
  };

  return (
    <div className={styles.tool}>
      <div className={styles.toolHead}>
        <h3><CheckCircle2 size={18} aria-hidden="true" /> {fr ? "Constructeur structuré d'observations cliniques" : "Structured Specialty Clinical Findings Builder"}</h3>
        <span className={styles.badge}>{fr ? "Saisie structurée" : "Structured builder"}</span>
      </div>
      <div className={styles.builderRows}>
        {rows.map(row => (
          <div key={row.id} className={styles.builderRow}>
            <input
              aria-label={fr ? "Domaine / Catégorie" : "Category"}
              placeholder={fr ? "Catégorie (ex. Dent FDI, Lésion)" : "Category (e.g. Site, Organ, Score)"}
              value={row.category}
              onChange={e => updateRow(row.id, { category: e.target.value })}
            />
            <input
              aria-label={fr ? "Constat / Mesure" : "Finding / Measurement"}
              placeholder={fr ? "Constat / valeur" : "Finding / measurement"}
              value={row.finding}
              onChange={e => updateRow(row.id, { finding: e.target.value })}
            />
            <select
              aria-label={fr ? "Statut" : "Status"}
              value={row.status}
              onChange={e => updateRow(row.id, { status: e.target.value as FindingRow["status"] })}
            >
              <option value="NORMAL">{fr ? "Normal" : "Normal"}</option>
              <option value="ABNORMAL">{fr ? "Anormal" : "Abnormal"}</option>
              <option value="MONITOR">{fr ? "À surveiller" : "Monitor"}</option>
              <option value="URGENT">{fr ? "Urgent" : "Urgent"}</option>
            </select>
            <input
              aria-label={fr ? "Précision clinique" : "Clinical note"}
              placeholder={fr ? "Note clinique" : "Clinical note"}
              value={row.note}
              onChange={e => updateRow(row.id, { note: e.target.value })}
            />
            <button type="button" className={styles.iconBtn} onClick={() => removeRow(row.id)} aria-label={fr ? "Supprimer la ligne" : "Remove row"}>
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <div className={styles.summaryBar}>
        <button type="button" className={styles.secondaryBtn} onClick={addRow}>
          <Plus size={16} aria-hidden="true" /> {fr ? "Ajouter un critère" : "Add clinical finding"}
        </button>
        <button type="button" className={styles.insertBtn} disabled={disabled} onClick={insert}>
          <ClipboardPlus size={16} aria-hidden="true" /> {fr ? "Insérer dans le dossier" : "Insert structured findings"}
        </button>
      </div>
    </div>
  );
}

export function SpecialtyClinicalPanel(props: SpecialtyClinicalPanelProps) {
  switch (props.packageCode.toUpperCase()) {
    case "OBSTETRICS":
      return <ObstetricsTool lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
    case "PEDIATRICS":
      return <PediatricsTool lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
    case "CARDIOLOGY":
      return <CardiologyTool lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
    case "ENDOCRINOLOGY":
      return <EndocrinologyCohortTool lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
    case "ONCOLOGY":
      return <OncologyTool lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
    case "REHABILITATION":
      return <RehabilitationTool lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
    default:
      return <StructuredClinicalBuilder packageCode={props.packageCode.toUpperCase()} lang={props.lang} disabled={props.disabled} onInsertSummary={props.onInsertSummary} />;
  }
}
