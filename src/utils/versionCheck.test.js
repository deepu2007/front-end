import { isNewVersion } from './versionCheck';

describe('isNewVersion', () => {
  it('is true only when the deployed entry file differs from the running one', () => {
    expect(isNewVersion('index.abc.js', { entry: 'static/js/index.def.js' })).toBe(true);
    expect(isNewVersion('index.abc.js', { entry: 'static/js/index.abc.js' })).toBe(false);
  });
  it('never claims an update from unreadable input', () => {
    expect(isNewVersion(null, { entry: 'static/js/index.def.js' })).toBe(false);
    expect(isNewVersion('index.abc.js', {})).toBe(false);
    expect(isNewVersion('index.abc.js', null)).toBe(false);
    expect(isNewVersion('index.abc.js', { entry: 42 })).toBe(false);
  });
});
