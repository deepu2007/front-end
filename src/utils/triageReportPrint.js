// src/utils/triageReportPrint.js
//
// 15 Jul 2026: extracted for the new patient-chat "download my triage report"
// capability (get_triage_report tool). The existing "Download PDF" button in
// TriageReportModal.js is NOT a server-generated PDF — it's entirely
// client-side: build an HTML string, open a blank browser window, inject it,
// call the browser's native window.print(). There is no PDF file, no
// download URL, nothing a backend tool call can hand back as a link. So the
// chat flow has to trigger this exact same client-side mechanism itself.
//
// These functions are copied verbatim from TriageReportModal.js (not
// refactored out of it) — deliberately, to avoid any risk of changing
// behavior in the already-working, heavily-relied-on modal while adding a
// new caller. If you touch the report layout/logic, keep both copies in
// sync, or take on the (real, but riskier) refactor to have the modal import
// from here instead.
//
// KNOWN UX RISK: window.open() here is triggered from an async callback
// (chat tool_result arriving after an SSE stream), not a direct synchronous
// click handler — some browsers' popup blockers are more aggressive about
// blocking window.open() calls that aren't in the direct call stack of a
// user gesture. TriageReportModal's own handleDownload already defends
// against this (checks `if (!win)` and alerts the user) — downloadTriageReportPdf
// below does the same, returning a structured result so the chat can tell
// the patient explicitly to check their popup blocker rather than failing
// silently.

const rl = (level) => {
  if (!level) return 'unknown';
  const s = level.toString().toLowerCase();
  if (s === 'high') return 'high';
  if (s === 'moderate' || s === 'medium') return 'moderate';
  if (s === 'low') return 'low';
  return 'unknown';
};

const riskColor  = (l) => ({ high:'var(--rpt-bad)', moderate:'var(--rpt-warn)', low:'var(--rpt-good)', unknown:'var(--rpt-ink-4)' })[rl(l)] || 'var(--rpt-ink-4)';
const riskTint   = (l) => ({ high:'var(--rpt-bad-tint)', moderate:'var(--rpt-warn-tint)', low:'var(--rpt-good-tint)', unknown:'var(--rpt-bg-2)' })[rl(l)] || 'var(--rpt-bg-2)';
const statusCls  = (s) => s === 'bad' || s === 'critical' ? 'bad' : s === 'warn' || s === 'elevated' ? 'warn' : s === 'good' || s === 'normal' ? 'good' : 'info';

const fmtDate = (d) => { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }); };
const fmtLong = (d) => { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' }); };

const parseJson = (raw) => {
  if (!raw) return null;
  try { return JSON.parse(raw.replace(/```json|```/g,'').trim()); } catch { return null; }
};
const parseList = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try { const p = JSON.parse(raw); return Array.isArray(p) ? p : []; } catch { return []; }
};

const buildMarkers = (claudeResult) => {
  if (!claudeResult?.markers) return [];
  return claudeResult.markers.map(m => ({
    name: m.name || '—',
    value: m.value,
    unit: m.unit || '',
    range: m.reference || m.ref || '—',
    // Map Claude's status strings to our 3 tiers: bad / warn / good
    // Claude returns: critical, elevated, borderline, normal, optimal, low, high, abnormal
    status: (['critical','very high','very low','dangerously'].some(s => String(m.status||'').toLowerCase().includes(s))
      ? 'bad'
      : (['elevated','borderline','high','low','above','below','abnormal','outside'].some(s => String(m.status||'').toLowerCase().includes(s))
        ? 'warn'
        : 'good')),
    delta: m.delta || null,
  }));
};

