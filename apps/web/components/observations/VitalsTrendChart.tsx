"use client";
/** Chart of one vital sign over time, from rows the page has already read. It draws only; it reads nothing and judges no value. */
import "./vitals-trend.css";
import { buildTrend, layout, DEFAULT_GEOMETRY } from "../../lib/observations/vitals-trend";
import type { TrendRow } from "../../lib/observations/vitals-trend";
import { showTime, useFacilityProfile } from "../../lib/facility-profile";

const text = {
  en: {
    title: "Verified numeric trend",
    note: "Only verified numeric measurements of a single unit are plotted. No reference range, threshold or interpretation is shown.",
    none: "No verified numeric measurements to plot for this code.",
    mixed: "Measurements use more than one unit, so no chart is drawn and no conversion is attempted. See the table.",
    excluded: (n: number) => `${n} other row${n === 1 ? "" : "s"} (unverified, corrected, rejected, invalidated or non-numeric) appear in the table only.`,
    summary: (n: number, unit: string, min: number, max: number, from: string, to: string) =>
      `Line chart of ${n} verified measurement${n === 1 ? "" : "s"} in ${unit}, lowest ${min}, highest ${max}, from ${from} to ${to}.`,
    axisLow: "Lowest",
    axisHigh: "Highest",
  },
  fr: {
    title: "Tendance numérique vérifiée",
    note: "Seules les mesures numériques vérifiées, dans une seule unité, sont tracées. Aucune valeur de référence, seuil ou interprétation n'est affiché.",
    none: "Aucune mesure numérique vérifiée à tracer pour ce code.",
    mixed: "Les mesures utilisent plusieurs unités : aucun graphique n'est tracé et aucune conversion n'est tentée. Voir le tableau.",
    excluded: (n: number) => `${n} autre${n === 1 ? "" : "s"} ligne${n === 1 ? "" : "s"} (non vérifiée, corrigée, rejetée, invalidée ou non numérique) uniquement dans le tableau.`,
    summary: (n: number, unit: string, min: number, max: number, from: string, to: string) =>
      `Courbe de ${n} mesure${n === 1 ? "" : "s"} vérifiée${n === 1 ? "" : "s"} en ${unit}, minimum ${min}, maximum ${max}, du ${from} au ${to}.`,
    axisLow: "Minimum",
    axisHigh: "Maximum",
  },
} as const;

/** `words` replaces the verified-observation wording where the rows are other recorded measurements (growth of a child). */
export default function VitalsTrendChart({ rows, locale, words }: { rows: readonly TrendRow[]; locale: "en" | "fr"; words?: { title: string; note: string; none: string } }) {
  useFacilityProfile();
  const t = { ...text[locale], ...words };
  const trend = buildTrend(rows);
  const g = DEFAULT_GEOMETRY;
  return (
    <section className="syn-vt" aria-labelledby="syn-vt-title" data-trend-kind={trend.kind}>
      <h3 id="syn-vt-title">{t.title}</h3>
      <p className="syn-vt-note">{t.note}</p>
      {trend.kind === "none" && <p className="syn-vt-empty" role="status">{trend.reason === "mixed_units" ? t.mixed : t.none}</p>}
      {trend.kind === "ok" && (() => {
        const pts = layout(trend, g);
        const from = showTime(trend.points[0].measuredAt), to = showTime(trend.points[trend.points.length - 1].measuredAt);
        return (
          <figure className="syn-vt-figure">
            <svg viewBox={`0 0 ${g.width} ${g.height}`} role="img" aria-label={words ? `${words.title} (${trend.unit}): ${trend.points.map((p) => `${showTime(p.measuredAt)} ${p.v}`).join("; ")}` : t.summary(trend.points.length, trend.unit, trend.min, trend.max, from, to)} preserveAspectRatio="xMidYMid meet">
              <rect x="0" y="0" width={g.width} height={g.height} className="syn-vt-bg" />
              <line x1={g.padLeft} y1={g.padTop} x2={g.padLeft} y2={g.height - g.padBottom} className="syn-vt-axis" />
              <line x1={g.padLeft} y1={g.height - g.padBottom} x2={g.width - g.padRight} y2={g.height - g.padBottom} className="syn-vt-axis" />
              <text x={g.padLeft - 6} y={g.padTop + 4} textAnchor="end" className="syn-vt-label">{trend.max}</text>
              <text x={g.padLeft - 6} y={g.height - g.padBottom} textAnchor="end" className="syn-vt-label">{trend.min}</text>
              <text x={g.padLeft} y={g.height - 8} textAnchor="start" className="syn-vt-label">{from}</text>
              <text x={g.width - g.padRight} y={g.height - 8} textAnchor="end" className="syn-vt-label">{to}</text>
              {pts.length > 1 && <polyline points={pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} className="syn-vt-line" fill="none" />}
              {pts.map((p) => <circle key={p.id} cx={p.x} cy={p.y} r="4" className="syn-vt-dot" />)}
            </svg>
            <figcaption>{trend.unit} · {t.axisLow} {trend.min} · {t.axisHigh} {trend.max}</figcaption>
          </figure>
        );
      })()}
      {trend.excluded > 0 && <p className="syn-vt-note">{t.excluded(trend.excluded)}</p>}
    </section>
  );
}
