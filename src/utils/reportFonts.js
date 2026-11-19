// Switches the report-fonts <link> (public/index.html) from media="print" to "all" once it has downloaded.
// The link is fetched without blocking first paint; the switch used to be an inline onload attribute, which the
// production CSP (no script-src-attr / unsafe-inline) blocks, so the fonts never applied.
export function activateReportFonts() {
  const link = document.getElementById('report-fonts');
  if (!link) return;
  const apply = () => { link.media = 'all'; };
  if (link.sheet) apply(); // already downloaded before the bundle ran
  else link.addEventListener('load', apply, { once: true });
}
