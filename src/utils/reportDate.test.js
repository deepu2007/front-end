import { extractReportDate, toLocalIsoDate, formatSuggestion } from './reportDate';

// All report text below is made up.
const TODAY = new Date(2026, 9, 29, 10, 30); // 29 Oct 2026, local time
const find = (text, fileName = 'report.pdf', opts = {}) => extractReportDate(text, fileName, { today: TODAY, ...opts });
const dateOf = (text, fileName, opts) => find(text, fileName, opts)?.date ?? null;

describe('extractReportDate — labels', () => {
  test.each([
    'Collected On : 04/01/2026',
    'Collected At: 04/01/2026',
    'Collected: 04/01/2026',
    'Sample Collected : 04/01/2026',
    'Sample Collection Date: 04/01/2026',
    'Date of Collection: 04/01/2026',
    'Collection Date : 04/01/2026',
    'Sample Date: 04/01/2026',
    'Drawn On 04/01/2026',
    'Received On : 04/01/2026',
    'Sample Received: 04/01/2026',
    'Registered On: 04/01/2026',
    'Registration Date: 04/01/2026',
    'Reported On: 04/01/2026',
    'Report Date : 04/01/2026',
    'Date of Report: 04/01/2026',
    'Approved On: 04/01/2026',
    'Date: 04/01/2026',
    'Printed On: 04/01/2026',
    'Generated On: 04/01/2026',
  ])('%s', (line) => {
    expect(find(`TEST LAB\n${line}\nHaemoglobin  13.2  g/dL  12.0 - 15.0`)).toMatchObject({ date: '2026-01-04', source: 'label' });
  });

  test('the label is reported as printed', () => {
    expect(find('Sample Collected : 04 Jan 2026').label).toBe('Sample Collected');
    expect(find('Date: 04 Jan 2026').label).toBe('Date');
  });

  test('value on the line below the label (pdf.js table layout), nearest column', () => {
    const text = 'Collected On        Reported On\n04/01/2026          06/01/2026';
    expect(find(text)).toMatchObject({ date: '2026-01-04', label: 'Collected On' });
  });

  test('two labels on one line each take their own value', () => {
    expect(dateOf('Collected On: 04/01/2026   Reported On: 06/01/2026')).toBe('2026-01-04');
    expect(dateOf('Reported On: 06/01/2026   Collected On: 04/01/2026')).toBe('2026-01-04');
  });

  test('a label with an empty value does not steal the next label\'s date', () => {
    expect(find('Collected On:    Reported On: 06/01/2026')).toMatchObject({ date: '2026-01-06', label: 'Reported On' });
  });

  test('priority: collected > received > reported > Date: > printed', () => {
    const lines = [
      'Printed On: 09/01/2026',
      'Date: 08/01/2026',
      'Reported On: 07/01/2026',
      'Received On: 05/01/2026',
      'Collected On: 04/01/2026',
    ];
    for (let n = lines.length; n >= 1; n -= 1) {
      const expected = ['2026-01-09', '2026-01-08', '2026-01-07', '2026-01-05', '2026-01-04'][n - 1];
      expect(dateOf(lines.slice(0, n).join('\n'))).toBe(expected);
    }
  });

  test('Collected + Reported → Collected', () => {
    expect(dateOf('Report Date : 06 Jan 2026\nSample Collected : 04 Jan 2026')).toBe('2026-01-04');
  });

  test('the same collected date twice is fine; two different ones → null', () => {
    expect(dateOf('Collected On: 04/01/2026\nPage 2\nCollected On: 04-Jan-2026')).toBe('2026-01-04');
    expect(find('Collected On: 04/01/2026\nCollected On: 05/01/2026\nReported On: 06/01/2026')).toBeNull();
  });
});

