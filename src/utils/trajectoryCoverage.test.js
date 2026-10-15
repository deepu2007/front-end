import { trajectoryCoverage, trajectoryGapNote, buildMarkerChartData } from './triageUtils';

const m = (name, value) => ({ name, value, unit: 'U/L', status: 'bad' });
const parse = (h) => h.markers;
const drawDate = new Date('2026-10-13');

describe('trajectory needs at least two draws', () => {
  const markers = [m('Haemoglobin', '9.1'), m('GGT', '110')];
  const history = [{ id: 'a', drawDate: '2026-08-01', markers: [m('Haemoglobin', '8.9'), m('Ferritin', '40')] }];

  it('splits markers by how many draws they have', () => {
    const c = trajectoryCoverage(markers, history, parse);
    expect(c.multi.map(x => x.name)).toEqual(['Haemoglobin']);
    expect(c.single.map(x => x.name)).toEqual(['GGT']);
    expect(c.earlierOnly).toEqual(['Ferritin']);
  });

  it('reports the gaps and is silent when there are none', () => {
    const note = trajectoryGapNote(trajectoryCoverage(markers, history, parse));
    expect(note).toContain('GGT');
    expect(note).toContain('Ferritin');
    expect(trajectoryGapNote({ single: [], earlierOnly: [] })).toBe('');
  });

  it('builds no chart for a single reading', () => {
    expect(buildMarkerChartData('GGT', markers, history, drawDate, parse)).toBeNull();
    expect(buildMarkerChartData('Haemoglobin', markers, history, drawDate, parse)).not.toBeNull();
  });
});
