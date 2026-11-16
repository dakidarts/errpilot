import { compareVersions, MARKETPLACE_QUERY_FLAGS } from '../modules/update-checker';

describe('update checker', () => {
  it('requests versions from the marketplace API', () => {
    expect(MARKETPLACE_QUERY_FLAGS & 0x1).toBe(0x1);
  });

  it('compares numeric versions correctly', () => {
    expect(compareVersions('1.0.1', '1.0.0')).toBe(1);
    expect(compareVersions('1.0.0', '1.0.1')).toBe(-1);
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
  });
});
