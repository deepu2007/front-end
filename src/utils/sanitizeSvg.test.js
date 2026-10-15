import { buildTimelineSvg, sanitizeSvg } from './trajectoryTimeline';

const palette = { line: 'var(--a)', area: 'var(--b)', dot: 'var(--a)', ring: 'var(--c)', ink: 'var(--d)', muted: 'var(--e)', plan: 'var(--f)', planSoft: 'var(--g)', bad: 'var(--h)', good: 'var(--i)', font: 'var(--j)' };

test('the chart survives sanitizing unchanged in shape count', () => {
  const svg = buildTimelineSvg({ points: [10, 12, 9], dates: ['2026-01-01', '2026-02-01', '2026-03-01'], palette });
  const out = sanitizeSvg(svg);
  expect(out).toContain('<svg');
  expect((out.match(/<circle/g) || []).length).toBe((svg.match(/<circle/g) || []).length);
  expect((out.match(/<text/g) || []).length).toBe((svg.match(/<text/g) || []).length);
  expect(out).toContain('var(--a)');
});

test('scripts, handlers and foreign elements are removed', () => {
  const out = sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle r="1" onclick="x()"/><foreignObject/><a href="javascript:x"><text>hi</text></a></svg>');
  expect(out).not.toMatch(/script|onclick|foreignObject|javascript/i);
  expect(out).toContain('<circle');
});

test('markup that is not an svg gives nothing', () => {
  expect(sanitizeSvg('<div>x</div>')).toBe('');
});
