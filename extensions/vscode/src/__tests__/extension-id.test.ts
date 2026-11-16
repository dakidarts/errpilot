import * as fs from 'fs';
import * as path from 'path';
import { EXTENSION_ID, EXTENSION_NAME, EXTENSION_PUBLISHER } from '../modules/extension-id';

describe('extension manifest identity', () => {
  it('matches publisher and name in package.json', () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8')
    );
    expect(EXTENSION_PUBLISHER).toBe(manifest.publisher);
    expect(EXTENSION_NAME).toBe(manifest.name);
    expect(EXTENSION_ID).toBe(`${manifest.publisher}.${manifest.name}`);
  });
});
