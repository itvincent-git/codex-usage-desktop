# Release notes

Release notes use `Features`, `Bug Fixes`, and `Performance` sections, in that order.
Empty sections are omitted. Each entry describes one change a user can notice:

```markdown
### Features

- **accounts** Quota reset times now show in your local time

### Bug Fixes

- **updater** Updates can be checked again after a failed request

### Performance

- **sessions** Large sessions open faster
```

`pnpm release <major|minor|patch|x.y.z>` generates the version's notes in
`changelog.json` from commits since the last published stable release. It includes
`feat`, `fix`, and `perf` commits, removes their type prefixes, bolds their optional
scopes, and removes identical entries. Other commit types are omitted by default.

The release lookup uses `GITHUB_TOKEN` or `GH_TOKEN` when set. Otherwise, it uses
your GitHub CLI login (`gh auth login --hostname github.com`). Without either,
it queries GitHub anonymously and may hit the shared API rate limit. Lookup
failures stop the command before version files are changed.

Write descriptions in plain English: say what users can do, when a problem is
fixed, or which operation becomes faster. Keep related work in one concise entry.
When a technical commit title needs a clearer description, add a Git trailer:

```text
fix(updater): reset the request state

Release-note: Updates can be checked again after a failed request
```

The trailer replaces that commit's title in the notes. It inherits the title's
type and scope. Use an explicit prefix, such as
`Release-note: perf(sessions): Large sessions open faster`, to select a different
section or to include a user-visible change from another commit type.

Review `changelog.json` before pushing the release commit and tag. Its existing
language fields remain supported; the generator initially uses English for both
`en` and `zh`, as before. GitHub Actions uses the stored English notes, then appends
a download table for the supported installers and a full changelog link. The app
renders these notes as Markdown.

Preview a release body without creating or publishing a release:

```bash
node scripts/release-notes.cjs app-v8.4.0 app-v8.3.0
```

To validate the scripts in GitHub Actions, push the code to `main`, then run:

```bash
gh workflow run release-notes-validation.yml --ref main
gh run list --workflow release-notes-validation.yml --limit 5
gh run watch <run-id> --exit-status
```

The manual **Release Notes Validation** workflow tests release scripts in isolated
temporary repositories, runs the full TypeScript check, and generates a preview
with the same scripts used by the release workflow. Read the preview in the run
summary or download the `release-notes-preview` artifact. The workflow has
read-only repository permissions and does not publish releases, upload installers,
or push commits or tags to the repository.