describe('extractReportDate — formats (all 04 Jan 2026)', () => {
  test.each([
    '04/01/2026', '04-01-2026', '04.01.2026', '04/01/26', '4/1/2026',
    '04-Jan-2026', '04/Jan/2026', '4 Jan 2026', '04 January 2026', '4th Jan, 2026', '04 Jan 26',
    'Jan 4, 2026', 'January 4 2026', '2026-01-04',
    '04/01/2026 10:30 AM', '04/01/2026, 10:30', '04-Jan-2026 10:30:15', '4 Jan 2026 9:05 PM', '2026-01-04T10:30:00',
    '04/01/2026 10:30 AM', 'Jan 4, 2026 10:30 AM',
  ])('Collected On: %s', (value) => {
    expect(dateOf(`Collected On: ${value}`)).toBe('2026-01-04');
  });

  test('day first: 01/13/2026 is not 13 Jan', () => {
    expect(find('Collected On: 01/13/2026')).toBeNull();
    expect(dateOf('Collected On: 13/01/2026')).toBe('2026-01-13');
  });

  test('impossible calendar dates are rejected', () => {
    expect(find('Collected On: 31/02/2026')).toBeNull();
    expect(find('Collected On: 31-Apr-2026')).toBeNull();
    expect(find('Collected On: 00/01/2026')).toBeNull();
    expect(dateOf('Collected On: 29/02/2024')).toBe('2024-02-29');
    expect(find('Collected On: 29/02/2025')).toBeNull();
  });

  test('reference ranges and results are not dates', () => {
    const text = [
      'Haemoglobin  12.5  g/dL  12.0 - 15.0',
      'Total WBC  7.2  10^3/uL  4.5 - 11.0',
      'Platelets  250  10^3/uL  150 - 410',
      'MCV  88.1  fL  80.0-100.0',
      'HbA1c  5.6 %  4.0-5.6',
      'TSH  2.15  0.4-4.5',
    ].join('\n');
    expect(find(text)).toBeNull();
    expect(dateOf(`${text}\nCollected On: 04/01/2026`)).toBe('2026-01-04');
  });

  test('times and phone numbers are not dates', () => {
    expect(find('Time: 10:30:15\nPhone: 98-76-543210\nLab code 12-34-5678')).toBeNull();
  });
});

describe('extractReportDate — birth dates and range', () => {
  test('DOB-only → null', () => {
    expect(find('Name: Test Patient\nDOB: 12/03/1979')).toBeNull();
    expect(find('D.O.B : 12/03/2010')).toBeNull();
    expect(find('Date of Birth: 12/03/2010')).toBeNull();
    expect(find('Birth Date - 12 Mar 2010')).toBeNull();
    expect(find('Age: 15 Years (12/03/2011)')).toBeNull();
  });

  test('DOB + Collected → Collected', () => {
    expect(dateOf('DOB: 12/03/2010\nSample Collected : 04 Jan 2026')).toBe('2026-01-04');
    expect(dateOf('Date of Birth: 12/03/2010\nDate: 04/01/2026')).toBe('2026-01-04');
  });

  test('only the DOB / Age columns of a line are dropped, not the whole line', () => {
    expect(find('Age/Sex : 46 Y/M    Sample Collected : 04/01/2026')).toMatchObject({ date: '2026-01-04', label: 'Sample Collected' });
    expect(find('DOB: 12/03/1979    Collected On: 04 Jan 2026 10:23 AM')).toMatchObject({ date: '2026-01-04', label: 'Collected On' });
    expect(find('Patient: Test Patient    Age: 46 Years')).toBeNull();
    expect(find('DOB: 12/03/2010')).toBeNull();
    expect(find('Name: Test Patient    DOB: 12/03/2010    Ref: Self')).toBeNull();
  });

  test('a label-only DOB column drops its value in the next column too', () => {
    expect(find('DOB :    12/03/2010    Ref: Self')).toBeNull();
    expect(dateOf('Date of Birth    12/03/2010    Sample Collected : 04/01/2026')).toBe('2026-01-04');
  });

  test('"Age" is a whole word: Average / Package / Dosage lines are kept', () => {
    expect(dateOf('Average glucose 120 mg/dL on 04/01/2026')).toBe('2026-01-04');
    expect(dateOf('Package: Basic Health 04/01/2026')).toBe('2026-01-04');
    expect(dateOf('Dosage reviewed 04/01/2026')).toBe('2026-01-04');
  });

  test('a dob option rejects that date and anything before it', () => {
    expect(dateOf('Collected On: 12/03/2010', 'r.pdf')).toBe('2010-03-12');
    expect(find('Collected On: 12/03/2010', 'r.pdf', { dob: '2010-03-12' })).toBeNull();
    expect(find('Collected On: 12/03/2009', 'r.pdf', { dob: '2010-03-12T00:00:00' })).toBeNull();
    expect(dateOf('Collected On: 04/01/2026', 'r.pdf', { dob: '2010-03-12' })).toBe('2026-01-04');
    expect(dateOf('12/03/2010\nsome text 04/01/2026', 'r.pdf', { dob: '2010-03-12' })).toBe('2026-01-04');
  });

  test('future dates are rejected; today is fine (local)', () => {
    expect(find('Collected On: 30/10/2026')).toBeNull();
    expect(dateOf('Collected On: 29/10/2026')).toBe('2026-10-29');
  });

  test('more than 20 years old is rejected', () => {
    expect(find('Collected On: 28/10/2006')).toBeNull();
    expect(dateOf('Collected On: 29/10/2006')).toBe('2006-10-29');
  });

  test('a labelled date that is rejected does not fall back to other dates', () => {
    expect(find('Collected On: 04/01/2030\nPrinted 04/01/2026', 'x_05-Jan-2026.pdf')).toBeNull();
  });
});

