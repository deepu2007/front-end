import { cleanActionItemText, classifyOpenItem, groupOpenItems, attentionSummary } from './actionItems';

describe('cleanActionItemText', () => {
  test('Format A acute: strips triage id, tag and level', () => {
    expect(cleanActionItemText('[AUTO] triage:2a4c01ca | ACUTE ALERT | HIGH | eGFR critically low — urgent renal review.'))
      .toBe('eGFR critically low — urgent renal review.');
  });
  test('Format A checklist (three segments)', () => {
    expect(cleanActionItemText('[AUTO] triage:2a4c01ca | RE-PANEL | Schedule a 90-day re-panel'))
      .toBe('Schedule a 90-day re-panel');
  });
  test('Format B per-marker', () => {
    expect(cleanActionItemText('[AUTO] ORG.EGFR | IMMEDIATE | Triage:2a4c01ca | Urgent renal review'))
      .toBe('Urgent renal review');
  });
  test('Format C legacy: leading code and trailing triage reference', () => {
    expect(cleanActionItemText('ORG.EGFR — Urgent renal review (triage 2a4c01ca)')).toBe('Urgent renal review');
    expect(cleanActionItemText('LAB.HBA1C - Repeat HbA1c (Triage:2a4c01ca)')).toBe('Repeat HbA1c');
  });
  test('plain navigator text is left alone (hyphenated names are not codes)', () => {
    expect(cleanActionItemText('LDL-C — Review statin therapy')).toBe('LDL-C — Review statin therapy');
    expect(cleanActionItemText('Book a follow-up')).toBe('Book a follow-up');
  });
  test('marker without pipes, odd casing and whitespace', () => {
    expect(cleanActionItemText('[AUTO] something happened')).toBe('something happened');
    expect(cleanActionItemText('  [auto] triage:abcd1234 | HIGH RISK | HIGH |   Physician   review  ')).toBe('Physician review');
  });
  test('the text itself may contain a pipe-less colon and dashes', () => {
    expect(cleanActionItemText('[AUTO] triage:2a4c01ca | ACUTE ALERT | HIGH | K+ 6.8: repeat now - urgent')).toBe('K+ 6.8: repeat now - urgent');
  });
  test('empty / null / non-strings', () => {
    expect(cleanActionItemText(null)).toBe('');
    expect(cleanActionItemText(undefined)).toBe('');
    expect(cleanActionItemText('   ')).toBe('');
    expect(cleanActionItemText(42)).toBe('42');
  });
  test('never leaks the marker', () => {
    ['[AUTO]', '[AUTO] ', '[AUTO] triage:1 | X', '[auto] [AUTO] x'].forEach(s =>
      expect(cleanActionItemText(s).toLowerCase()).not.toContain('[auto]'));
  });
});

describe('classifyOpenItem', () => {
  test('acute alert is "now" whatever the stored priority', () => {
    const c = classifyOpenItem({ priority: 'MEDIUM', description: '[AUTO] triage:2a4c01ca | ACUTE ALERT | HIGH | Potassium critical' });
    expect(c).toMatchObject({ tier: 'now', acute: true, auto: true, label: 'Acute alert', triageId: '2a4c01ca', text: 'Potassium critical' });
  });
  test('URGENT and HIGH priorities are "now", MEDIUM/LOW/ROUTINE are routine', () => {
    expect(classifyOpenItem({ priority: 'URGENT', description: 'x' }).tier).toBe('now');
    expect(classifyOpenItem({ priority: 'high', description: 'x' }).tier).toBe('now');
    ['MEDIUM', 'LOW', 'ROUTINE', undefined, ''].forEach(p => expect(classifyOpenItem({ priority: p, description: 'x' }).tier).toBe('routine'));
  });
  test('Format B IMMEDIATE severity counts as acute', () => {
    const c = classifyOpenItem({ priority: 'URGENT', description: '[AUTO] ORG.EGFR | IMMEDIATE | Triage:2a4c01ca | Urgent renal review' });
    expect(c).toMatchObject({ acute: true, triageId: '2a4c01ca', text: 'Urgent renal review' });
  });
  test('HIGH RISK checklist label and plain items', () => {
    expect(classifyOpenItem({ priority: 'HIGH', description: '[AUTO] triage:1a2b3c4d | HIGH RISK | HIGH | Physician review' }).label).toBe('High risk');
    const plain = classifyOpenItem({ priority: 'MEDIUM', description: 'Repeat BP' });
    expect(plain).toMatchObject({ auto: false, acute: false, label: 'Medium', triageId: null });
  });
  test('tolerates missing item', () => {
    expect(classifyOpenItem(undefined)).toMatchObject({ text: '', tier: 'routine', priority: 'ROUTINE' });
  });
});

describe('groupOpenItems / attentionSummary', () => {
  const items = [
    { id: 1, priority: 'ROUTINE', description: 'c', dueDate: '2026-12-01' },
    { id: 2, priority: 'HIGH', description: 'b', dueDate: '2026-11-10' },
    { id: 3, priority: 'URGENT', description: 'a', dueDate: '2026-11-20' },
    { id: 4, priority: 'URGENT', description: 'done', completed: true },
    { id: 5, priority: 'MEDIUM', description: '[AUTO] triage:1 | ACUTE ALERT | HIGH | acute one' },
  ];
  test('completed items are dropped; acute first, then severity, then due date', () => {
    const g = groupOpenItems(items);
    expect(g.now.map(r => r.item.id)).toEqual([5, 3, 2]);
    expect(g.routine.map(r => r.item.id)).toEqual([1]);
  });
  test('summary counts "now" items and carries the latest report risk', () => {
    expect(attentionSummary(items, { consensusRiskScore: 65, consensusRiskLevel: 'high' }))
      .toEqual({ urgentCount: 3, routineCount: 1, riskScore: 65, riskLevel: 'HIGH', any: true });
    expect(attentionSummary([], null)).toEqual({ urgentCount: 0, routineCount: 0, riskScore: null, riskLevel: null, any: false });
    expect(attentionSummary(null, undefined).urgentCount).toBe(0);
  });
});
