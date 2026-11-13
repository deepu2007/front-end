# Committed extraction-accuracy baselines

Workflow artifacts expire (90 days at most), so a baseline you want to keep goes here, in git, where it is permanent
and reviewable. Each file is one run's `extraction-accuracy.json`; it records what produced it (label, backend commit,
risk model, models actually called, cost, ground-truth hash, the report ids it scored), so it stays comparable later.

Add one:
1. Run the "Extraction accuracy" workflow with a clear label (e.g. `sonnet-4-6`).
2. Download the `extraction-accuracy-<label>-<n>` artifact and copy its `extraction-accuracy.json` here as
   `<yyyy-mm-dd>-<label>.json` (e.g. `2026-11-14-sonnet-4-6.json`). Commit it in a PR.

Use one:
- Workflow: run it with **Compare with** = the file name without `.json`.
- Locally, no cost and no network: `node tests/compare-extraction.js tests/baselines/<old>.json <new>.json`.

Only compare runs scored on the same ground truth (the report shows a warning when the fixtures hash differs) and in
the same risk-model mode (DETERMINISTIC vs CLAUDE changes statuses, not extraction).