describe('extractReportDate — fallbacks', () => {
  test('no label: one clear date near the top', () => {
    expect(find('TEST LAB\nTest Patient   04 Jan 2026\nHaemoglobin 12.5')).toEqual({ date: '2026-01-04', source: 'text', label: null });
    expect(dateOf('TEST LAB\n04/01/2026\n04-Jan-2026')).toBe('2026-01-04');
  });

  test('no label and several different dates → not text', () => {
    expect(find('04/01/2026\n06/01/2026')).toBeNull();
  });

  test('a date beyond the first ~40 lines is not used', () => {
    const filler = Array.from({ length: 45 }, (_, i) => `Line ${i}`).join('\n');
    expect(find(`${filler}\n04/01/2026`)).toBeNull();
  });

  test('file name, with _ as a separator', () => {
    expect(find('', 'Blood_Test_Report_Test_Patient_04-Jan-2026.pdf')).toEqual({ date: '2026-01-04', source: 'filename', label: null });
    expect(dateOf('', 'report_04.01.2026.jpg')).toBe('2026-01-04');
    expect(dateOf('', 'C:\\fakepath\\scan 2026-01-04.png')).toBe('2026-01-04');
    expect(dateOf('No dates in here', 'Test_Report_04-Jan-2026.pdf')).toBe('2026-01-04');
  });

  test('file names without a clear date → null', () => {
    expect(find('', 'IMG_20260104_103000.jpg')).toBeNull();
    expect(find('', 'report.pdf')).toBeNull();
    expect(find('', 'report_04-01-2026_06-01-2026.pdf')).toBeNull();
    expect(find('', 'report_01-13-2026.pdf')).toBeNull();
  });

  test('empty, null and garbage input → null, never throws', () => {
    expect(find('', '')).toBeNull();
    expect(extractReportDate()).toBeNull();
    expect(extractReportDate(null, null)).toBeNull();
    expect(extractReportDate(undefined, undefined, undefined)).toBeNull();
    expect(extractReportDate(42, {}, { today: 'nope', dob: 7 })).toBeNull();
    expect(find('\u0000\uFFFD%PDF-1.4 ÿØÿà ::: /// --- ... 99/99/9999 00-00-00')).toBeNull();
    expect(find('x'.repeat(200000))).toBeNull();
  });
});

describe('toLocalIsoDate / formatSuggestion', () => {
  test('local calendar date, not UTC', () => {
    expect(toLocalIsoDate(new Date(2026, 0, 4, 0, 30))).toBe('2026-01-04');
    expect(toLocalIsoDate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  test('formatSuggestion', () => {
    expect(formatSuggestion('2026-01-04')).toBe('04 Jan 2026');
    expect(formatSuggestion('2026-12-31')).toBe('31 Dec 2026');
    expect(formatSuggestion('')).toBe('');
    expect(formatSuggestion(null)).toBe('');
    expect(formatSuggestion('04/01/2026')).toBe('');
  });
});
