// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishRelease } from '../scripts/release.mjs';

const tag = 'v1.0.0';
const zip = 'HNTranslate-v1.0.0.zip';
let cwd, git, gh, before, target;

function publish(options = {}) {
  return publishRelease({ tag, target, before, ...options }, { git, gh });
}

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'hn-release-'));
  git = (...args) => execFileSync('git', args, {
    cwd, encoding: 'utf8', stdio: 'pipe',
  }).trim();
  git('init', '-q');
  git('init', '--bare', '-q', 'origin.git');
  git('remote', 'add', 'origin', './origin.git');
  git('config', 'user.name', 'Release Test');
  git('config', 'user.email', 'test@example.com');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'tag.gpgsign', 'false');
  writeFileSync(join(cwd, 'manifest.json'), JSON.stringify({ version: '1.0.0' }));
  git('add', 'manifest.json');
  git('commit', '-qm', 'Initial version');
  before = git('rev-parse', 'HEAD');
  git('commit', '--allow-empty', '-qm', 'Build extension');
  target = git('rev-parse', 'HEAD');
  gh = vi.fn(() => '');
});

afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
});

describe('release workflow', () => {
  it('uses only the generated changelog and attaches the ZIP and checksum', () => {
    publish();
    expect(gh).toHaveBeenLastCalledWith(
      'release', 'create', tag, '--verify-tag',
      '--title', 'HNTranslate v1.0.0', '--generate-notes',
      `release/${zip}`, `release/${zip}.sha256`,
    );
  });

  it('retries a failed release without recreating the annotated tag', () => {
    gh.mockImplementationOnce(() => '').mockImplementationOnce(() => {
      throw new Error('Release creation failed');
    });
    expect(() => publish()).toThrow('Release creation failed');
    expect(git('cat-file', '-t', tag)).toBe('tag');
    expect(git('rev-parse', `${tag}^{commit}`)).toBe(target);

    const createArgs = gh.mock.calls.at(-1);
    gh.mockClear();
    expect(publish()).toContain('Published');
    expect(gh).toHaveBeenLastCalledWith(...createArgs);
  });

  it('never fills a missing release from a later push with the same version', () => {
    git('tag', tag, before);
    git('push', 'origin', tag);
    expect(publish()).toContain('Skipped');
    expect(gh).not.toHaveBeenCalled();
  });

  it.each([false, true])('refuses a different commit on manual dispatch (overwrite=%s)', (overwrite) => {
    git('tag', '-a', tag, before, '-m', 'Different commit');
    git('push', 'origin', tag);
    gh.mockReturnValue(overwrite ? tag : '');
    expect(() => publish({ manual: true, overwrite })).toThrow(/points to/);
    expect(gh).not.toHaveBeenCalled();
  });

  it('replaces both assets only on an explicit overwrite at the matching lightweight tag', () => {
    git('tag', tag, target);
    git('push', 'origin', tag);
    gh.mockReturnValue(`v2.0.0\n${tag}`);
    expect(publish()).toContain('Skipped');
    expect(publish({ manual: true })).toContain('Skipped');
    expect(gh.mock.calls.every(([command]) => command === 'api')).toBe(true);
    publish({ manual: true, overwrite: true });
    expect(gh).toHaveBeenLastCalledWith(
      'release', 'upload', tag, `release/${zip}`, `release/${zip}.sha256`, '--clobber',
    );
  });

  it('refuses to overwrite a release with no corresponding tag', () => {
    gh.mockReturnValue(tag);
    expect(() => publish({ manual: true, overwrite: true })).toThrow(/without a matching tag/);
    expect(gh).toHaveBeenCalledTimes(1);
  });

  it('skips unchanged versions and publishes a new version on push', () => {
    git('tag', 'v0.9.0', before);
    git('push', 'origin', 'v0.9.0');
    expect(publish()).toContain('version unchanged');
    expect(gh).not.toHaveBeenCalled();
    expect(publish({ tag: 'v1.0.1' })).toContain('Published v1.0.1');
  });

  it('does not create a tag when the release lookup fails', () => {
    gh.mockImplementation(() => { throw new Error('API unavailable'); });
    expect(() => publish()).toThrow('API unavailable');
    expect(git('ls-remote', '--tags', 'origin')).toBe('');
  });
});
