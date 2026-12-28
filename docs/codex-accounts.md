# Codex accounts

The Accounts page keeps a separate local library of complete ChatGPT credentials and API Key profiles. Viewing or refreshing a card does not select that account in Codex. Adding a ChatGPT account runs the official CLI in an empty temporary `CODEX_HOME` and saves the result without switching. Browser and device-code login can be cancelled and time out after ten minutes.

On first use, an existing local Codex sign-in is offered as **Add current Codex account**. Without a local sign-in, **Sign in with browser** starts authorization directly; **Use device code** is a secondary option. **Add another account** opens a login dialog without import options. Closing a running login leaves it active and focuses **Continue sign-in** on the Accounts page; **Cancel login** stops it. Account badges describe the saved Codex sign-in configuration, rather than asserting that running clients have loaded it.

**Add API Key** is available in the add-account dialog and on the empty Accounts page. Enter a display name, API Key, and optional Base URL. A blank URL uses `https://api.openai.com/v1`; compatible endpoints must support the Responses API. Saving does not contact the provider or switch Codex. Keys are masked during entry, held only in the form while editing, and stored locally with the same private file permissions as ChatGPT credentials. They are never included in account-list responses or localStorage. API Key cards do not query ChatGPT quotas, subscription details, or billing balances; local session statistics remain available. Removing a key profile leaves the current Codex sign-in intact.

## Run an API profile alongside ChatGPT

Enter an optional **Profile name** such as `work` when adding a key, or choose **More → Edit profile name** on its card. Use ASCII letters, digits, underscores and hyphens (up to 243 characters, no leading hyphen). Leave it blank for an automatic name. Names must be unique across API accounts, ignoring case. Renaming keeps existing profile files usable for open terminals. Copy the command again to create the new file.

Choose **Copy CLI command** on the API Key card. Run the copied command (for example, `codex -p work`) in a new terminal using the same Codex directory as the app. The card shows the command for manual copying if clipboard access fails. Plain `codex` keeps using the default sign-in. Existing ChatGPT terminals can use `/new` without picking up the API endpoint. You can append your usual CLI flags.

This requires a Codex CLI with named `<name>.config.toml` profiles and provider `auth.command` support (tested with 0.180.0). The first copy creates a dedicated provider in `$CODEX_HOME/<name>.config.toml`. It leaves `auth.json` and `config.toml` untouched. Profiles share the base configuration and session directory. Use a model supported by the endpoint. Check any project or command-line overrides before sending requests.

The profile contains the endpoint, app path, local account directory and account ID. Codex calls the installed executable to read the key via a pipe. The app can be closed. WSL requires Windows executable interop. Removing an account stops future key lookups. Running clients may retain cached keys.

Removing an account leaves its profile file in place. When you reuse the name, saving the new account updates the generated file with the new account ID and endpoint. Start a fresh CLI session with the same command. If you reused the name in an older version and the command fails, choose **Copy CLI command** once to repair the file. Renaming an account keeps its old files reserved while that account exists. If the app moves, copy the command again to update its path. For files outside the app’s generated format, choose a new name or move the existing file aside before copying again.

## Use an API Key as the default sign-in

On the same card, choose **Set as default** and check the account name and endpoint before confirming. This writes the key to `auth.json` and sets `model_provider = "openai"` and `openai_base_url` in `config.toml`. It affects other terminals and clients using this Codex directory. Restart them after switching. Named profile files stay intact.

Use this option to continue sessions originally created with the built-in `openai` provider, including ChatGPT sessions. When you continue a conversation with `/resume`, Codex may send its history to the selected endpoint. Choose an endpoint you trust that supports the session's model. Sessions created with a different provider keep that provider.

To return to ChatGPT, choose **Switch Codex sign-in** on a ChatGPT card and restart affected clients. This removes `model_provider` and `openai_base_url` from the user config, preserving unrelated settings and checking for conflicting edits against the saved configuration. The pending journal checks authentication and configuration after an interrupted switch. It never replays writes. The files are replaced separately, so an interruption may require manual reconciliation.

Import saves the current file-based ChatGPT or API Key login. API Key imports use the built-in `openai` provider and its configured `openai_base_url`; custom provider authentication is not imported. Re-login replaces only the same user and workspace. ChatGPT accounts are identified by both `chatgpt_user_id` and `chatgpt_account_id`; email is only a display label. API Key profiles are identified by the key fingerprint and normalized Base URL. Remove deletes this application's record and cached status. Codex stays logged in, including when the removed account is current.

## Storage and refresh

`codex-accounts/accounts.json` lives inside the application data directory, separately from usage databases, exports, and usage-cache reset. It contains private **plaintext credentials**. Unix directories use `0700` and credential files use `0600`; Windows uses a current-user-only DACL. Saved credentials stay in Rust and are excluded from React responses, localStorage, and logs; a newly entered API Key exists in React form state until the form closes. Unknown native credential fields survive import, refresh, and switching.

