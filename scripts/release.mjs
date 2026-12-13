import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function installationNotes(zip) {
  return `## 安装指南（Chrome / Edge / Chromium 浏览器）

1. 下载下方 Assets 中的 **\`${zip}\`** 并解压到本地固定目录（切勿在安装后删除解压目录）。
2. 在浏览器地址栏打开 \`chrome://extensions\`（Edge 打开 \`edge://extensions\`）。
3. 开启右上角的 **开发者模式（Developer mode）**。
4. 点击左上角 **加载已解压的扩展程序（Load unpacked）**，选择解压后的文件夹即可完成安装。

SHA-256 校验值见附件 \`${zip}.sha256\`。`;
}

function remoteVersionTags(git) {
  const refs = git('ls-remote', '--tags', 'origin', 'refs/tags/v*');
  const tags = new Map();
  for (const line of refs.split('\n')) {
    if (!line) continue;
    const [sha, ref] = line.split('\t');
    tags.set(ref, sha);
  }
  return tags;
}

export function publishRelease({ tag, target, before, manual, overwrite }, { git, gh }) {
  const tags = remoteVersionTags(git);
  // Annotated tags have both a tag object and a peeled commit (^{}) on the remote.
  const ref = `refs/tags/${tag}`;
  const commit = tags.get(`${ref}^{}`) ?? tags.get(ref);
  if (commit && commit !== target) {
    if (manual) {
      throw new Error(`${tag} points to ${commit}. The build used ${target}. Run this workflow on ${tag}.`);
    }
    return `Skipped ${tag}: already tagged at ${commit}.`;
  }

  // A matching tag without a release is a retry, even for the initial version.
  if (!manual && !commit && tags.size && before && !/^0+$/.test(before)) {
    const previous = JSON.parse(git('show', `${before}:manifest.json`));
    if (`v${previous.version}` === tag) return `Skipped ${tag}: version unchanged.`;
  }

  // A failed API request must not be mistaken for a missing release.
  const releases = gh(
    'api', '--paginate', 'repos/{owner}/{repo}/releases?per_page=100', '--jq', '.[].tag_name',
  );
  const zip = `HNTranslate-${tag}.zip`;
  const assets = [`release/${zip}`, `release/${zip}.sha256`];
  if (releases.split('\n').includes(tag)) {
    if (!manual || !overwrite) return `Skipped ${tag}: release already exists.`;
    if (!commit) throw new Error(`Cannot replace assets for ${tag} without a matching tag.`);
    gh('release', 'upload', tag, ...assets, '--clobber');
    return `Updated assets for ${tag}.`;
  }

  if (!commit) {
    git(
      '-c', 'user.name=github-actions[bot]',
      '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com',
      'tag', '-a', tag, target, '-m', `Release ${tag}`,
    );
    git('push', 'origin', ref);
  }
  gh(
    'release', 'create', tag, '--verify-tag', '--title', `HNTranslate ${tag}`,
    '--generate-notes', '--notes', installationNotes(zip), ...assets,
  );
  return `Published ${tag}.`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const env = process.env;
  if (!env.TAG || !env.GITHUB_SHA || !['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME)) {
    throw new Error('Expected a tag and build commit from a push or workflow dispatch.');
  }
  const command = (name) => (...args) => execFileSync(name, args, { encoding: 'utf8' }).trim();
  const result = publishRelease({
    tag: env.TAG,
    target: env.GITHUB_SHA,
    before: env.BEFORE_SHA,
    manual: env.GITHUB_EVENT_NAME === 'workflow_dispatch',
    overwrite: env.OVERWRITE_ASSETS === 'true',
  }, { git: command('git'), gh: command('gh') });
  console.log(result);
  appendFileSync(env.GITHUB_STEP_SUMMARY, `### Release\n\n${result}\n`);
}
