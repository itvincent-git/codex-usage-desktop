use super::{
    api_key, native, selected_codex_environment, storage, Account, AccountService, CodexRuntime,
    Store,
};
use std::{
    fs::{self, OpenOptions},
    io::{IsTerminal, Write},
    path::{Path, PathBuf},
};

const FLAG: &str = "--codex-api-key";

// Run before Tauri, plugins and logging. Only Codex's stdout pipe needs the key.
pub(crate) fn handle_command() {
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() != Some(FLAG.as_ref()) {
        return;
    }
    let result = (|| {
        let root = PathBuf::from(args.next()?);
        let id = args.next()?.into_string().ok()?;
        if args.next().is_some() || std::io::stdout().is_terminal() {
            return None;
        }
        let key = read_key(&root, &id)?;
        std::io::stdout().lock().write_all(key.as_bytes()).ok()
    })();
    if result.is_none() {
        eprintln!("Codex Usage Desktop could not load this API profile.");
        std::process::exit(1);
    }
    std::process::exit(0);
}

pub(super) fn read_key(root: &Path, id: &str) -> Option<String> {
    // Accounts are atomically replaced. Never create storage from helper arguments.
    let store: Store = storage::read(&root.join("accounts.json")).ok()?;
    let account = store.accounts.into_iter().find(|a| a.id == id)?;
    if api_key::identity(&account.credentials).as_ref() != Some(&account.identity) {
        return None;
    }
    Some(
        account.credentials["OPENAI_API_KEY"]
            .as_str()?
            .trim()
            .into(),
    )
}

fn executable(runtime: &CodexRuntime) -> Result<PathBuf, String> {
    let path = std::env::current_exe().map_err(|_| "accountStorageUnavailable")?;
    #[cfg(target_os = "linux")]
    let path = std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .unwrap_or(path);
    match runtime {
        CodexRuntime::Native => Ok(path),
        CodexRuntime::Wsl { distribution } => {
            let output = crate::background_process::command("wsl.exe")
                .args(["-d", distribution, "--exec", "wslpath", "-u"])
                .arg(path)
                .output()
                .map_err(|_| "accountWslToolsRequired")?;
            let path = String::from_utf8(output.stdout).map_err(|_| "accountWslToolsRequired")?;
            if !output.status.success() || !path.starts_with('/') {
                return Err("accountWslToolsRequired".into());
            }
            Ok(path.trim_end().into())
        }
    }
}

fn provider_id(id: &str) -> String {
    format!("api-{}", &storage::fingerprint(id.as_bytes())[..12])
}

fn profile_name(account: &Account) -> String {
    account
        .profile_name
        .clone()
        .unwrap_or_else(|| provider_id(&account.id))
}

fn validate_name(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.starts_with('-')
        || name.len() > 243
        || !name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'_' | b'-'))
    {
        return Err("accountProfileInvalid".into());
    }
    Ok(())
}

impl AccountService {
    fn document(&self, id: &str, url: &str, command: &Path) -> Result<String, String> {
        let name = provider_id(id);
        toml::to_string(&serde_json::json!({
            "model_provider": name,
            "model_providers": { (name.clone()): {
                "name": name, "base_url": url, "wire_api": "responses",
                "requires_openai_auth": false,
                "auth": { "command": command.to_str().ok_or("accountStorageUnavailable")?,
                    "args": [FLAG, self.root.to_str().ok_or("accountStorageUnavailable")?, id] }
            }}
        }))
        .map_err(|_| "accountStorageInvalid".into())
    }

    fn checked_profile(
        &self,
        path: &Path,
        store: &Store,
        id: &str,
        command: &Path,
    ) -> Result<(String, String), String> {
        const CONFLICT: &str = "accountProfileConflict";
        if !fs::symlink_metadata(path).is_ok_and(|m| m.is_file()) {
            return Err(CONFLICT.into());
        }
        let text = fs::read_to_string(path).map_err(|_| CONFLICT)?;
        let config: serde_json::Value = toml::from_str(&text).map_err(|_| CONFLICT)?;
        let name = config["model_provider"].as_str().ok_or(CONFLICT)?;
        let provider = &config["model_providers"][name];
        let url = provider["base_url"].as_str().ok_or(CONFLICT)?;
        let auth = &provider["auth"];
        let owner_id = auth["args"][2].as_str().ok_or(CONFLICT)?;
        let previous = Path::new(auth["command"].as_str().ok_or(CONFLICT)?);
        // Renaming an account leaves its old profiles usable until that account is removed.
        if let Some(owner) = store.accounts.iter().find(|a| a.id == owner_id) {
            if owner_id != id || api_key::base_url(&owner.credentials) != Some(url) {
                return Err(CONFLICT.into());
            }
        } else if uuid::Uuid::parse_str(owner_id).is_err() {
            return Err(CONFLICT.into());
        }
        // Reproduce the full file with this store's path, even for a removed account.
        if !previous.has_root()
            || previous.file_name() != command.file_name()
            || self.document(owner_id, url, previous)? != text
        {
            return Err(CONFLICT.into());
        }
        Ok((owner_id.to_owned(), text))
    }

