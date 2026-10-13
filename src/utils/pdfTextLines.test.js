import { itemsToText } from './pdfTextLines';

// pdf.js text item: transform = [scaleX, skewY, skewX, scaleY, x, y]; height = font size; width = advance.
const item = (str, x, y, width = str.length * 5, height = 10) => ({ str, transform: [height, 0, 0, height, x, y], width, height });

describe('itemsToText', () => {
  test('one line per baseline, top to bottom', () => {
    const text = itemsToText([
      item('RESULT', 0, 700), item('Glucose', 0, 680), item('99', 100, 680), item('HEADER', 0, 720),
    ]);
    expect(text.split('\n').slice(0, 2)).toEqual(['HEADER', 'RESULT']);
    expect(text.split('\n')[2]).toMatch(/^Glucose\s+99$/);
  });

  test('items given out of reading order are ordered left to right', () => {
    expect(itemsToText([item('99', 100, 680), item('Glucose', 0, 680)])).toMatch(/^Glucose\s+99$/);
  });

  test('a baseline that wobbles by a fraction of a point stays one line, in x order', () => {
    const text = itemsToText([item('Value', 60, 680.4), item('Name', 0, 680.0), item('Unit', 120, 679.8)]);
    expect(text.split('\n')).toHaveLength(1);
    expect(text.indexOf('Name')).toBeLessThan(text.indexOf('Value'));
    expect(text.indexOf('Value')).toBeLessThan(text.indexOf('Unit'));
  });

  test('a word space becomes one space and a table-column gap becomes two', () => {
    // "Patient" + "Name" are 1 char apart; "Sana Patel" is then 30 chars away.
    const text = itemsToText([item('Patient', 0, 700), item('Name', 40, 700), item('Sana Patel', 120, 700)]);
    expect(text).toBe('Patient Name  Sana Patel');
  });

  test('adjacent fragments of one word are not split', () => {
    expect(itemsToText([item('Hae', 0, 700), item('moglobin', 15, 700)])).toBe('Haemoglobin');
  });

  test('works for a monospace-width layout (a word gap is a full character)', () => {
    // 9 units per char; "Total" ends at 45, "WBC" starts at 54 (one char gap) -> one space
    expect(itemsToText([item('Total', 0, 700, 45, 9), item('WBC', 54, 700, 27, 9)])).toBe('Total WBC');
  });

  test('ignores blank items and tolerates missing input', () => {
    expect(itemsToText([item('  ', 0, 700), item('', 10, 700)])).toBe('');
    expect(itemsToText(null)).toBe('');
    expect(itemsToText(undefined)).toBe('');
    expect(itemsToText([{ str: 'x' }])).toBe('');
  });
});
