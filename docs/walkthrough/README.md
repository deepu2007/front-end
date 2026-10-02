# Previu product walkthrough deck

`Previu_Patient_Journey_Walkthrough.pptx` (and a PDF copy): a 34-slide walkthrough of one patient across the patient, navigator and doctor portals, from registration to a Thyrocare report arriving. It marks the steps where AI adds the value and ends with the gaps found while capturing it.

## How it was made
- Screens come from the real frontend (dark theme, `main` at the time) running in headless Chromium against a **simulated backend** with **fictional demo data** (patient "Priya Nair"). Names, lab values, the AI answers, the Thyrocare report and the WhatsApp wording are illustrative, not real PHI.
- Red numbered call-outs are drawn into the screenshot images; slide text is editable.
- Import into Google Slides with File > Import slides.

## Keeping it current
The deck is a snapshot. Screens and the "gaps" slide reflect the app as of the PRs merged when it was built (dark-theme button fixes, lab-order live status, lab-day reminders). Re-capture after large UI changes.
