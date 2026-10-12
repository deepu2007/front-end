// src/utils/trajectoryPrintParts.js
//
// The Trajectory pieces both PDFs share, so the patient report and the
// doctor/navigator report show the same chart, plan date and predictions:
//   timelineHtml  the merged readings + forecast chart (see trajectoryTimeline.js)
//   headingHtml   the plan-start tile and the with/without-action tiles
//   trajectoryCss the styles for headingHtml
// Colours are literal hex: the print window has no :root design tokens.

import { buildTimelineSvg } from './trajectoryTimeline';
import { buildHeadingInfo, MIN_PROJECTION_GAP_MONTHS } from './triageUtils';

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// "Where it's heading": plan start date plus the prediction with and
// without action, from the same buildHeadingInfo the on-screen card uses.
// No prediction when the first and last draws are under MIN_PROJECTION_GAP_MONTHS apart.
export const headingHtml = (cd, interventionDate, fmtUnit = (u) => esc(u)) => {
  const info = buildHeadingInfo({
    markerName: cd.markerName, drawDates: cd.drawDates, last: cd.last, slope: cd.slope,
    threshold: cd.threshold, yMin: cd.yMin, yMax: cd.yMax, interventionDate,
  });
  const mon = (d) => d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const day = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const unit = esc(fmtUnit(cd.unit));
  const dec = info.decimals ?? (cd.yMax < 20 ? 1 : 0);
  const f = (v) => Number(v).toFixed(dec);
  const plan = info.planStart
    ? `<div class="fc-plan"><div class="fc-l">Your plan</div><div class="fc-big">Started ${esc(day(info.planStart))}</div><div class="fc-sub">12-month window · review by ${esc(mon(info.planEnd))}</div></div>` : '';
  if (!info.canProject) {
    return `<div class="fc-row">${plan}<div class="fc-none">Not enough history to project yet. Predictions appear once your first and last draws are at least ${MIN_PROJECTION_GAP_MONTHS} months apart.</div></div>`;
  }
  const delta = (v) => { const x = v - cd.last; return `${x > 0 ? '▲' : '▼'} ${Math.abs(x).toFixed(dec)} ${x > 0 ? 'higher' : 'lower'}`; };
  if (info.same) {
    return `<div class="fc-row">${plan}<div class="fc-same"><b>${f(info.sqH)}</b> ${unit} by ${esc(mon(info.endDate))} — ${info.sqH !== cd.last ? 'already moving the right way; expected to keep going with or without action.' : 'expected to hold steady with or without action.'}</div></div>`;
  }
  return `<div class="fc-row">${plan}
    <div class="fc-tile bad"><div class="fc-l">${esc(mon(info.endDate))} · no action</div><div class="fc-v">${f(info.sqH)} <small>${unit}</small></div><div class="fc-d">${delta(info.sqH)}</div></div>
    <div class="fc-tile good"><div class="fc-l">${esc(mon(info.endDate))} · with action</div><div class="fc-v">${f(info.intH)} <small>${unit}</small></div><div class="fc-d">${delta(info.intH)}</div></div>
  </div>`;
};


// One chart: every reading (values + dates), the plan-start date, and the 24-month
// with/without-action paths, from the same builder the on-screen Trajectory card uses.
export const timelineHtml = (cd, planStart) => {
  const info = buildHeadingInfo({
    markerName: cd.markerName, drawDates: cd.drawDates, last: cd.last, slope: cd.slope,
    threshold: cd.threshold, yMin: cd.yMin, yMax: cd.yMax, interventionDate: planStart,
  });
  const col = cd.band === 'bad' ? '#8C2A2F' : cd.band === 'warn' ? '#8A6A1F' : '#1F6F6A';
  return `<div style="max-width:500px;margin:0 auto">${buildTimelineSvg({
    points: cd.points, dates: cd.drawDates, decimals: cd.yMax < 20 ? 1 : 0, planStart,
    forecast: info.canProject ? { sqH: info.sqH, intH: info.intH, endDate: info.endDate } : null,
    palette: {
      line: col, area: 'rgba(138,106,31,.10)', dot: col, ring: '#FFFFFF', ink: '#1B2A41', muted: '#4A5568',
      plan: '#7A5A10', planSoft: '#FDF3E3', bad: '#8C2A2F', good: '#245A33', font: '"Inter Tight",sans-serif',
    },
  })}</div>`;
};

export const trajectoryCss = `
.fc-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:8px;margin-top:8px;break-inside:avoid}
.fc-plan{background:#FDF3E3;border:1px solid #F0DCB6;border-radius:10px;padding:8px 10px;grid-column:span 1}
.fc-tile{border-radius:10px;padding:8px 10px;border:1px solid transparent}
.fc-tile.bad{background:#FDF0F0;border-color:#F2D4D4}.fc-tile.good{background:#E8F5EE;border-color:#C9E6D6}
.fc-l{font-size:8.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#7A5A10}
.fc-tile.bad .fc-l,.fc-tile.bad .fc-d{color:#8C2A2F}.fc-tile.good .fc-l,.fc-tile.good .fc-d{color:#245A33}
.fc-big{font-family:"Cormorant Garamond",serif;font-size:16px;font-weight:600;line-height:1.15;color:#0F1C30;margin-top:3px}
.fc-sub{font-size:9px;color:#4A5568;margin-top:1px}
.fc-v{font-family:"Cormorant Garamond",serif;font-size:21px;font-weight:600;line-height:1.1;color:#1A2841;margin-top:3px}
.fc-v small{font-family:"Inter Tight",sans-serif;font-size:9.5px;font-weight:400;color:#4A5568}
.fc-d{font-size:9.5px;font-weight:700;margin-top:1px}
.fc-same,.fc-none{grid-column:span 2;background:#F6F1E4;border-radius:10px;padding:9px 11px;font-size:10.5px;color:#4A5568;align-self:stretch;display:flex;align-items:center;gap:4px}
.fc-same b{font-family:"Cormorant Garamond",serif;font-size:18px;color:#245A33}
`;
