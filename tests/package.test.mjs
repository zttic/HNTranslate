// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { validateDistManifest } from '../scripts/package.mjs';

describe('Chromium extension version', () => {
  it.each(['1', '0.1', '1.0.0', '0.0.0.1', '65535.65535.65535.65535'])(
    'accepts %s',
    (version) => expect(() => validateDistManifest({ version })).not.toThrow(),
  );

  it.each([
    undefined, null, 1, '', '0', '0.0.0.0', '00.1', '1.02.0', '1.65536',
    '1.2.3.4.5', '1..2', '1.', '-1', '1.0.0-rc1', ' 1.0',
  ])('rejects %j', (version) => {
    expect(() => validateDistManifest({ version })).toThrow('Invalid manifest.json version');
  });
});
