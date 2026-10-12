// src/utils/trajectoryTimeline.js
//
// One chart per Trajectory card, as an SVG string: every reading is a dot placed
// by its real date and labelled with its value (above) and date (below); the
// plan-start date is marked where it falls; and, when a forecast is supplied, the
// without-action and with-action paths branch off the latest reading out to the
// forecast date, with the plan window shaded and "Today" marked.
//
// The left part of the axis (readings) and the right part (forecast, out to endDate) each have
// their own date scale, joined at the latest reading: a year of readings and a
// long forecast on one linear axis would squeeze the readings together on a
// phone. Shared by the on-screen card and the patient PDF; colours come in as a
// palette so each can use its own tokens.
//
//   palette:  { line, area, dot, ring, ink, muted, plan, planSoft, bad, good, font }
//   forecast: { sqH, intH, endDate, today? }   (omit when there is nothing to project)

const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const CHAR_W = 5.4; // approx. px per character at the 10px label size
const YEAR_MS = 365.25 * 24 * 3600 * 1000;

export function buildTimelineSvg({
  points, dates, decimals = 0, palette: c, planStart = null, forecast = null, W = 320, H = 176,
}) {
  const n = points.length;
  const L = 14, R = 14, T = 34, B = 50;
  const ts = dates.map(d => new Date(d).getTime());
  const t0 = ts[0], tl = ts[n - 1];
  const hasF = !!forecast && forecast.endDate && !Number.isNaN(new Date(forecast.endDate).getTime());
  const te = hasF ? new Date(forecast.endDate).getTime() : tl;
  const xs = hasF ? L + 0.5 * (W - L - R) : W - R;     // where readings end / forecast starts
  const xe = hasF ? W - R - 6 : W - R;

  const xOf = (t) => {
    if (t <= tl) return tl === t0 ? L : L + ((t - t0) / (tl - t0)) * (xs - L);
    return hasF && te > tl ? xs + ((Math.min(t, te) - tl) / (te - tl)) * (xe - xs) : xs;
  };
  const xi = (i) => (tl === t0 ? L + (xs - L) * (i / Math.max(1, n - 1)) : xOf(ts[i]));

  const vals = [...points];
  if (hasF) vals.push(forecast.sqH, forecast.intH);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.16; lo -= pad; hi += pad;
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const axisY = H - B + 6;
  const f = (v) => Number(v).toFixed(decimals);
  const fmt = (t, year) => new Date(t).toLocaleDateString('en-IN',
    year ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
  const fmtMY = (t) => new Date(t).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

  const line = points.map((v, i) => `${i ? 'L' : 'M'}${xi(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${xi(n - 1).toFixed(1)},${axisY} L${xi(0).toFixed(1)},${axisY} Z`;

  // ── plan window + marker ────────────────────────────────────────────────
  const ps = planStart ? new Date(planStart).getTime() : NaN;
  let planShade = '', planMark = '';
  if (!Number.isNaN(ps)) {
    const pe = ps + YEAR_MS;
    const a = xOf(Math.max(ps, t0)), b = xOf(Math.min(pe, te));
    if (hasF && b - a > 8 && pe > t0) {
      planShade = `<rect x="${a.toFixed(1)}" y="${T - 14}" width="${(b - a).toFixed(1)}" height="${(axisY - T + 14).toFixed(1)}" rx="6" style="fill:${c.planSoft}"/>`;
    }
    if (ps > t0 && ps < (hasF ? te : tl)) {
      const px = xOf(ps);
      const label = `Plan started ${fmt(ps, false)}`;
      const anchor = px + 4 + label.length * 4.9 > xs - 4 && px < xs ? 'end' : 'start';
      planMark = `<line x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="${T - 14}" y2="${axisY}" style="stroke:${c.plan}" stroke-width="1.5" stroke-dasharray="4 3"/>
    <text x="${(anchor === 'end' ? px - 4 : px + 4).toFixed(1)}" y="${(axisY - 6).toFixed(1)}" text-anchor="${anchor}" font-size="8.5" font-weight="700" style="fill:${c.plan};font-family:${c.font}">${esc(label)}</text>`;
    }
  }

  // ── forecast ────────────────────────────────────────────────────────────
  let fc = '', today = '';
  if (hasF) {
    const same = forecast.sqH === forecast.intH;
    const x0 = xs, y0 = y(points[n - 1]);
    const mid = (a, b) => a + (b - a) * 0.55;
    const xm = (x0 + xe) / 2;
    const sqP = `M${x0.toFixed(1)},${y0.toFixed(1)} L${xm.toFixed(1)},${y(points[n - 1] + (forecast.sqH - points[n - 1]) / 2).toFixed(1)} L${xe.toFixed(1)},${y(forecast.sqH).toFixed(1)}`;
    const inP = `M${x0.toFixed(1)},${y0.toFixed(1)} L${xm.toFixed(1)},${y(mid(points[n - 1], forecast.intH)).toFixed(1)} L${xe.toFixed(1)},${y(forecast.intH).toFixed(1)}`;
    const upSq = forecast.sqH >= forecast.intH;
    const lab = (v, col, above) => `<text x="${(xe - 8).toFixed(1)}" y="${(y(v) + (above ? -9 : 17)).toFixed(1)}" text-anchor="end" font-size="12" font-weight="700" style="fill:${col};font-family:${c.font}">${f(v)}</text>`;
    fc = same
      ? `<path d="${inP}" fill="none" style="stroke:${c.good}" stroke-width="2.6" stroke-dasharray="6 4" stroke-linejoin="round"/>
    <circle cx="${xe.toFixed(1)}" cy="${y(forecast.intH).toFixed(1)}" r="5" style="fill:${c.good}"/>${lab(forecast.intH, c.good, forecast.intH >= points[n - 1])}`
      : `<path d="${sqP}" fill="none" style="stroke:${c.bad}" stroke-width="2.4" stroke-dasharray="6 4"/>
    <path d="${inP}" fill="none" style="stroke:${c.good}" stroke-width="2.6" stroke-linejoin="round"/>
    <circle cx="${xe.toFixed(1)}" cy="${y(forecast.sqH).toFixed(1)}" r="5" style="fill:${c.bad}"/>${lab(forecast.sqH, c.bad, upSq)}
    <circle cx="${xe.toFixed(1)}" cy="${y(forecast.intH).toFixed(1)}" r="5" style="fill:${c.good}"/>${lab(forecast.intH, c.good, !upSq)}`;
    const td = forecast.today ? new Date(forecast.today).getTime() : Date.now();
    if (td > tl && td < te) {
      const tx = xOf(td);
      today = `<line x1="${tx.toFixed(1)}" x2="${tx.toFixed(1)}" y1="${T - 14}" y2="${axisY}" style="stroke:${c.ink}" stroke-opacity=".5" stroke-width="1" stroke-dasharray="2 3"/>
    <text x="${(tx + 3).toFixed(1)}" y="${(T - 7).toFixed(1)}" font-size="8.5" font-weight="600" style="fill:${c.ink};font-family:${c.font}">Today</text>`;
    }
  }
  const divider = hasF
    ? `<line x1="${xs.toFixed(1)}" x2="${xs.toFixed(1)}" y1="${T - 14}" y2="${axisY}" style="stroke:${c.muted}" stroke-opacity=".35" stroke-dasharray="1 3"/>
    <text x="${((xs + xe) / 2).toFixed(1)}" y="12" text-anchor="middle" font-size="8.5" font-weight="700" letter-spacing=".6" style="fill:${c.muted};font-family:${c.font}">FORECAST</text>
    <text x="${((L + xs) / 2).toFixed(1)}" y="12" text-anchor="middle" font-size="8.5" font-weight="700" letter-spacing=".6" style="fill:${c.muted};font-family:${c.font}">YOUR READINGS</text>` : '';

  // ── readings ────────────────────────────────────────────────────────────
  const dots = points.map((v, i) =>
    `<circle cx="${xi(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${i === n - 1 ? 5 : 4}" style="fill:${i === n - 1 ? c.dot : c.ring};stroke:${c.dot}" stroke-width="2"/>`).join('');
  const vtxt = points.map((v, i) => {
    const anchor = i === 0 ? 'start' : i === n - 1 && !hasF ? 'end' : 'middle';
    return `<text x="${xi(i).toFixed(1)}" y="${(y(v) - 9).toFixed(1)}" text-anchor="${anchor}" font-size="11" font-weight="700" style="fill:${c.ink};font-family:${c.font}">${f(v)}</text>`;
  }).join('');

  // Date labels; one that would touch the previous drops to a second row.
  let prevEnd = -Infinity, prevRow = 1;
  const dl = points.map((_, i) => {
    const text = fmt(ts[i], i === 0 || (i === n - 1 && !hasF));
    const w = text.length * CHAR_W;
    const anchor = i === 0 ? 'start' : i === n - 1 && !hasF ? 'end' : 'middle';
    const cx = xi(i);
    const start = anchor === 'start' ? cx : anchor === 'end' ? cx - w : cx - w / 2;
    const row = start < prevEnd + 4 ? (prevRow === 0 ? 1 : 0) : 0;
    prevEnd = start + w; prevRow = row;
    return `<text x="${cx.toFixed(1)}" y="${(axisY + 13 + row * 12).toFixed(1)}" text-anchor="${anchor}" font-size="10" style="fill:${c.muted};font-family:${c.font}">${esc(text)}</text>`;
  });
  if (hasF) {
    dl.push(`<text x="${xe.toFixed(1)}" y="${(axisY + 13).toFixed(1)}" text-anchor="end" font-size="10" style="fill:${c.muted};font-family:${c.font}">${esc(fmtMY(te))}</text>`);
  }

  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${n} readings${hasF ? ' and forecast' : ''}" xmlns="http://www.w3.org/2000/svg" style="display:block">
    ${planShade}
    <path d="${area}" style="fill:${c.area}"/>
    <line x1="${L}" x2="${W - R}" y1="${axisY}" y2="${axisY}" style="stroke:${c.muted}" stroke-opacity=".35"/>
    ${divider}${planMark}${today}
    <path d="${line}" fill="none" style="stroke:${c.line}" stroke-width="2.2" stroke-linejoin="round"/>
    ${fc}${dots}${vtxt}${dl.join('')}
  </svg>`;
}
