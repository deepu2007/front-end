// Doctor appointment page v2 — accessibility: keyboard-only walkthrough, accessible names, heading order, ids, focus, target size.
const { test, expect } = require('./test');
const {
  openConsult, L, gotoStep, unnamedControls,
} = require('./consult-helpers');

test.use({ role: 'DOCTOR', viewport: { width: 1280, height: 900 } });

const label = (el) => (el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent || el.id || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 70);

/** Press Tab `max` times from the top of the document; return what had focus each time. */
async function tabOrder(page, max) {
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const seen = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate((src) => {
      // eslint-disable-next-line no-new-func
      const fn = new Function(`return (${src})`)();
      return document.activeElement ? fn(document.activeElement) : '';
    }, label.toString()));
  }
  return seen;
}
const firstIndex = (names, re) => names.findIndex((n) => re.test(n));

test.describe('keyboard', () => {
  test('keyboard-only walkthrough: Tab order is header -> glance tiles -> step bar -> the step content', async ({ page, api }) => {
    await openConsult(page, api, { context: true, visit: { diagnosisText: 'Viral fever' } });
    const names = await tabOrder(page, 70);
    const at = {
      more: firstIndex(names, /^More actions$/),
      sign: firstIndex(names, /^Sign & complete$/),
      attention: firstIndex(names, /^Needs attention:/),
      assessment: firstIndex(names, /^Assessment/),
      rx: firstIndex(names, /^Prescription/),
      orders: firstIndex(names, /^Orders & follow-up/),
      review: firstIndex(names, /^Review & sign/),
      dx: firstIndex(names, /^Diagnosis$/),
      codes: firstIndex(names, /^Diagnosis codes/),
      advice: firstIndex(names, /^Advice for the patient/),
    };
    for (const [k, v] of Object.entries(at)) expect(v, `${k} reachable by Tab:\n${names.join('\n')}`).toBeGreaterThanOrEqual(0);
    const order = ['more', 'sign', 'attention', 'assessment', 'rx', 'orders', 'review', 'dx', 'codes', 'advice'];
    for (let i = 1; i < order.length; i++) expect(at[order[i]], `${order[i - 1]} before ${order[i]}`).toBeGreaterThan(at[order[i - 1]]);
    // Hidden content is not in the Tab order (the Prescription builder is mounted but hidden on this step).
    expect(names.some((n) => /^Add a medicine/.test(n)), 'hidden builder must not be focusable').toBe(false);
    expect(names.some((n) => /^Medicine \d/.test(n))).toBe(false);
  });

  test('the step bar: Tab to a step, Enter or Space opens it, Tab moves to the next step', async ({ page, api }) => {
    await openConsult(page, api);
    await L.step(page, /^Assessment/).focus();
    await page.keyboard.press('Tab');
    await expect(L.step(page, /^Prescription/)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(L.step(page, /^Prescription/)).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('#consult-step-title')).toBeFocused(); // focus follows to the step heading
    await expect(page.locator('#consult-step-title')).toHaveText('Prescription');
    await L.step(page, /^Orders/).focus();
    await page.keyboard.press('Space');
    await expect(L.step(page, /^Orders/)).toHaveAttribute('aria-current', 'step');
  });

  test('focus is visible on the step bar, the tiles, the header buttons and the radiogroup (an outline, not colour alone)', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', visit: { diagnosisText: 'x' } });
    const outline = (l) => l.evaluate((el) => { const cs = getComputedStyle(el); return { style: cs.outlineStyle, w: parseFloat(cs.outlineWidth), shadow: cs.boxShadow }; });
    const targets = {
      step: L.step(page, /^Assessment/), tile: L.tile(page, 'attention'), sign: L.signHeader(page), menu: L.menuBtn(page),
      radio: page.getByRole('radio', { name: 'None', exact: true }), browse: page.getByRole('button', { name: /^Browse all/ }),
    };
    for (const [k, l] of Object.entries(targets)) {
      await l.focus();
      await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); // makes it :focus-visible
      const o = await outline(l);
      expect(o.style !== 'none' && o.w > 0 || o.shadow !== 'none', `${k} has a focus indicator ${JSON.stringify(o)}`).toBe(true);
    }
  });

  test('Esc/Enter/arrow behaviour of the lab combobox is exposed with ARIA (role, expanded, controls, activedescendant)', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    const box = page.getByRole('combobox', { name: 'Search lab tests' });
    await expect(box).toHaveAttribute('aria-autocomplete', 'list');
    await expect(box).toHaveAttribute('aria-controls', 'lab-test-list');
    await box.fill('h');
    await expect(page.locator('#lab-test-list')).toHaveAttribute('role', 'listbox');
    await expect(box).toHaveAttribute('aria-activedescendant', /lab-test-opt-0/);
    await expect(page.locator('#lab-test-opt-0')).toHaveAttribute('role', 'option');
  });
});

