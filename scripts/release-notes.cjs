const fs = require('node:fs');
const path = require('node:path');
const { git } = require('./git-utils.cjs');

const groups = [
  ['feat', 'Features'],
  ['fix', 'Bug Fixes'],
  ['perf', 'Performance']
];
const commitPattern = /^(\w+)(?:\(([^)]+)\))?!?:\s*(.+)$/;

function collectReleaseNotes(cwd, range) {
  const log = git([
    'log', '--format=%s%x1f%(trailers:key=Release-note,valueonly,unfold)%x1e', '--reverse',
    ...(range ? [range] : [])
  ], { cwd });
  const entries = new Map(groups.map(([type]) => [type, new Set()]));

  for (const record of log.split('\x1e')) {
    const [subject, trailers = ''] = record.trim().split('\x1f');
    const commit = commitPattern.exec(subject);
    if (!commit && !trailers.trim()) continue;
    const notes = trailers.trim() ? trailers.trim().split('\n') : [subject];
    for (const note of notes) {
      const parsed = commitPattern.exec(note);
      const override = parsed && entries.has(parsed[1]) ? parsed : null;
      const type = override?.[1] ?? commit?.[1] ?? 'feat';
      const scope = override?.[2] ?? commit?.[2];
      const text = override?.[3] ?? note.trim();
      if (!text || !entries.has(type)) continue;
      entries.get(type).add(`- ${scope ? `**${scope}** ` : ''}${text}`);
    }
  }

  return groups.filter(([type]) => entries.get(type).size)
    .map(([type, title]) => `### ${title}\n\n${[...entries.get(type)].join('\n')}`)
    .join('\n\n') || 'No notable commit changes.';
}

function renderGitHubRelease(notes, tag, previousTag, repositoryUrl) {
  const downloads = `${repositoryUrl}/releases/download/${tag}`;
  const changelog = previousTag
    ? `${repositoryUrl}/compare/${previousTag}...${tag}`
    : `${repositoryUrl}/commits/${tag}`;
  return [
    notes,
    '### Downloads',
    [
      '| OS | Architecture | Download |',
      '| --- | --- | --- |',
      `| macOS | Apple Silicon | [DMG](${downloads}/codex-usage-desktop-macos-arm64.dmg) |`,
      `| macOS | Intel | [DMG](${downloads}/codex-usage-desktop-macos-x64.dmg) |`,
      `| Windows | x64 | [Setup](${downloads}/codex-usage-desktop-windows-x64-setup.exe) |`
    ].join('\n'),
    `**Full Changelog**: [${previousTag ? `${previousTag}...${tag}` : tag}](${changelog})`
  ].join('\n\n');
}

if (require.main === module) {
  const [tag, previousTag] = process.argv.slice(2);
  if (!tag) {
    console.error('Usage: node scripts/release-notes.cjs <tag> [previous-tag]');
    process.exit(1);
  }
  const cwd = process.cwd();
  const changelog = JSON.parse(fs.readFileSync(path.join(cwd, 'changelog.json'), 'utf8'));
  const notes = changelog[tag.replace(/^app-v/, '')]?.en
    || collectReleaseNotes(cwd, previousTag ? `${previousTag}..${tag}` : tag);
  const server = process.env.GITHUB_SERVER_URL || 'https://github.com';
  const repository = process.env.GITHUB_REPOSITORY || 'itvincent-git/codex-usage-desktop';
  console.log(renderGitHubRelease(notes, tag, previousTag, `${server}/${repository}`));
}

module.exports = { collectReleaseNotes, renderGitHubRelease };
