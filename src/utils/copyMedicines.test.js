import { mergeCopiedMedicines, copyMedicinesMessage } from './copyMedicines';
import { emptyItem, MAX_ITEMS } from './prescription';

const row = (drugName, o = {}) => emptyItem({ drugName, dose: '1 tablet', frequency: '1-0-1', durationDays: 5, ...o });
const srv = (drugName, o = {}) => ({ drugName, dose: '1 tablet', frequency: '0-0-1', durationDays: 30, strength: '500 mg', position: 0, ...o });

describe('mergeCopiedMedicines', () => {
  test('appends new drugs with fresh keys and never touches existing rows', () => {
    const existing = [row('Paracetamol', { dose: '2 tablets' })];
    const r = mergeCopiedMedicines(existing, { items: [srv('Metformin', { position: 1 }), srv('Atorvastatin', { position: 0 })] });
    expect(r.added).toBe(2);
    expect(r.items.map(i => i.drugName)).toEqual(['Paracetamol', 'Atorvastatin', 'Metformin']);
    expect(r.items[0]).toBe(existing[0]);
    expect(r.items[0].dose).toBe('2 tablets');
    const keys = r.items.map(i => i.key);
    expect(new Set(keys).size).toBe(3);
    expect(r.items[1]).toMatchObject({ frequency: '0-0-1', durationDays: 30, strength: '500 mg' });
    expect(existing).toHaveLength(1);
  });
  test('dedupes by drug name, ignoring case/space, and within the source itself', () => {
    const r = mergeCopiedMedicines([row('Paracetamol')], [srv(' paracetamol '), srv('Metformin'), srv('METFORMIN')]);
    expect(r).toMatchObject({ added: 1, duplicates: 2, overLimit: 0 });
    expect(r.items.map(i => i.drugName)).toEqual(['Paracetamol', 'Metformin']);
  });
  test('respects the 20-medicine limit', () => {
    const existing = Array.from({ length: MAX_ITEMS - 1 }, (_, i) => row(`D${i}`));
    const r = mergeCopiedMedicines(existing, [srv('X1'), srv('X2')]);
    expect(r).toMatchObject({ added: 1, overLimit: 1 });
    expect(r.items).toHaveLength(MAX_ITEMS);
  });
  test('blank names and empty sources add nothing', () => {
    expect(mergeCopiedMedicines([], [srv('  ')]).added).toBe(0);
    expect(mergeCopiedMedicines(undefined, { items: [] })).toMatchObject({ items: [], added: 0 });
    expect(mergeCopiedMedicines([], null).added).toBe(0);
  });
});

describe('copyMedicinesMessage', () => {
  test('wording', () => {
    expect(copyMedicinesMessage({ added: 1, duplicates: 0, overLimit: 0 })).toBe('Added 1 medicine to this prescription');
    expect(copyMedicinesMessage({ added: 3, duplicates: 1, overLimit: 0 })).toBe('Added 3 medicines to this prescription (1 already there)');
    expect(copyMedicinesMessage({ added: 0, duplicates: 2, overLimit: 0 })).toMatch(/already in this prescription/);
    expect(copyMedicinesMessage({ added: 0, duplicates: 0, overLimit: 1 })).toMatch(/maximum of 20/);
    expect(copyMedicinesMessage({ added: 0, duplicates: 0, overLimit: 0 })).toMatch(/no medicines/);
  });
});
