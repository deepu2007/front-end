# Previu product walkthrough deck

> **The decks are no longer stored in this repo.** They hold QA screenshots with QA patient names and clinical values, plus a list of product gaps, so they live in the restricted document store. This README describes how they were built; the capture suite (`e2e/walkthrough/`) is still here.

`Previu_Patient_Journey_Walkthrough.pptx` (and a PDF copy): a 51-slide walkthrough of one patient across the patient, navigator and doctor portals, from registration to a Thyrocare report arriving.

- **32 steps** follow the patient, navigator and doctor. Steps where AI adds the value carry an "AI at work" call-out, and a summary slide lists every AI touchpoint and the guardrails.
- **AI report review (steps 24 to 26):** the doctor and navigator each review the AI's findings and suggested actions independently, and the doctor's flagged markers reach the navigator with a linked retest. These screens, and the refreshed doctor dashboard, come from the real frontend against the simulated backend (the backend endpoints were not yet deployed to QA).
- **A 14-slide Smart Report section** covers every section of the Previu Smart Report (Overview, Deterministic markers, Disease risk, Trajectory, Convergence, Your checklist, Clinical detail, Lifestyle, Current markers, Confounds), what it shows, why it matters, which parts are AI and which are rules, the patient's five-section view, and the PDF export.
- It ends with the gaps found while capturing the flows and where each one stands.

## Role decks

Two shorter decks reuse the same slides for one portal each:

- `Previu_Navigator_Walkthrough.pptx` (and PDF): 11 steps from sign-in and escalations to booking, the AI report review and the doctor's picks, followed by the Smart Report sections a navigator sees.
- `Previu_Doctor_Walkthrough.pptx` (and PDF): 10 steps from the dashboard and visit briefing to picking markers, prescribing tests and the AI report review, followed by the full Smart Report.

Slides carry the same QA SCREENSHOT / SIMULATED DATA tags as the patient journey deck. QA slides show QA patient data.

## Which slides use QA screenshots
The QA slides use the latest walkthrough run (run 37291697446, 5 Oct 2026), so they show the current UI (for example the "Recommendation and Escalations" page). The two exceptions are the doctor's dashboard and the doctor's AI report review, which keep an earlier capture because the doctor's review queue is now empty (those reports have been reviewed).

Each slide carries a tag: **QA SCREENSHOT** (captured from the QA environment by the walkthrough e2e suite, `e2e/walkthrough/`, with QA patient data) or **SIMULATED DATA** (the real app on a simulated backend with fictional data).

- **QA (18 slides):** results, Today, items needing attention, navigator sign-in, navigator dashboard, open the patient, booking form, the patient's appointments, doctor dashboard, visit briefing, current markers and retests, doctor escalations, AI report review (doctor and navigator), the doctor's picks reaching the navigator's patient page, the patient alert (Today and care plan), and the auto-imported lab report in My Documents.
- **Simulated:** anything that creates data or charges (register, upload, booking confirmed, wallet payment, order and pay, WhatsApp reminders, order tracking), the Ask Previu answers, the chat with the navigator, visit and clinical notes, the doctor's test picker, and the 14-slide Smart Report section (the QA captures of the report tabs only show the top of each tab; see the e2e README).
- QA slides show QA patient names and clinical values. Check them before sharing the deck outside the company.

## How it was made
- Simulated screens come from the real frontend (dark theme, `main` at the time) running in headless Chromium against a **simulated backend** with **fictional demo data** (patient "Priya Nair"). Names, lab values, the AI answers, the Thyrocare report and the WhatsApp wording are illustrative, not real PHI.
- Red numbered call-outs are drawn into the screenshot images; slide text is editable.
- Import into Google Slides with File > Import slides.

## Keeping it current
The deck is a snapshot. Screens and the gaps slide reflect the app as of the PRs merged when it was built. Re-capture after large UI changes.