test.describe('names, headings, ids', () => {
  test('every interactive control has an accessible name — on every step, with the menu, the drawer (all tabs) and the dialogs open', async ({ page, api }) => {
    await openConsult(page, api, { context: true, visit: { diagnosisText: 'Viral fever', nextSteps: [{ description: 'Walk', priority: 'LOW' }, { description: 'Lab tests suggested: HbA1c. Repeat in 4 weeks.', priority: 'MEDIUM', dueDate: '2026-12-01' }] }, rx: [{ drugName: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 }] });
    for (const s of ['Assessment', 'Prescription', 'Orders', 'Review']) {
      await gotoStep(page, s);
      expect(await unnamedControls(page, 'body'), `step ${s}`).toEqual([]);
    }
    await L.menuBtn(page).click();
    expect(await unnamedControls(page, 'body'), 'menu').toEqual([]);
    await page.keyboard.press('Escape');
    await L.tile(page, 'attention').click();
    await expect(L.drawer(page)).toBeVisible();
    for (const t of ['Attention', 'Report', 'History', 'Documents']) {
      await L.drawer(page).getByRole('tab', { name: new RegExp(`^${t}`) }).click();
      if (t === 'Attention') await L.drawer(page).getByRole('button', { name: 'Show' }).click();
      expect(await unnamedControls(page, 'body'), `drawer ${t}`).toEqual([]);
    }
    await page.keyboard.press('Escape');
    await L.menuBtn(page).click();
    await page.getByRole('menuitem', { name: 'Appointment details' }).click();
    expect(await unnamedControls(page, '[role=dialog]'), 'details dialog').toEqual([]);
    await page.keyboard.press('Escape');
    await L.signHeader(page).click();
    expect(await unnamedControls(page, '[role=dialog]'), 'sign dialog').toEqual([]);
  });

  test('getByRole finds the key controls by name (no CSS needed)', async ({ page, api }) => {
    await openConsult(page, api, { context: true, visit: { diagnosisText: 'Viral fever' } });
    for (const [role, name] of [
      ['navigation', 'Consultation steps'], ['region', 'Patient at a glance'], ['button', 'More actions'], ['button', 'Sign & complete'],
      ['button', /^Needs attention:/], ['textbox', 'Diagnosis'], ['textbox', /^Diagnosis codes/], ['textbox', 'Advice for the patient'],
      ['textbox', 'Private note'], ['button', 'Save note'], ['button', /^Assessment/], ['button', /^Prescription/], ['button', /^Orders/], ['button', /^Review/],
    ]) {
      await expect(page.getByRole(role, { name, exact: typeof name === 'string' ? true : undefined }).first(), `${role} ${name}`).toBeVisible();
    }
    await gotoStep(page, 'Orders');
    for (const [role, name] of [['combobox', 'Search lab tests'], ['radiogroup', 'Follow-up visit'], ['radio', '4 wks'], ['button', '+ Add instruction'], ['group', 'Recommended from the latest report']]) {
      await expect(page.getByRole(role, { name, exact: role === 'radio' ? true : undefined }), `${role} ${name}`).toBeVisible();
    }
    await gotoStep(page, 'Prescription');
    await expect(page.getByRole('combobox', { name: 'Add a medicine' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'No medicines needed for this visit' })).toBeVisible();
  });

  test('headings are in order on every step (one h1 = the patient; h2 = the step; no skipped levels), also with the drawer open', async ({ page, api }) => {
    await openConsult(page, api, { context: true, visit: { diagnosisText: 'Viral fever' } });
    const levels = () => page.evaluate(() => Array.from(document.querySelectorAll('.main-content h1, .main-content h2, .main-content h3, .main-content h4')).filter((h) => h.offsetParent !== null).map((h) => [Number(h.tagName[1]), h.textContent.trim().slice(0, 30)]));
    const check = (list, ctx) => {
      expect(list.filter(([l]) => l === 1), `${ctx}: exactly one h1`).toHaveLength(1);
      expect(list[0][0], `${ctx}: starts with h1`).toBe(1);
      list.forEach(([l, t], i) => { if (i > 0) expect(l - list[i - 1][0], `${ctx}: heading jump before "${t}" in ${JSON.stringify(list)}`).toBeLessThanOrEqual(1); });
    };
    for (const s of ['Assessment', 'Prescription', 'Orders', 'Review']) { await gotoStep(page, s); check(await levels(), s); }
    await L.tile(page, 'attention').click();
    await expect(L.drawer(page)).toBeVisible();
    for (const t of ['Attention', 'Report', 'History', 'Documents']) {
      await L.drawer(page).getByRole('tab', { name: new RegExp(`^${t}`) }).click();
      check(await levels(), `drawer ${t}`);
    }
    const h1 = await page.locator('.main-content h1').allTextContents();
    expect(h1[0]).toContain('Chitra Rao');
  });

  test('ids are unique and every aria-labelledby / aria-describedby / label[for] points at something that exists — on each step', async ({ page, api }) => {
    await openConsult(page, api, { context: true, visit: { diagnosisText: 'Viral fever' } });
    const audit = () => page.evaluate(() => {
      const problems = [];
      const ids = {};
      document.querySelectorAll('[id]').forEach((e) => { ids[e.id] = (ids[e.id] || 0) + 1; });
      Object.entries(ids).forEach(([id, n]) => { if (n > 1) problems.push(`duplicate id "${id}" x${n}`); });
      document.querySelectorAll('[aria-labelledby],[aria-describedby]').forEach((e) => {
        ['aria-labelledby', 'aria-describedby'].forEach((a) => (e.getAttribute(a) || '').split(/\s+/).filter(Boolean).forEach((id) => {
          if (!document.getElementById(id)) problems.push(`${e.tagName}.${a} -> missing #${id}`);
        }));
      });
      document.querySelectorAll('label[for]').forEach((l) => { if (!document.getElementById(l.htmlFor)) problems.push(`label for missing #${l.htmlFor}`); });
      return problems;
    });
    for (const s of ['Assessment', 'Prescription', 'Orders', 'Review']) { await gotoStep(page, s); expect(await audit(), s).toEqual([]); }
    await L.tile(page, 'attention').click();
    expect(await audit(), 'with drawer').toEqual([]);
    await L.signHeader(page).click();
    expect(await audit(), 'with dialog').toEqual([]);
  });

  test('status text is announced politely: the save indicator is role=status; toasts are role=alert; dialogs are labelled and modal', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.save(page)).toHaveAttribute('role', 'status');
    await L.dx(page).fill('Viral fever');
    await L.signHeader(page).click();
    const dlg = L.signDialog(page);
    await expect(dlg).toHaveAttribute('aria-modal', 'true');
    await expect(dlg).toHaveAccessibleName('Sign & complete this visit?');
    await dlg.getByRole('button', { name: 'Keep editing' }).click();
    await L.menuBtn(page).click();
    await page.getByRole('menuitem', { name: "Patient didn't show" }).click();
    const alertDlg = page.getByRole('alertdialog', { name: 'Mark the patient as a no-show?' });
    await expect(alertDlg).toHaveAccessibleDescription(/closed as "no show"/);
  });

  test('the glance tiles are not colour-only: allergy has a ⚠ glyph and text, attention has a count in words, flagged vitals have arrows', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await expect(L.tile(page, 'allergies').locator('.consult-tile__k')).toContainText('⚠');
    await expect(L.tile(page, 'allergies')).toContainText('Allergies');
    await expect(L.tile(page, 'attention')).toContainText('urgent open items');
    await expect(L.tile(page, 'vitals').locator('.consult-chip--flag').first()).toContainText(/[↑↓]/);
    for (const c of await L.tile(page, 'vitals').locator('.consult-chip--flag').all()) await expect(c.locator('.sr-only')).not.toHaveText('');
  });
});

