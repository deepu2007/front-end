import {
  parseLabDescription, labOrderFromSteps, applyLabOrder, addLabTest, removeLabTest, setLabWeeks,
  instructionSteps, filterTestOptions, topRecommended,
} from './labOrders';
import { buildLabTestSuggestion, isLabTestSuggestion } from './labTestSuggestion';

const lab = (markers, extra = {}) => ({
  description: buildLabTestSuggestion({ markers, weeks: 4, ...extra }), priority: 'MEDIUM', dueDate: '2026-11-27',
});
const inst = (d, p = 'LOW') => ({ description: d, priority: p, dueDate: '' });

describe('parseLabDescription', () => {
  test('round-trips what buildLabTestSuggestion writes', () => {
    expect(parseLabDescription(buildLabTestSuggestion({ markers: ['HbA1c', 'UACR'], weeks: 4 })))
      .toEqual({ markers: ['HbA1c', 'UACR'], panelName: '', weeks: 4, note: '' });
    expect(parseLabDescription(buildLabTestSuggestion({ markers: ['HbA1c'], panelName: 'Previu Core', weeks: 8, note: 'Fasting please' })))
      .toEqual({ markers: ['HbA1c'], panelName: 'Previu Core', weeks: 8, note: 'Fasting please' });
    expect(parseLabDescription(buildLabTestSuggestion({ markers: [], panelName: 'Previu Core', weeks: 1 })))
      .toMatchObject({ markers: ['Previu Core'], weeks: 1 });
  });
  test('garbage after the prefix does not throw', () => {
    expect(parseLabDescription('Lab tests suggested:')).toEqual({ markers: [], panelName: '', weeks: null, note: '' });
  });
});

describe('labOrderFromSteps', () => {
  test('merges several lab steps, de-duplicating case-insensitively; defaults to 4 weeks', () => {
    const o = labOrderFromSteps([lab(['HbA1c', 'LDL']), inst('Rest'), lab(['hba1c', 'UACR'])]);
    expect(o.markers).toEqual(['HbA1c', 'LDL', 'UACR']);
    expect(o).toMatchObject({ present: true, weeks: 4, priority: 'MEDIUM', dueDate: '2026-11-27' });
    expect(labOrderFromSteps([inst('x')])).toMatchObject({ present: false, markers: [], weeks: 4 });
    expect(labOrderFromSteps(undefined).present).toBe(false);
  });
  test('instructionSteps are the non-lab ones with their indexes', () => {
    expect(instructionSteps([lab(['A']), inst('b'), inst('c')]).map(x => x.index)).toEqual([1, 2]);
  });
});

describe('add / remove / weeks', () => {
  test('adding a test creates ONE lab step (MEDIUM, due in 4 weeks) after other steps', () => {
    const out = addLabTest([inst('Rest')], 'HbA1c');
    expect(out).toHaveLength(2);
    expect(isLabTestSuggestion(out[1].description)).toBe(true);
    expect(out[1].priority).toBe('MEDIUM');
    expect(out[1].dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  test('adding more tests edits the same step, keeps its position, priority and due date', () => {
    const start = [lab(['HbA1c']), inst('Rest')];
    const out = addLabTest(start, 'UACR');
    expect(out).toHaveLength(2);
    expect(out[0].description).toContain('HbA1c, UACR');
    expect(out[0].dueDate).toBe('2026-11-27');
    expect(out[1].description).toBe('Rest');
  });
  test('duplicates and blanks are ignored', () => {
    const start = [lab(['HbA1c'])];
    expect(addLabTest(start, ' hba1c ')).toBe(start);
    expect(addLabTest(start, '   ')).toBe(start);
  });
  test('removing the last test removes the step; other steps untouched', () => {
    const out = removeLabTest([lab(['HbA1c']), inst('Rest')], 'HbA1c');
    expect(out).toEqual([inst('Rest')]);
    expect(removeLabTest([lab(['A', 'B'])], 'a')[0].description).toContain('B.');
  });
  test('changing weeks re-dates the step; no lab step → unchanged', () => {
    const out = setLabWeeks([lab(['A'])], 8);
    expect(out[0].description).toContain('Repeat in 8 weeks');
    expect(out[0].dueDate).not.toBe('2026-11-27');
    const none = [inst('x')];
    expect(setLabWeeks(none, 8)).toBe(none);
  });
  test('applyLabOrder with nothing selected strips every lab step', () => {
    expect(applyLabOrder([lab(['A']), lab(['B']), inst('x')], { markers: [], panelName: '' })).toEqual([inst('x')]);
  });
  test('visit priorities stay within MEDIUM/LOW/ROUTINE', () => {
    const out = addLabTest([{ description: 'Lab tests suggested: A. Repeat in 4 weeks.', priority: 'HIGH', dueDate: '' }], 'B');
    expect(['MEDIUM', 'LOW', 'ROUTINE']).toContain(out[0].priority);
  });
});

describe('search + recommended chips', () => {
  const opts = Array.from({ length: 12 }, (_, i) => ({ name: `Test ${i}`, reason: i % 2 ? 'STALE' : 'NEVER_TESTED' }));
  test('at most 5 recommended chips, skipping added tests', () => {
    expect(topRecommended(opts)).toHaveLength(5);
    expect(topRecommended(opts, ['test 0']).map(o => o.name)).toEqual(['Test 1', 'Test 2', 'Test 3', 'Test 4', 'Test 5']);
    expect(topRecommended(undefined)).toEqual([]);
  });
  test('search is case-insensitive substring, hides added tests, caps results', () => {
    expect(filterTestOptions(opts, 'TEST 1').map(o => o.name)).toEqual(['Test 1', 'Test 10', 'Test 11']);
    expect(filterTestOptions(opts, '', ['Test 0'], 3).map(o => o.name)).toEqual(['Test 1', 'Test 2', 'Test 3']);
    expect(filterTestOptions(opts, 'zzz')).toEqual([]);
  });
});