    pub(super) fn assign_profile(
        &self,
        store: &mut Store,
        id: &str,
        input: &str,
    ) -> Result<(), String> {
        let name = input.trim();
        let custom = (!name.is_empty()).then(|| name.to_owned());
        let effective = custom.clone().unwrap_or_else(|| provider_id(id));
        validate_name(&effective)?;
        if store.accounts.iter().any(|a| {
            a.id != id
                && api_key::is_api_key(&a.credentials)
                && profile_name(a).eq_ignore_ascii_case(&effective)
        }) {
            return Err("accountProfileTaken".into());
        }
        let index = store
            .accounts
            .iter()
            .position(|a| a.id == id && api_key::is_api_key(&a.credentials))
            .ok_or("accountRemoved")?;
        let environment = selected_codex_environment();
        let path = environment.home.join(format!("{effective}.config.toml"));
        match fs::symlink_metadata(&path) {
            Ok(_) => {
                let command = executable(&environment.runtime)?;
                let (owner_id, _) = self.checked_profile(&path, store, id, &command)?;
                // A saved CLI command may be run again without another copy from the card.
                if owner_id != id {
                    native::check_login(&native::snapshot(&environment)?, true)?;
                    let url = api_key::base_url(&store.accounts[index].credentials)
                        .ok_or("accountApiKeyInvalid")?;
                    let document = self.document(id, url, &command)?;
                    storage::atomic_write(&path, document.as_bytes())?;
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (),
            Err(_) => return Err("accountStorageUnavailable".into()),
        }
        store.accounts[index].profile_name = custom;
        Ok(())
    }

    pub(super) fn rename_profile(&self, id: &str, name: &str) -> Result<(), String> {
        let (_lock, mut store) = self.store()?;
        self.assign_profile(&mut store, id, name)?;
        self.save(&store)
    }

    pub(super) fn prepare_profile(&self, id: &str, context: &str) -> Result<String, String> {
        let environment = selected_codex_environment();
        let snapshot = native::snapshot(&environment)?;
        if snapshot.context() != context {
            return Err("accountAuthConflict".into());
        }
        native::check_login(&snapshot, true)?;
        let command = executable(&environment.runtime)?;
        let (_lock, store) = self.store()?;
        let account = store
            .accounts
            .iter()
            .find(|a| a.id == id)
            .ok_or("accountRemoved")?;
        let name = profile_name(account);
        validate_name(&name)?;
        let url = api_key::base_url(&account.credentials).ok_or("accountApiKeyInvalid")?;
        let document = self.document(id, url, &command)?;
        let path = environment.home.join(format!("{name}.config.toml"));
        fs::create_dir_all(&environment.home).map_err(|_| "accountStorageUnavailable")?;
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if file
                    .write_all(document.as_bytes())
                    .and_then(|_| file.sync_all())
                    .is_err()
                {
                    let _ = fs::remove_file(&path);
                    return Err("accountStorageUnavailable".into());
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
                let (_, existing) = self.checked_profile(&path, &store, id, &command)?;
                if existing != document {
                    storage::atomic_write(&path, document.as_bytes())?;
                }
            }
            Err(_) => return Err("accountStorageUnavailable".into()),
        }
        Ok(format!("codex -p {name}"))
    }
}

#[tauri::command]
pub(crate) async fn prepare_codex_api_profile(
    service: tauri::State<'_, std::sync::Arc<AccountService>>,
    account_id: String,
    context: String,
) -> Result<String, String> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || service.prepare_profile(&account_id, &context))
        .await
        .map_err(|_| "accountTaskFailed")?
}

#[tauri::command]
pub(crate) async fn rename_codex_api_profile(
    app: tauri::AppHandle,
    service: tauri::State<'_, std::sync::Arc<AccountService>>,
    account_id: String,
    profile_name: String,
) -> Result<(), String> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        service.rename_profile(&account_id, &profile_name)
    })
    .await
    .map_err(|_| "accountTaskFailed")??;
    super::changed(&app);
    Ok(())
}