const buildPrintHtml = (reportId, patient, triage, markers, missing, healthRecord, history = []) => {
  const level = rl(triage.consensusRiskLevel);
  const score = triage.consensusRiskScore ?? 0;
  const initials = `${patient?.firstName?.[0]||''}${patient?.lastName?.[0]||''}`.toUpperCase();
  const fullName = `${patient?.firstName||''} ${patient?.lastName||''}`.trim() || 'Patient';

  const statusLabel = (s) => s === 'bad' ? 'OUT OF RANGE' : s === 'warn' ? 'BORDERLINE' : 'OPTIMAL';
  const statusColor = (s) => s === 'bad' ? '#B0432C' : s === 'warn' ? '#B0892C' : '#3A7A4C';
  const statusBg    = (s) => s === 'bad' ? '#ECCFC5' : s === 'warn' ? '#EFE3C0' : '#DAE7D8';

  const markerRows = markers.map(m => `
    <tr>
      <td style="padding:9px 8px;border-bottom:1px solid #EDE4CF;font-weight:500">${m.name}</td>
      <td style="padding:9px 8px;border-bottom:1px solid #EDE4CF;font-family:'Cormorant Garamond',serif;font-size:16px">${m.value??'—'} <span style="font-size:10px;color:#8A8F9D">${m.unit}</span></td>
      <td style="padding:9px 8px;border-bottom:1px solid #EDE4CF;font-family:monospace;font-size:11px;color:#8A8F9D">ref ${m.range}</td>
      <td style="padding:9px 8px;border-bottom:1px solid #EDE4CF">
        <span style="font-size:10px;font-weight:600;padding:2px 8px;border-radius:99px;background:${statusBg(m.status)};color:${statusColor(m.status)};text-transform:uppercase;letter-spacing:.04em">${statusLabel(m.status)}</span>
      </td>
    </tr>`).join('');

  const missingHtml = missing.length > 0 ? `
    <div style="background:#F4EBCF;border:1px solid #EFE3C0;border-radius:8px;padding:10px 14px;margin:16px 0;font-size:12px;color:#7a5a10">
      ⚠ <strong>Missing markers:</strong> ${missing.join(', ')}
    </div>` : '';

  const ringSize = 80, rs = 7;
  const r2 = (ringSize - rs) / 2;
  const C2 = 2 * Math.PI * r2;
  const rOffset = C2 * (1 - score / 100);
  const rColor2 = score >= 70 ? '#B0432C' : score >= 40 ? '#B0892C' : '#3A7A4C';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Previu Smart Report — ${fullName}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500;1,600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet"/>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Inter Tight",sans-serif;background:#F4EEE3;color:#1A2841;font-size:13px;padding:28px 36px 60px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{margin:1.5cm 2cm}
.topbar{display:flex;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid #E2D7BF;margin-bottom:20px}
.brand{display:flex;align-items:center;gap:12px}
.brand-mark{width:32px;height:32px;border:1.5px solid #B0892C;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#8A6A1F;font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:600;font-size:19px}
.brand-name{font-family:"Cormorant Garamond",serif;font-size:20px;font-weight:600;color:#1A2841}
.brand-sub{font-size:9px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.14em;margin-top:2px}
.ph{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:14px;padding:18px 22px;display:grid;grid-template-columns:1fr auto;gap:20px;align-items:center;margin-bottom:18px}
.ph-l{display:flex;align-items:center;gap:16px}
.avatar{width:52px;height:52px;border-radius:50%;background:#1A2841;display:flex;align-items:center;justify-content:center;color:#B0892C;font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:600;font-size:22px;border:1.5px solid #B0892C}
.pname{font-family:"Cormorant Garamond",serif;font-size:20px;font-weight:500;color:#1A2841;margin-bottom:5px}
.pmeta{font-size:11px;color:#5A6478}
.ph-r{display:flex;gap:24px;align-items:center}
.ring-area{display:flex;align-items:center;gap:12px}
.score-v{font-family:"Cormorant Garamond",serif;font-weight:500;font-size:36px;letter-spacing:-.02em;line-height:1;color:#1A2841}
.score-v sup{font-size:12px;color:#8A8F9D;font-family:"Inter Tight",sans-serif}
.score-lbl{font-size:9px;text-transform:uppercase;letter-spacing:.14em;color:#8A8F9D;margin-top:4px}
.score-band{font-size:11px;font-weight:600;margin-top:4px}
.stats{display:flex;gap:16px;padding-left:18px;border-left:1px solid #E2D7BF}
.sl{font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:#8A8F9D;margin-bottom:3px}
.sv{font-family:"Cormorant Garamond",serif;font-weight:500;font-size:18px;color:#1A2841}
.section-title{font-size:10.5px;text-transform:uppercase;letter-spacing:.16em;color:#1A2841;font-weight:600;margin:22px 0 10px}
.ai-box{background:#1A2841;color:#F4EEE3;border-radius:14px;padding:18px 22px;margin:16px 0;display:grid;grid-template-columns:auto 1fr;gap:16px}
.ai-glyph{width:34px;height:34px;border-radius:50%;border:1px solid #B0892C;display:flex;align-items:center;justify-content:center;color:#B0892C;font-size:14px}
.ai-lbl{font-size:9px;text-transform:uppercase;letter-spacing:.18em;color:#B0892C;margin-bottom:6px;font-weight:600}
.ai-title{font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:500;font-size:19px;color:#FBF7EE;margin-bottom:6px}
.ai-body{font-size:12.5px;color:rgba(244,238,227,.78);line-height:1.6}
.bm-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-bottom:16px}
.bm{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:12px 12px 10px}
.bm-name{font-size:9.5px;font-weight:600;color:#5A6478;text-transform:uppercase;letter-spacing:.12em;margin-bottom:8px}
.bm-val{font-family:"Cormorant Garamond",serif;font-size:28px;font-weight:500;color:#1A2841;letter-spacing:-.025em;line-height:1}
.bm-unit{font-size:10px;color:#8A8F9D}
.bm-foot{display:flex;align-items:center;justify-content:space-between;margin-top:8px;font-size:10px;color:#8A8F9D}
.bm-range{font-family:monospace;font-size:9.5px}
.mk-table{width:100%;border-collapse:collapse}
.mk-table th{text-align:left;padding:6px 8px;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#8A8F9D;border-bottom:2px solid #E2D7BF}
.rec{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:13px 16px;font-size:13px;color:#2D3A52;line-height:1.65}
.action{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:13px 15px;margin-bottom:8px;display:grid;grid-template-columns:auto 1fr auto;gap:12px}
.pb{width:42px;padding:4px 0;border-radius:99px;text-align:center;font-weight:600;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase}
.pb.p1{background:#B0432C;color:#FBF7EE} .pb.p2{background:#B0892C;color:#FBF7EE} .pb.p3{background:#324769;color:#FBF7EE}
.acat{font-size:9.5px;text-transform:uppercase;letter-spacing:.12em;color:#8A6A1F;font-weight:600;margin-bottom:3px}
.atitle{font-family:"Cormorant Garamond",serif;font-size:15px;font-weight:500;color:#1A2841;margin-bottom:4px}
.abody{font-size:11.5px;color:#5A6478;line-height:1.55}
.aw{text-align:right;font-size:10px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.1em}
.aw strong{display:block;font-family:"Cormorant Garamond",serif;font-style:italic;font-size:14px;color:#1A2841;text-transform:none;font-weight:500;margin-top:2px}
.footer{margin-top:36px;padding-top:14px;border-top:1px solid #E2D7BF;display:flex;justify-content:space-between;font-size:10px;color:#8A8F9D}
</style>
</head>
<body>
<div class="topbar">
  <div class="brand">
    <div class="brand-mark">P</div>
    <div><div class="brand-name">Previu</div><div class="brand-sub">Health AI Intelligence Report</div></div>
  </div>
  <div style="font-size:11px;color:#5A6478">Report <strong>${reportId}</strong> &nbsp;·&nbsp; Draw date <strong>${fmtDate(healthRecord?.drawDate)}</strong> &nbsp;·&nbsp; Generated <strong>${fmtDate(triage.createdAt)}</strong></div>
</div>

<div class="ph">
  <div class="ph-l">
    <div class="avatar">${initials}</div>
    <div>
      <div class="pname">${fullName}</div>
      <div class="pmeta">${[patient?.age ? `${patient.age}y` : '', patient?.gender || '', patient?.bloodType ? `Blood ${patient.bloodType}` : '', healthRecord?.labName || '', healthRecord?.fileName || ''].filter(Boolean).join(' · ')}</div>
    </div>
  </div>
  <div class="ph-r">
    <div class="ring-area">
      <svg width="${ringSize}" height="${ringSize}">
        <circle cx="${ringSize/2}" cy="${ringSize/2}" r="${r2}" fill="none" stroke="#E2D7BF" stroke-width="${rs}"/>
        <circle cx="${ringSize/2}" cy="${ringSize/2}" r="${r2}" fill="none" stroke="${rColor2}" stroke-width="${rs}"
          stroke-dasharray="${C2}" stroke-dashoffset="${rOffset}" stroke-linecap="round"
          transform="rotate(-90 ${ringSize/2} ${ringSize/2})"/>
      </svg>
      <div>
        <div class="score-v">${score}<sup>/100</sup></div>
        <div class="score-lbl">Risk Score</div>
        <div class="score-band" style="color:${rColor2}">${String(triage.consensusRiskLevel||'—').toUpperCase()}</div>
      </div>
    </div>
    <div class="stats">
      <div><div class="sl">Claude AI</div><div class="sv">${triage.claudeRiskScore??'—'}</div></div>
      <div><div class="sl">Rnd Forest</div><div class="sv">${triage.rfRiskScore??'—'}</div></div>
      <div><div class="sl">Markers</div><div class="sv">${markers.length}</div></div>
    </div>
  </div>
</div>

${triage.hasAcuteAlert ? `<div style="background:linear-gradient(135deg,#8C2A2F,#B0432C);color:#FBF7EE;border-radius:12px;padding:14px 18px;margin-bottom:16px;display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center">
  <div style="font-size:20px">🚨</div>
  <div><div style="font-family:'Cormorant Garamond',serif;font-size:16px;font-weight:500;margin-bottom:3px">Acute Alert — Immediate Clinical Review Required</div><div style="font-size:12px;color:rgba(244,238,227,.85)">${triage.acuteAlertDetail||''}</div></div>
</div>` : ''}

${triage.claudeKeyFindings ? `
<div class="ai-box">
  <div class="ai-glyph">🧠</div>
  <div>
    <div class="ai-lbl">Claude AI · Clinical Intelligence</div>
    <div class="ai-title">Key Findings</div>
    <div class="ai-body">${triage.claudeKeyFindings}</div>
  </div>
</div>` : ''}

${markers.length > 0 ? `
<div class="section-title">Key Biomarkers</div>
<div class="bm-grid">
${markers.slice(0,8).map(m => `
  <div class="bm">
    <div class="bm-name">${m.name}</div>
    <div class="bm-val">${m.value??'—'} <span class="bm-unit">${m.unit}</span></div>
    <div class="bm-foot"><span class="bm-range">ref ${m.range}</span>
      <span style="font-size:9px;font-weight:600;padding:1px 6px;border-radius:99px;background:${statusBg(m.status)};color:${statusColor(m.status)}">${statusLabel(m.status)}</span>
    </div>
  </div>`).join('')}
</div>
<div class="section-title">All Markers</div>
<table class="mk-table">
  <thead><tr><th>Marker</th><th>Value</th><th>Reference</th><th>Status</th></tr></thead>
  <tbody>${markerRows}</tbody>
</table>` : ''}

${triage.claudeRecommendation ? `
<div class="section-title">Clinical Recommendation</div>
<div class="rec">${triage.claudeRecommendation}</div>` : ''}

${missingHtml}

<div class="section-title" style="margin-top:28px;border-top:2px solid #E2D7BF;padding-top:18px">Disease Risk Analysis</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:4px">
${(()=>{
  const risks=[];
  const hasM=(n)=>markers.some(m=>m.name?.toLowerCase().includes(n));
  const cvd=markers.filter(m=>['ldl','hdl','triglyceride','cholesterol','crp','apob','homocysteine'].some(k=>m.name?.toLowerCase().includes(k)));
  if(cvd.length>0){
    const pct=Math.min(Math.round(score*0.35),95);
    const clr=pct>=60?'#B0432C':pct>=35?'#B0892C':'#3A7A4C';
    risks.push(`<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:14px 16px">
      <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:.1em;color:#8A8F9D;margin-bottom:2px">10-year ASCVD</div>
      <div style="font-family:'Cormorant Garamond',serif;font-size:17px;font-weight:500;color:#1A2841;margin-bottom:6px">Cardiovascular Disease</div>
      <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:6px">
        <span style="font-family:'Cormorant Garamond',serif;font-size:32px;font-weight:500;color:${clr};line-height:1">${pct}%</span>
        <span style="font-size:10px;font-weight:600;padding:2px 8px;border-radius:99px;background:${statusBg(pct>=60?'bad':pct>=35?'warn':'good')};color:${clr}">${pct>=60?'ELEVATED':pct>=35?'BORDERLINE':'LOW'}</span>
      </div>
      <div style="font-size:11.5px;color:#5A6478;line-height:1.5">Based on lipid panel: ${cvd.map(m=>m.name+' '+m.value).join(', ')}</div>
    </div>`);
  }
  const met=markers.filter(m=>['glucose','hba1c','insulin','homa','triglyceride','hdl'].some(k=>m.name?.toLowerCase().includes(k)));
  if(met.length>0){
    const bad=met.filter(m=>m.status!=='good').length;
    const pct=Math.min(Math.round(bad/Math.max(met.length,1)*80),85);
    const clr=pct>=50?'#B0432C':pct>=25?'#B0892C':'#3A7A4C';
    risks.push(`<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:14px 16px">
      <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:.1em;color:#8A8F9D;margin-bottom:2px">Current presence</div>
      <div style="font-family:'Cormorant Garamond',serif;font-size:17px;font-weight:500;color:#1A2841;margin-bottom:6px">Metabolic Syndrome</div>
      <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:6px">
        <span style="font-family:'Cormorant Garamond',serif;font-size:32px;font-weight:500;color:${clr};line-height:1">${pct}%</span>
        <span style="font-size:10px;font-weight:600;padding:2px 8px;border-radius:99px;background:${statusBg(pct>=50?'bad':pct>=25?'warn':'good')};color:${clr}">${pct>=50?'HIGH':pct>=25?'ELEVATED':'LOW'}</span>
      </div>
      <div style="font-size:11.5px;color:#5A6478;line-height:1.5">${bad} of ${met.length} metabolic markers outside optimal range</div>
    </div>`);
  }
  return risks.join('')||'<div style="color:#8A8F9D;font-size:13px;padding:12px">Insufficient marker data for disease risk analysis.</div>';
})()}
</div>

<div class="section-title" style="margin-top:24px">Trajectory &amp; Convergence</div>
${history.length > 0 ? `
<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:14px 16px;margin-bottom:12px">
  <div style="font-size:10px;text-transform:uppercase;letter-spacing:.14em;color:#8A8F9D;margin-bottom:10px;font-weight:700">Longitudinal Marker Comparison · ${history.length + 1} draws</div>
  <table style="width:100%;border-collapse:collapse;font-size:12px">
    <thead>
      <tr style="border-bottom:2px solid #E2D7BF">
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Marker</th>
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Current</th>
        ${history.map((_,i)=>`<th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Draw -${i+1}</th>`).join('')}
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Trend</th>
      </tr>
    </thead>
    <tbody>
    ${markers.slice(0,8).map(m=>{
      const priorVals=history.map(h=>{
        try{
          const pr=JSON.parse((h.claudeRawResponse||'{}').replace(/```json|```/g,'').trim());
          const pm=(pr.markers||[]).find(x=>x.name?.toLowerCase().includes(m.name?.toLowerCase().split(' ')[0]));
          return pm?pm.value:null;
        }catch{return null;}
      });
      const prev=priorVals.find(v=>v!=null);
      const curr=parseFloat(m.value);
      const pre=parseFloat(prev);
      const delta=!isNaN(curr)&&!isNaN(pre)?(curr-pre).toFixed(2):null;
      const arrow=delta===null?'—':parseFloat(delta)>0?'↑':parseFloat(delta)<0?'↓':'→';
      const ac=delta===null?'#8A8F9D':parseFloat(delta)>0?(m.status==='bad'?'#B0432C':'#3A7A4C'):'#3A7A4C';
      return `<tr style="border-bottom:1px solid #EDE4CF">
        <td style="padding:8px 8px;font-weight:500;color:#1A2841">${m.name}</td>
        <td style="padding:8px 8px;font-family:'Cormorant Garamond',serif;font-size:15px;color:#1A2841">${m.value??'—'} <span style="font-size:10px;color:#8A8F9D">${m.unit}</span></td>
        ${priorVals.map(v=>`<td style="padding:8px 8px;color:#8A8F9D;font-size:12px">${v??'—'}</td>`).join('')}
        <td style="padding:8px 8px;font-weight:700;font-size:15px;color:${ac}">${arrow} ${delta??`<span style="font-size:10px;color:#8A8F9D">No prior</span>`}</td>
      </tr>`;
    }).join('')}
    </tbody>
  </table>
</div>` : '<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:8px;padding:11px 14px;margin-bottom:12px;font-size:12px;color:#8A8F9D">Upload 2+ blood test reports to enable longitudinal trajectory tracking.</div>'}
<div style="background:#1A2841;color:#F4EEE3;border-radius:12px;padding:16px 20px;margin-bottom:12px;display:grid;grid-template-columns:auto 1fr;gap:14px">
  <div style="width:32px;height:32px;border-radius:50%;border:1px solid #B0892C;display:flex;align-items:center;justify-content:center;color:#B0892C;font-size:13px">📈</div>
  <div>
    <div style="font-size:9px;text-transform:uppercase;letter-spacing:.18em;color:#B0892C;margin-bottom:5px;font-weight:600">AI Direction Assessment</div>
    <div style="font-family:'Cormorant Garamond',serif;font-style:italic;font-size:18px;color:${score>=70?'#ECCFC5':score>=40?'#EFE3C0':'#DAE7D8'};margin-bottom:5px">${score>=70?'Deteriorating':score>=40?'Watch — Intervention Needed':'Stable'}</div>
    <div style="font-size:12px;color:rgba(244,238,227,.78);line-height:1.55">${triage.claudeKeyFindings||''} ${triage.claudeRecommendation?'Recommendation: '+triage.claudeRecommendation:''}</div>
  </div>
</div>
${(()=>{
  const systems=[
    {l:'Cardiovascular',keys:['ldl','hdl','triglyceride','cholesterol','crp','apob']},
    {l:'Metabolic',keys:['glucose','hba1c','insulin','homa']},
    {l:'Renal',keys:['egfr','creatinine','urea','uacr']},
    {l:'Hepatic',keys:['alt','ast','ggt','bilirubin']},
    {l:'Inflammatory',keys:['crp','ferritin','fibrinogen']},
  ];
  return systems.map(s=>{
    const sm=markers.filter(m=>s.keys.some(k=>m.name?.toLowerCase().includes(k)));
    if(!sm.length)return'';
    const ab=sm.filter(m=>m.status!=='good');
    return`<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-left:3px solid ${ab.length?'#B0892C':'#3A7A4C'};border-radius:8px;padding:10px 14px;margin-bottom:7px;display:flex;align-items:center;justify-content:space-between">
      <div style="font-family:'Cormorant Garamond',serif;font-size:15px;color:#1A2841;font-weight:500">${s.l}</div>
      <div style="display:flex;gap:8px;align-items:center">
        <span style="font-size:10px;color:#8A8F9D">${sm.length} marker${sm.length!==1?'s':''}</span>
        ${ab.length?ab.map(m=>`<span style="font-size:9.5px;font-weight:600;padding:2px 7px;border-radius:99px;background:#EFE3C0;color:#8A6A1F">${m.name} ${m.value}</span>`).join(''):`<span style="font-size:9.5px;font-weight:600;padding:2px 7px;border-radius:99px;background:#DAE7D8;color:#3A7A4C">All optimal</span>`}
      </div>
    </div>`;
  }).join('');
})()}

<div class="section-title" style="margin-top:24px">Action Plan</div>
${[
  triage.hasAcuteAlert ? { p:'P1', cat:'Urgent', title:'Immediate clinical review', body: triage.acuteAlertDetail||'', win:'Today' } : null,
  triage.claudeRecommendation ? { p: triage.hasAcuteAlert ? 'P2' : 'P1', cat:'Recommendation', title:'Follow clinical recommendation', body: triage.claudeRecommendation, win:'This week' } : null,
  missing.length > 0 ? { p:'P2', cat:'Diagnostics', title:'Order missing markers', body: missing.join(', '), win:'Next visit' } : null,
  { p:'P3', cat:'Monitoring', title:'Schedule 90-day re-panel', body:'Re-test to track marker trends and trajectory.', win:'90 days' },
].filter(Boolean).map(a => `
  <div class="action">
    <span class="pb ${a.p.toLowerCase()}">${a.p}</span>
    <div><div class="acat">${a.cat}</div><div class="atitle">${a.title}</div><div class="abody">${a.body}</div></div>
    <div class="aw">Window<strong>${a.win}</strong></div>
  </div>`).join('')}

<div class="footer">
  <span>🔒 Your data is private, secure, and yours for life.</span>
  <span>© 2026 Previu Health · AI-assisted report · For clinical use under guidance of a licensed provider</span>
</div>
</body></html>`;
};

// ── Chat-callable entry point ──────────────────────────────────────────────
//
// Mirrors TriageReportModal's handleDownload() exactly, but as a standalone
// function operating on plain data (patient + one TriageResultDTO.Response +
// the full triage-history array for trend context) instead of component
// props/state — callable from toolRouter.js with no React context needed.
//
// healthRecord is NOT a separate fetch — TriageResultDTO.Response already
// carries `drawDate` directly on itself (added in the Sprint 13 fix so the
// trend X-axis uses real draw dates, not triage creation time), so we shim
// a minimal { drawDate } object rather than requiring a second API call.
//
// @param patient        { id, firstName, lastName } — already available in chat context
// @param triageResult    a single TriageResultDTO.Response — normally the most
//                        recent entry from GET /api/patients/{id}/triage-history
// @param triageHistory   the full array from that same endpoint, for trend context
// @returns { success: true } or { success: false, reason: 'popup_blocked' | 'no_data' }
export function downloadTriageReportPdf(patient, triageResult, triageHistory = []) {
  if (!triageResult) {
    return { success: false, reason: 'no_data' };
  }

  const claudeResult = parseJson(triageResult.claudeRawResponse);
  const markers       = buildMarkers(claudeResult);
  const missingC       = parseList(triageResult.claudeMissingMarkers);
  const missingRf      = parseList(triageResult.rfMissingKeys);
  const _seen = new Set();
  const allMissing = [...missingC, ...missingRf].filter(m => {
    const key = m.toLowerCase().trim();
    if (_seen.has(key)) return false;
    _seen.add(key);
    return true;
  });

  const healthRecord = { drawDate: triageResult.drawDate };
  const reportId = `PRV-${String(patient?.id || '').slice(0, 8).toUpperCase()}-` +
    `${new Date(triageResult.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, '')}`;

  const win = window.open('', '_blank', 'width=1000,height=700');
  if (!win) {
    return { success: false, reason: 'popup_blocked' };
  }

  const html = buildPrintHtml(reportId, patient, triageResult, markers, allMissing, healthRecord, triageHistory);
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.onload = () => { setTimeout(() => { win.focus(); win.print(); }, 800); };

  return { success: true };
}