test.describe('target size (WCAG 2.2 SC 2.5.8: at least 24 x 24 px) on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('interactive controls on the steps, the sheet and the dialogs are at least 24px in both directions', async ({ page, api }) => {
    await openConsult(page, api, { context: true, visit: { diagnosisText: 'Viral fever', nextSteps: [{ description: 'Walk', priority: 'LOW' }] }, rx: [{ drugName: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 }] });
    const small = (root) => page.evaluate((sel) => {
      const out = [];
      document.querySelectorAll(`${sel} button, ${sel} input:not([type=hidden]), ${sel} select, ${sel} textarea, ${sel} [role=radio], ${sel} [role=tab]`).forEach((el) => {
        if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return;
        if (el.classList.contains('consult-link')) return; // inline text links are exempt
        if (el.classList.contains('back-link')) return; // the shared page-level back link, not part of the consultation
        const r = el.getBoundingClientRect();
        if (r.width < 24 || r.height < 24) out.push(`${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || el.id || '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
      });
      return out;
    }, root);
    for (const s of ['Assessment', 'Prescription', 'Orders', 'Review']) {
      await gotoStep(page, s);
      expect(await small('.main-content'), `step ${s}`).toEqual([]);
    }
    await page.locator('.consult-bottombar').getByRole('button', { name: /^Context/ }).click();
    await expect(page.getByRole('dialog', { name: 'Patient context' })).toBeVisible();
    expect(await small('[data-testid=context-drawer]'), 'drawer attention').toEqual([]);
    await page.getByRole('dialog', { name: 'Patient context' }).getByRole('tab', { name: 'History' }).click();
    expect(await small('[data-testid=context-drawer]'), 'drawer history').toEqual([]);
  });
});