The background schedule refreshes all saved accounts (five minutes by default), with at most three concurrent status requests. Each card retains its last successful limits, subscription, and reset-credit values independently. Failed queries show errors and stale data rather than zero quota or an inactive subscription. A subscription must match the requested workspace. `Retry-After` cooldowns also apply to manual refreshes.

Refreshes serialize per account. A newer Codex credential bundle is adopted when its generation can be established reliably. OAuth rotations are persisted before success is returned. Credential-version checks reject late results after re-login or removal. Equal or missing refresh timestamps cannot authorize overwriting a different token bundle.

Historical tokens and costs remain statistics for the selected Codex directory across accounts. They are not attributed to individual saved accounts. Session-credit requests and current sidebar/tray responses are invalidated when the login changes.

## Manual switching

Switching and credential refresh do not probe the CLI version or require a version allowlist. Compatibility is checked through the selected authentication configuration, complete ChatGPT credentials, and unchanged authentication context. Native writes retain the file protocol locks (`auth.lock`, followed by the resolved `auth.json.lock`), atomic replacement, and identity verification. Browser and device-code login still require the official Codex CLI; saving an API Key does not. Incompatible changes to Codex's authentication format, storage backend, or locking protocol may require updates.

Only an absent `cli_auth_credentials_store` setting or the explicit `file` backend is accepted. `auto`, `keyring`, `ephemeral`, ambiguous profile settings, `managed_config.toml`, and incompatible login/workspace restrictions prevent switching. `forced_login_method` is checked against the target authentication method; workspace restrictions prevent API profile creation. macOS forced Codex preferences and Windows policy configuration also prevent native writes. ChatGPT switching also removes any stale `model_provider` and `openai_base_url` fields from `config.toml`.

Quota checks, imports, and switches accept empty or comment-only `requirements.toml` files in the user and system directories. Supported settings include `model` and `model_reasoning_effort` at the top level or under `[models.new_thread]`, string lists for `allowed_approval_policies` and `allowed_sandbox_modes`, boolean `hooks`, `unified_exec` and `pets` flags under `[features]`, and `cli_auth_credentials_store = "file"`. Unknown settings, administrator login or workspace lists, and unreadable or malformed files block these operations. Both directories’ `config.toml` login and workspace restrictions apply. Changes to either requirements file invalidate a pending switch.

Switching captures the selected environment and an opaque authentication context. Before committing, it checks that the environment, credentials, resolved symlink target, and authentication configuration have not changed. It archives the current complete credentials, saves a small pending journal, atomically replaces the native authentication file under Codex's stable locks, and verifies the stored identity. This is a recoverable sequence of writes, not a transaction spanning both files.

Startup recovery clears an interrupted journal only after examining native authentication. It never replays a credential write over an external change. A conflict is surfaced for review/retry. After a successful switch, a dialog reminds you to **restart the Codex desktop client or IDE** so it loads the new authentication. For Codex CLI, exit the current session and restart in non-daemon mode with `codex --no-daemon`. Alternatively, stop the Codex background server with `codex app-server daemon stop`, then start Codex CLI again. Select **Don't remind me again** to hide this dialog on future switches; the preference persists across application restarts, and a brief success status still confirms each switch.

For WSL, login runs in the selected distribution with an empty Linux temporary home. Native reads, locks, and atomic replacement run inside that distribution using Python with `fcntl`. Rust validates the same configuration fields for WSL and native accounts. Isolated login requires `setsid`. Missing tools disable the operation. Windows file locks are not used to protect Linux authentication files.

## Verification and release gate

Automated tests use synthetic tokens, isolated homes, and a localhost fixture server. The focused WDIO spec runs through the actual Tauri application:

```sh
pnpm exec wdio run ./wdio.conf.ts --spec ./e2e/codex-accounts.spec.ts
pnpm exec wdio run ./wdio.conf.ts --spec ./e2e/codex-api-keys.spec.ts
pnpm exec wdio run ./wdio.conf.ts --spec ./e2e/codex-requirements.spec.ts
```

It covers different users sharing a workspace, independent status failures, rate-limit cooldowns, A → B → A switching with complete credentials and unchanged configuration, isolated login, mismatched re-login, cancellation/timeout process cleanup, token rotation, and a single retry after 401. Rust tests additionally cover stale writers, removal, lock contention, symlinks, permissions, and interrupted commits. The WSL helper is exercised in isolated local Unix tests; that does not establish Windows/WSL compatibility.

Real dedicated-account validation remains a release requirement and was **not performed** during implementation:

| Environment | Required manual checks | Status |
| --- | --- | --- |
| macOS | Official browser/device login, token rotation, restart identity, managed preferences | Pending |
| Windows Native | Official login, private ACLs, locked replacement, rotation, restart identity | Pending |
| Windows + WSL | Distribution selection, Linux locking/cancellation, official login, rotation, restart identity | Pending |

Record the exact CLI version and OS/distribution for each manual result. Never point the automated fixture suite at real account credentials.
