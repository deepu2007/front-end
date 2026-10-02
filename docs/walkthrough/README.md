# Previu product walkthrough deck

`Previu_Patient_Journey_Walkthrough.pptx` (and a PDF copy): a 51-slide walkthrough of one patient across the patient, navigator and doctor portals, from registration to a Thyrocare report arriving.

- **32 steps** follow the patient, navigator and doctor. Steps where AI adds the value carry an "AI at work" call-out, and a summary slide lists every AI touchpoint and the guardrails.
- **AI report review (steps 24 to 26):** the doctor and navigator each review the AI's findings and suggested actions independently, and the doctor's flagged markers reach the navigator with a linked retest. These screens, and the refreshed doctor dashboard, come from the real frontend against the simulated backend (the backend endpoints were not yet deployed to QA).
- **A 14-slide Smart Report section** covers every section of the Previu Smart Report (Overview, Deterministic markers, Disease risk, Trajectory, Convergence, Your checklist, Clinical detail, Lifestyle, Current markers, Confounds), what it shows, why it matters, which parts are AI and which are rules, the patient's five-section view, and the PDF export.
- It ends with the gaps found while capturing the flows and where each one stands.

## How it was made
- Screens come from the real frontend (dark theme, `main` at the time) running in headless Chromium against a **simulated backend** with **fictional demo data** (patient "Priya Nair"). Names, lab values, the AI answers, the Thyrocare report and the WhatsApp wording are illustrative, not real PHI.
- Red numbered call-outs are drawn into the screenshot images; slide text is editable.
- Import into Google Slides with File > Import slides.

## Keeping it current
The deck is a snapshot. Screens and the gaps slide reflect the app as of the PRs merged when it was built. Re-capture after large UI changes.
