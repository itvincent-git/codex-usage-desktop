const { spawnSync } = require('child_process');
const { git } = require('./git-utils.cjs');

async function previousRelease(cwd, ref = 'HEAD') {
  const repo = process.env.GITHUB_REPOSITORY || 'itvincent-git/codex-usage-desktop';
  let token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) {
    const auth = spawnSync('gh', ['auth', 'token', '--hostname', 'github.com'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15000
    });
    if (auth.status === 0) token = auth.stdout.trim();
  }
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'codex-usage-desktop-release' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const tags = new Set();
  for (let page = 1; ; page += 1) {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, {
      headers,
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const message = data.message ? ` ${data.message}` : '';
      const hint = [401, 403, 429].includes(response.status)
        ? ' Run gh auth login --hostname github.com or set a valid GITHUB_TOKEN/GH_TOKEN with repository access.'
        : '';
      throw new Error(`GitHub releases query failed (HTTP ${response.status}).${message}${hint}`);
    }
    const releases = await response.json();
    if (!Array.isArray(releases)) throw new Error('GitHub API returned an unexpected response.');
    for (const release of releases) {
      if (!release.draft && !release.prerelease && /^app-v\d+\.\d+\.\d+$/.test(release.tag_name)) {
        tags.add(release.tag_name);
      }
    }
    if (releases.length < 100) break;
  }

  const ancestors = git(['tag', '--merged', ref], { cwd }).trim().split('\n');
  const publishedTags = ancestors.filter(tag => tags.has(tag));
  if (publishedTags.length === 0) return '';
  return git(['describe', '--tags', '--abbrev=0', ...publishedTags.flatMap(tag => ['--match', tag]), ref], { cwd }).trim();
}

if (require.main === module) {
  previousRelease(process.cwd(), process.argv[2]).then(tag => console.log(tag)).catch(error => {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { previousRelease };
