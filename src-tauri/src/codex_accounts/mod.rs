mod api_key;
pub(crate) mod login;
pub(crate) mod native;
mod policy;
pub(crate) mod profile;
pub(crate) mod storage;
#[cfg(windows)]
mod windows;

use crate::{
    codex_auth::parse_codex_auth,
    codex_environment::{selected_codex_environment, CodexEnvironment, CodexRuntime},
    codex_limits,
    types::CodexLimitsResponse,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{Arc, Condvar, Mutex, OnceLock},
};
use tauri::Emitter;

static SERVICE: OnceLock<Arc<AccountService>> = OnceLock::new();

pub(crate) fn recent_status_cutoff() -> DateTime<Utc> {
    Utc::now() - chrono::TimeDelta::seconds(5)
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Identity {
    pub user_id: String,
    pub workspace_id: String,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Account {
    id: String,
    identity: Identity,
    email: Option<String>,
    profile_name: Option<String>,
    credential_version: u64,
    credentials: Value,
    status: Option<AccountStatus>,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AccountStatus {
    pub account_id: String,
    pub identity: Identity,
    pub credential_version: u64,
    pub data: Option<CodexLimitsResponse>,
    pub errors: HashMap<String, String>,
    pub updated_at: HashMap<String, String>,
    pub needs_login: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    checked_at: Option<DateTime<Utc>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AccountSummary {
    id: String,
    identity: Identity,
    email: Option<String>,
    profile_name: Option<String>,
    credential_version: u64,
    current: bool,
    last_refresh: Option<String>,
    auth_mode: &'static str,
    base_url: Option<String>,
    status: Option<AccountStatus>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AccountList {
    accounts: Vec<AccountSummary>,
    environment: String,
    auth_context: Option<String>,
    current_credential_version: Option<u64>,
    current_identity: Option<Identity>,
    current_chatgpt: Option<CurrentChatgpt>,
    switch_error: Option<String>,
    recovery_conflict: bool,
    login_task: Option<login::LoginTask>,
    #[serde(skip)]
    home: PathBuf,
    #[serde(skip_serializing_if = "Option::is_none")]
    local_quota: Option<crate::local_quota::LocalQuotaSnapshot>,
}

#[derive(Serialize)]
struct CurrentChatgpt {
    email: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SwitchResult {
    pub verified: bool,
    pub restart_required: bool,
    pub auth_context: String,
}

#[derive(Default, Deserialize, Serialize)]
struct Store {
    #[serde(default)]
    accounts: Vec<Account>,
    pending: Option<Pending>,
    #[serde(default)]
    recovery_conflict: bool,
    #[serde(default)]
    removed_identities: Vec<String>,
    #[serde(default)]
    removal_revision: u64,
    #[serde(default)]
    config_backups: HashMap<String, api_key::ConfigBackup>,
}

#[derive(Deserialize, Serialize)]
struct Pending {
    home: PathBuf,
    distribution: Option<String>,
    original: String,
    target: String,
    #[serde(default)]
    original_config: Option<String>,
    #[serde(default)]
    target_config: Option<String>,
    #[serde(default)]
    config_key: Option<String>,
    #[serde(default)]
    next_backup: Option<api_key::ConfigBackup>,
}

pub(crate) struct AccountService {
    root: PathBuf,
    account_locks: Mutex<HashMap<String, Arc<Mutex<()>>>>,
    permits: Mutex<usize>,
    ready: Condvar,
    logins: Mutex<HashMap<String, Arc<Mutex<login::RunningLogin>>>>,
    flights: Mutex<HashMap<String, Arc<StatusFlight>>>,
}

#[derive(Default)]
struct StatusFlight {
    result: Mutex<Option<Result<AccountStatus, String>>>,
    ready: Condvar,
}

impl AccountService {
    pub fn new(root: PathBuf) -> Result<Self, String> {
        storage::private_directory(&root)?;
        Ok(Self {
            root,
            account_locks: Mutex::new(HashMap::new()),
            permits: Mutex::new(0),
            ready: Condvar::new(),
            logins: Mutex::new(HashMap::new()),
            flights: Mutex::new(HashMap::new()),
        })
    }
    fn store(&self) -> Result<(std::fs::File, Store), String> {
        let guard = storage::lock(&self.root.join("accounts.lock"))?;
        let store = storage::read(&self.root.join("accounts.json"))?;
        Ok((guard, store))
    }
    fn save(&self, store: &Store) -> Result<(), String> {
        storage::save(&self.root.join("accounts.json"), store)
    }
    fn account(&self, id: &str) -> Result<Account, String> {
        self.store()?
            .1
            .accounts
            .into_iter()
            .find(|a| a.id == id)
            .ok_or_else(|| "accountRemoved".into())
    }
    fn account_lock(&self, id: &str) -> Arc<Mutex<()>> {
        self.account_locks
            .lock()
            .unwrap()
            .entry(id.to_owned())
            .or_default()
            .clone()
    }
    pub fn list(&self) -> Result<AccountList, String> {
        let environment = selected_codex_environment();
        let (snapshot, mut error) = match native::snapshot(&environment) {
            Ok(s) => (Some(s), None),
            Err(e) => (None, Some(e)),
        };
        let content = match snapshot.as_ref().map(api_key::snapshot_content).transpose() {
            Ok(content) => content.flatten(),
            Err(e) => {
                error = Some(e);
                None
            }
        };
        if let Some(content) = content.as_deref() {
            if let Err(e) = credential_identity(content) {
                error = Some(e);
            }
        }
        let current = content.as_deref().and_then(|s| credential_identity(s).ok());
        let current_chatgpt = content.as_deref().and_then(|content| {
            parse_codex_auth(content).ok()?.is_chatgpt.then(|| CurrentChatgpt {
                email: credential_email(content),
            })
        });
        let (_, store) = self.store()?;
        let current_credentials = content
            .as_deref()
            .and_then(|s| serde_json::from_str::<Value>(s).ok());
        let current_credential_version = store.accounts.iter()
            .find(|account| {
                current.as_ref() == Some(&account.identity)
                    && current_credentials.as_ref() == Some(&account.credentials)
            })
            .map(|account| account.credential_version);
        Ok(AccountList {
            accounts: store
                .accounts
                .into_iter()
                .map(|a| AccountSummary {
                    auth_mode: if api_key::is_api_key(&a.credentials) {
                        "apikey"
                    } else {
                        "chatgpt"
                    },
                    base_url: api_key::base_url(&a.credentials).map(str::to_owned),
                    current: current.as_ref() == Some(&a.identity),
                    last_refresh: a.credentials["last_refresh"].as_str().map(str::to_owned),
                    id: a.id,
                    identity: a.identity,
                    email: a.email,
                    profile_name: a.profile_name,
                    credential_version: a.credential_version,
                    status: a.status,
                })
                .collect(),
            environment: format!("{} ({:?})", environment.home.display(), environment.runtime),
            auth_context: snapshot.map(|s| s.context()),
            current_credential_version,
            current_identity: current,
            current_chatgpt,
            switch_error: error,
            recovery_conflict: store.recovery_conflict,
            login_task: self.active_login(),
            home: environment.home,
            local_quota: None,
        })
    }
    pub fn import_current(&self) -> Result<String, String> {
        let _operation = native::AUTH_OPERATION.lock().unwrap();
        let snapshot = native::snapshot(&selected_codex_environment())?;
        snapshot.checked_auth()?;
        let content = api_key::snapshot_content(&snapshot)?.ok_or("chatgptLoginRequired")?;
        self.upsert(&content, None)
    }
    pub fn add_api_key(
        &self,
        name: &str,
        key: &str,
        base_url: &str,
        profile_name: &str,
    ) -> Result<String, String> {
        self.upsert_account(
            &api_key::credentials(name, key, base_url)?.to_string(),
            None,
            None,
            Some(profile_name),
        )
    }
    fn upsert(&self, content: &str, expected: Option<(&str, u64)>) -> Result<String, String> {
        self.upsert_with_revision(content, expected, None)
    }

    fn upsert_with_revision(
        &self,
        content: &str,
        expected: Option<(&str, u64)>,
        removal_revision: Option<u64>,
    ) -> Result<String, String> {
        self.upsert_account(content, expected, removal_revision, None)
    }

    fn upsert_account(
        &self,
        content: &str,
        expected: Option<(&str, u64)>,
        removal_revision: Option<u64>,
        profile_name: Option<&str>,
    ) -> Result<String, String> {
        let identity = credential_identity(content)?;
        let credentials: Value = serde_json::from_str(content).map_err(|_| "codexAuthInvalid")?;
        let (_lock, mut store) = self.store()?;
        if removal_revision.is_some_and(|revision| revision != store.removal_revision) {
            return Err("accountAuthConflict".into());
        }
        store
            .removed_identities
            .retain(|key| key != &identity_key(&identity));
        if let Some((id, version)) = expected {
            let original = store
                .accounts
                .iter()
                .find(|a| a.id == id && a.credential_version == version)
                .ok_or("accountAuthConflict")?;
            if identity != original.identity {
                return Err("accountLoginIdentityMismatch".into());
            }
        }
        let id = if let Some(account) = store.accounts.iter_mut().find(|a| a.identity == identity) {
            // Imports have no completed-login revision or expected account version.
            // Apply the same generation checks used when adopting native rotations.
            if expected.is_none() && removal_revision.is_none() {
                if account.credentials == credentials {
                    let id = account.id.clone();
                    if let Some(name) = profile_name {
                        self.assign_profile(&mut store, &id, name)?;
                        self.save(&store)?;
                    }
                    return Ok(id);
                }
                if !can_adopt(&credentials, &account.credentials) {
                    if refresh_time(&credentials).is_some()
                        && can_adopt(&account.credentials, &credentials)
                    {
                        return Ok(account.id.clone());
                    }
                    return Err("accountAuthConflict".into());
                }
            }
            account.credentials = credentials;
            account.email = credential_email(content);
            account.credential_version += 1;
            if let Some(status) = &mut account.status {
                status.needs_login = false;
                status.errors.retain(|part, error| {
                    part != "credentials"
                        && error != "accountUnauthorized"
                        && error != "accountLoginRequired"
                });
                // Keep cached values on their original generation until queried again.
            }
            account.id.clone()
        } else {
            if expected.is_some() {
                return Err("accountRemoved".into());
            }
            let id = uuid::Uuid::new_v4().to_string();
            store.accounts.push(Account {
                id: id.clone(),
                identity,
                email: credential_email(content),
                profile_name: None,
                credentials,
                credential_version: 1,
                status: None,
            });
            id
        };
        if let Some(name) = profile_name {
            self.assign_profile(&mut store, &id, name)?;
        }
        self.save(&store)?;
        Ok(id)
    }
    pub fn remove(&self, id: &str) -> Result<(), String> {
        let (_lock, mut store) = self.store()?;
        if let Some(account) = store.accounts.iter().find(|a| a.id == id) {
            store
                .removed_identities
                .push(identity_key(&account.identity));
        }
        store.removal_revision += 1;
        store.accounts.retain(|a| a.id != id);
        self.save(&store)
    }

    // Serial per account; global store/native commit locks never span HTTP.
    fn valid_account(&self, id: &str, force_refresh: bool) -> Result<Account, String> {
        self.valid_account_with(id, force_refresh, refresh_credentials)
    }

    fn valid_account_with(
        &self,
        id: &str,
        force_refresh: bool,
        refresh: impl FnOnce(&Value) -> Result<Value, String>,
    ) -> Result<Account, String> {
        let snapshot = native::snapshot(&selected_codex_environment())?;
        self.valid_account_from_snapshot(id, force_refresh, &snapshot, refresh)
    }

    fn valid_account_from_snapshot(
        &self,
        id: &str,
        force_refresh: bool,
        snapshot: &native::Snapshot,
        refresh: impl FnOnce(&Value) -> Result<Value, String>,
    ) -> Result<Account, String> {
        let mut account = self.account(id)?;
        let api_key = api_key::is_api_key(&account.credentials);
        native::check_login(snapshot, api_key)?;
        if api_key {
            return Ok(account);
        }
        native::check_workspace(snapshot, &account.identity.workspace_id)?;
        let live = snapshot.content.as_deref();
        if let Some(content) =
            live.filter(|s| credential_identity(s).ok().as_ref() == Some(&account.identity))
        {
            let credentials: Value =
                serde_json::from_str(content).map_err(|_| "codexAuthInvalid")?;
            if credentials != account.credentials {
                if can_adopt(&credentials, &account.credentials) {
                    let (_lock, mut store) = self.store()?;
                    let saved = current_version(&mut store, &account)?;
                    saved.credentials = credentials;
                    saved.credential_version += 1;
                    account = saved.clone();
                    self.save(&store)?;
                } else if refresh_time(&credentials).is_none()
                    || !can_adopt(&account.credentials, &credentials)
                {
                    return Err("accountAuthConflict".into());
                }
                // A newer saved login can coexist with the older Codex login.
            }
        }
        let expires = account.credentials["tokens"]["access_token"]
            .as_str()
            .and_then(jwt_claims)
            .and_then(|c| c["exp"].as_i64());
        if !force_refresh && expires.is_none_or(|e| e > Utc::now().timestamp() + 120) {
            return Ok(account);
        }
        let refreshed = refresh(&account.credentials)?;
        if credential_identity(&refreshed.to_string())? != account.identity {
            return Err("accountLoginIdentityMismatch".into());
        }
        let _operation = native::AUTH_OPERATION.lock().unwrap();
        let (_lock, mut store) = self.store()?;
        let saved = current_version(&mut store, &account)?;
        saved.credentials = refreshed;
        saved.credential_version += 1;
        let updated = saved.clone();
        // Persist the rotated bundle before reporting success or using it.
        let target =
            serde_json::to_string_pretty(&updated.credentials).map_err(|_| "codexAuthInvalid")?;
        if live.is_some_and(|s| credential_identity(s).ok().as_ref() == Some(&account.identity)) {
            let current = native::snapshot(&snapshot.environment);
            if selected_codex_environment() != snapshot.environment
                || !current.as_ref().is_ok_and(|s| s.context() == snapshot.context())
            {
                self.save(&store)?;
                return Err(current.err().unwrap_or_else(|| "accountAuthConflict".into()));
            }
            store.pending = Some(pending(snapshot, &target));
            self.save(&store)?;
            native::commit(snapshot, &target)?;
            store.pending = None;
        }
        self.save(&store)?;
        Ok(updated)
    }

    pub fn fetch_status(&self, id: &str) -> Result<AccountStatus, String> {
        self.fetch_status_since(id, None)
    }

    fn fetch_status_since(
        &self,
        id: &str,
        reuse_since: Option<DateTime<Utc>>,
    ) -> Result<AccountStatus, String> {
        let (key, flight, fetch) = {
            let mut flights = self.flights.lock().unwrap();
            let account = self.account(id)?;
            let key = format!("{}:{}", id, account.credential_version);
            if let Some(flight) = flights.get(&key) {
                (key, flight.clone(), false)
            } else {
                if let Some(status) = account.status.filter(|status| {
                    status.account_id == account.id
                        && status.identity == account.identity
                        && status.credential_version == account.credential_version
                        && reuse_since
                            .is_some_and(|since| status.checked_at.is_some_and(|time| time >= since))
                }) {
                    return Ok(status);
                }
                let flight = Arc::new(StatusFlight::default());
                flights.insert(key.clone(), flight.clone());
                (key, flight, true)
            }
        };
        if !fetch {
            let mut result = flight.result.lock().unwrap();
            while result.is_none() {
                result = flight.ready.wait(result).unwrap();
            }
            return result.as_ref().unwrap().clone();
        }
        let result = self.fetch_status_once(id);
        *flight.result.lock().unwrap() = Some(result.clone());
        flight.ready.notify_all();
        self.flights.lock().unwrap().remove(&key);
        result
    }

    fn fetch_status_once(&self, id: &str) -> Result<AccountStatus, String> {
        let lock = self.account_lock(id);
        let _account_guard = lock.lock().unwrap();
        let mut permits = self.permits.lock().unwrap();
        while *permits >= 3 {
            permits = self.ready.wait(permits).unwrap();
        }
        *permits += 1;
        drop(permits);
        let result = self.fetch_status_inner(id);
        *self.permits.lock().unwrap() -= 1;
        self.ready.notify_one();
        result
    }
    fn fetch_status_inner(&self, id: &str) -> Result<AccountStatus, String> {
        let original = self.account(id)?;
        if api_key::is_api_key(&original.credentials) {
            return Err("accountApiKeyQuotaUnsupported".into());
        }
        let mut account = match self.valid_account(id, false) {
            Ok(a) => a,
            Err(error) => return self.save_status_error(&original, error),
        };
        let auth = parse_codex_auth(&account.credentials.to_string())?;
        let (mut data, mut errors) = codex_limits::fetch_account_parts(&auth);
        if errors.values().any(|e| e == "accountUnauthorized") {
            // First adopt a rotation written by Codex or a newer local generation.
            let latest = self.valid_account(id, false)?;
            account = if latest.credential_version != account.credential_version {
                latest
            } else {
                match self.valid_account(id, true) {
                    Ok(a) => a,
                    Err(e) => return self.save_status_error(&account, e),
                }
            };
            (data, errors) = codex_limits::fetch_account_parts(&parse_codex_auth(
                &account.credentials.to_string(),
            )?);
        }
        let mut updated_at = account
            .status
            .as_ref()
            .map(|s| s.updated_at.clone())
            .unwrap_or_default();
        if let Some(old) = account.status.as_ref().and_then(|s| s.data.as_ref()) {
            if errors.contains_key("limits") {
                data.membership_level = old.membership_level.clone();
                data.session = old.session.clone();
                data.weekly = old.weekly.clone();
                data.credits = old.credits.clone();
                data.quota_observed_at = old.quota_observed_at;
            }
            if errors.contains_key("subscription") {
                data.workspace_name = old.workspace_name.clone();
                data.subscription_expires_at = old.subscription_expires_at.clone();
                data.subscription_will_renew = old.subscription_will_renew;
                data.subscription_active = old.subscription_active;
            }
            if errors.contains_key("resetCredits") {
                data.reset_credits = old.reset_credits.clone();
                data.reset_credits_available_count = old.reset_credits_available_count;
            }
        }
        for part in ["limits", "subscription", "resetCredits"] {
            if !errors.contains_key(part) {
                updated_at.insert(part.into(), Utc::now().to_rfc3339());
            }
        }
        let needs_login = errors.values().any(|e| e == "accountUnauthorized");
        let status = AccountStatus {
            account_id: id.into(),
            identity: account.identity.clone(),
            credential_version: account.credential_version,
            data: Some(data),
            errors,
            updated_at,
            needs_login,
            checked_at: None,
        };
        self.commit_status(&account, status)
    }
    fn save_status_error(&self, account: &Account, error: String) -> Result<AccountStatus, String> {
        let mut status = account.status.clone().unwrap_or(AccountStatus {
            account_id: account.id.clone(),
            identity: account.identity.clone(),
            credential_version: account.credential_version,
            data: None,
            errors: HashMap::new(),
            updated_at: HashMap::new(),
            needs_login: false,
            checked_at: None,
        });
        status.credential_version = account.credential_version;
        status.needs_login = error == "accountLoginRequired";
        status.errors.insert("credentials".into(), error);
        self.commit_status(account, status)
    }
    fn commit_status(
        &self,
        account: &Account,
        mut status: AccountStatus,
    ) -> Result<AccountStatus, String> {
        let (_lock, mut store) = self.store()?;
        status.checked_at = Some(Utc::now());
        current_version(&mut store, account)?.status = Some(status.clone());
        self.save(&store)?;
        Ok(status)
    }
    pub fn switch(&self, id: &str, expected_context: &str) -> Result<SwitchResult, String> {
        let environment = selected_codex_environment();
        let original = native::snapshot(&environment)?;
        if original.context() != expected_context {
            return Err("accountAuthConflict".into());
        }
        let original_content = api_key::snapshot_content(&original)?;
        if let Some(content) = original_content.as_deref() {
            credential_identity(content)?;
        }
        let lock = self.account_lock(id);
        let target = {
            let _guard = lock.lock().unwrap();
            self.valid_account_from_snapshot(id, false, &original, refresh_credentials)?
        };
        let _operation = native::AUTH_OPERATION.lock().unwrap();
        if selected_codex_environment() != environment {
            return Err("accountAuthConflict".into());
        }
        let (_lock, mut store) = self.store()?;
        current_version(&mut store, &target)?;
        if native::snapshot(&environment)?.context() != original.context() {
            return Err("accountAuthConflict".into());
        }
        if let Some(content) = &original_content {
            let identity = credential_identity(content)?;
            let credentials: Value =
                serde_json::from_str(content).map_err(|_| "codexAuthInvalid")?;
            if let Some(account) = store.accounts.iter_mut().find(|a| a.identity == identity) {
                if account.credentials != credentials {
                    if can_adopt(&credentials, &account.credentials) {
                        account.credentials = credentials;
                        account.credential_version += 1;
                    } else if refresh_time(&credentials).is_none()
                        || !can_adopt(&account.credentials, &credentials)
                    {
                        return Err("accountAuthConflict".into());
                    }
                }
            } else if !store.removed_identities.contains(&identity_key(&identity)) {
                store.accounts.push(Account {
                    id: uuid::Uuid::new_v4().to_string(),
                    identity,
                    email: credential_email(content),
                    profile_name: None,
                    credential_version: 1,
                    credentials,
                    status: None,
                });
            }
        }
        let content =
            serde_json::to_string_pretty(&target.credentials).map_err(|_| "codexAuthInvalid")?;
        let config_key = api_key::config_key(&original);
        let (config, next_backup) = api_key::switch_config(
            &original,
            &target.credentials,
            store.config_backups.get(&config_key),
        )?;
        let config_changed = config != original.user_config();
        let mut journal = pending(&original, &content);
        if config_changed || next_backup.is_some() || store.config_backups.contains_key(&config_key)
        {
            journal.original_config = Some(storage::fingerprint(original.user_config().as_bytes()));
            journal.target_config = Some(storage::fingerprint(config.as_bytes()));
            journal.config_key = Some(config_key.clone());
            journal.next_backup = next_backup.clone();
        }
        store.pending = Some(journal);
        self.save(&store)?;
        crate::session_credits::invalidate_scopes();
        native::commit_with_config(
            &original,
            &content,
            config_changed.then_some(config.as_str()),
        )?;
        let verified = native::snapshot(&environment)?;
        if api_key::snapshot_content(&verified)?
            .as_deref()
            .and_then(|s| credential_identity(s).ok())
            .as_ref()
            != Some(&target.identity)
        {
            return Err("accountAuthConflict".into());
        }
        if let Some(backup) = next_backup {
            store.config_backups.insert(config_key, backup);
        } else {
            store.config_backups.remove(&config_key);
        }
        store.pending = None;
        store.recovery_conflict = false;
        self.save(&store)?;
        Ok(SwitchResult {
            verified: true,
            restart_required: true,
            auth_context: verified.context(),
        })
    }
    pub fn recover(&self) -> Result<(), String> {
        let _operation = native::AUTH_OPERATION.lock().unwrap();
        let (_lock, mut store) = self.store()?;
        let Some(record) = &store.pending else {
            return Ok(());
        };
        let environment = CodexEnvironment {
            home: record.home.clone(),
            runtime: record
                .distribution
                .clone()
                .map(|distribution| CodexRuntime::Wsl { distribution })
                .unwrap_or(CodexRuntime::Native),
        };
        let snapshot = native::snapshot(&environment);
        let hash = snapshot
            .as_ref()
            .map(|s| s.credential_hash())
            .unwrap_or_default();
        let config_hash = snapshot
            .as_ref()
            .map(|s| storage::fingerprint(s.user_config().as_bytes()))
            .unwrap_or_default();
        // Recovery never replays a credential write. Both interrupted-before and
        // interrupted-after are safe terminal states; external writes win.
        let original_matches = hash == record.original
            && record
                .original_config
                .as_ref()
                .is_none_or(|h| *h == config_hash);
        let target_matches = hash == record.target
            && record
                .target_config
                .as_ref()
                .is_none_or(|h| *h == config_hash);
        store.recovery_conflict = !original_matches && !target_matches;
        if target_matches {
            if let Some(key) = &record.config_key {
                if let Some(backup) = &record.next_backup {
                    store.config_backups.insert(key.clone(), backup.clone());
                } else {
                    store.config_backups.remove(key);
                }
            }
        }
        store.pending = None;
        self.save(&store)
    }
    pub fn refresh_all(self: &Arc<Self>, reuse_since: DateTime<Utc>) {
        let Ok((_, store)) = self.store() else {
            return;
        };
        let ids: Arc<Mutex<Vec<String>>> = Arc::new(Mutex::new(
            store
                .accounts
                .into_iter()
                .filter(|a| !api_key::is_api_key(&a.credentials))
                .map(|a| a.id)
                .collect(),
        ));
        std::thread::scope(|scope| {
            for _ in 0..3 {
                let ids = ids.clone();
                scope.spawn(move || loop {
                    let id = ids.lock().unwrap().pop();
                    let Some(id) = id else {
                        break;
                    };
                    let _ = self.fetch_status_since(&id, Some(reuse_since));
                });
            }
        });
    }
}

fn identity_key(identity: &Identity) -> String {
    storage::fingerprint(serde_json::to_string(identity).unwrap().as_bytes())
}

fn current_version<'a>(
    store: &'a mut Store,
    expected: &Account,
) -> Result<&'a mut Account, String> {
    store
        .accounts
        .iter_mut()
        .find(|a| {
            a.id == expected.id
                && a.identity == expected.identity
                && a.credential_version == expected.credential_version
        })
        .ok_or_else(|| "accountAuthConflict".into())
}
fn pending(snapshot: &native::Snapshot, target: &str) -> Pending {
    Pending {
        home: snapshot.environment.home.clone(),
        distribution: match &snapshot.environment.runtime {
            CodexRuntime::Native => None,
            CodexRuntime::Wsl { distribution } => Some(distribution.clone()),
        },
        original: snapshot.credential_hash(),
        target: storage::fingerprint(target.as_bytes()),
        original_config: None,
        target_config: None,
        config_key: None,
        next_backup: None,
    }
}
fn can_adopt(live: &Value, saved: &Value) -> bool {
    let bundle = |v: &Value| {
        ["access_token", "refresh_token", "id_token"]
            .map(|k| v["tokens"][k].as_str().unwrap_or("").to_owned())
    };
    if api_key::is_api_key(live) || api_key::is_api_key(saved) {
        return api_key::identity(live) == api_key::identity(saved);
    }
    bundle(live) == bundle(saved)
        || refresh_time(live)
            .is_some_and(|time| refresh_time(saved).is_none_or(|previous| time > previous))
}
fn refresh_time(credentials: &Value) -> Option<chrono::DateTime<Utc>> {
    credentials["last_refresh"]
        .as_str()
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
        .map(|t| t.with_timezone(&Utc))
}
fn jwt_claims(token: &str) -> Option<Value> {
    URL_SAFE_NO_PAD
        .decode(token.split('.').nth(1)?)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
}
fn credential_email(content: &str) -> Option<String> {
    let credentials: Value = serde_json::from_str(content).ok()?;
    if api_key::is_api_key(&credentials) {
        return Some(
            credentials["_codex_usage"]["name"]
                .as_str()
                .unwrap_or("API Key")
                .to_owned(),
        );
    }
    let claims = jwt_claims(credentials["tokens"]["id_token"].as_str()?)?;
    claims["email"]
        .as_str()
        .or_else(|| claims["https://api.openai.com/profile"]["email"].as_str())
        .map(str::to_owned)
}
fn credential_identity(content: &str) -> Result<Identity, String> {
    let auth = parse_codex_auth(content)?;
    let value: Value = serde_json::from_str(content).map_err(|_| "codexAuthInvalid")?;
    if let Some(identity) = api_key::identity(&value) {
        return Ok(identity);
    }
    if !auth.is_chatgpt
        || value["tokens"]["refresh_token"]
            .as_str()
            .is_none_or(str::is_empty)
        || value["tokens"]["id_token"]
            .as_str()
            .is_none_or(str::is_empty)
    {
        return Err("accountChatgptRequired".into());
    }
    Ok(Identity {
        user_id: auth.user_id.ok_or("identityUnavailable")?,
        workspace_id: auth.account_id.ok_or("identityUnavailable")?,
    })
}

pub(crate) fn snapshot_chatgpt_identity(snapshot: &native::Snapshot) -> Result<Option<Identity>, String> {
    let Some(content) = snapshot.content.as_deref() else { return Ok(None) };
    if !parse_codex_auth(content)?.is_chatgpt {
        return Ok(None);
    }
    credential_identity(content).map(Some)
}
fn refresh_credentials(credentials: &Value) -> Result<Value, String> {
    let refresh = credentials["tokens"]["refresh_token"]
        .as_str()
        .ok_or("accountLoginRequired")?;
    let default_client = "app_EMoamEEZ73f0CkXaXp7hrann";
    let provenance = &credentials["tokens"]["oauth_provenance"];
    let client_id = if provenance.is_null() {
        default_client
    } else {
        if provenance["issuer"]
            .as_str()
            .map(|s| s.trim_end_matches('/'))
            != Some("https://auth.openai.com")
        {
            return Err("accountLoginRequired".into());
        }
        provenance["client_id"]
            .as_str()
            .filter(|s| !s.is_empty())
            .ok_or("accountLoginRequired")?
    };
    let request = reqwest::blocking::Client::builder().timeout(std::time::Duration::from_secs(45)).build().map_err(|_| "accountNetworkError")?
        .post(codex_limits::account_endpoint("https://auth.openai.com/oauth/token"))
        .json(&serde_json::json!({"grant_type":"refresh_token", "refresh_token":refresh, "client_id":client_id}));
    let auth = parse_codex_auth(&credentials.to_string())?;
    let response =
        codex_limits::send_account_request(request, &auth, "tokenRefresh").map_err(|error| {
            if [
                "accountUnauthorized",
                "accountHttpError:400",
                "accountHttpError:403",
            ]
            .contains(&error.as_str())
            {
                "accountLoginRequired".into()
            } else {
                error
            }
        })?;
    let response: Value = response.json().map_err(|_| "accountResponseInvalid")?;
    let mut next = credentials.clone();
    if response["access_token"].as_str().is_none_or(str::is_empty) {
        return Err("accountResponseInvalid".into());
    }
    for key in ["access_token", "refresh_token", "id_token"] {
        if let Some(token) = response[key].as_str().filter(|s| !s.is_empty()) {
            next["tokens"][key] = token.into();
        }
    }
    next["last_refresh"] = Utc::now().to_rfc3339().into();
    Ok(next)
}

pub(crate) fn initialize(root: PathBuf) -> Result<Arc<AccountService>, String> {
    let service = Arc::new(AccountService::new(root)?);
    if service.recover().is_err() {
        log::warn!("Account recovery unavailable; native authentication was preserved.");
    }
    let _ = SERVICE.set(service.clone());
    Ok(service)
}

pub(crate) fn fetch_managed_current_limits(
    snapshot: &native::Snapshot,
    reuse_since: Option<DateTime<Utc>>,
) -> Result<Option<CodexLimitsResponse>, String> {
    let (Some(service), Some(content)) = (SERVICE.get(), snapshot.content.as_deref()) else {
        return Ok(None);
    };
    let (Ok(identity), Ok(credentials)) = (credential_identity(content), serde_json::from_str::<Value>(content)) else {
        return Ok(None);
    };
    let Ok((_, store)) = service.store() else {
        return Ok(None);
    };
    let Some(account) = store.accounts.into_iter().find(|account| {
        account.identity == identity
            && !api_key::is_api_key(&account.credentials)
            && (account.credentials == credentials || can_adopt(&credentials, &account.credentials))
    }) else {
        return Ok(None);
    };

    native::check_login(snapshot, false)?;
    native::check_workspace(snapshot, &identity.workspace_id)?;
    let reuse_since = reuse_since.filter(|_| account.credentials == credentials);
    let status = service.fetch_status_since(&account.id, reuse_since)?;
    if selected_codex_environment() != snapshot.environment {
        return Err("accountAuthConflict".into());
    }
    let current = native::snapshot(&snapshot.environment)?;
    let current_credentials = current.content.as_deref().and_then(|s| serde_json::from_str::<Value>(s).ok());
    let saved = service.account(&account.id)?;
    if status.account_id != saved.id
        || status.credential_version != saved.credential_version
        || status.identity != saved.identity
        || current_credentials.as_ref() != Some(&saved.credentials)
    {
        return Err("accountAuthConflict".into());
    }
    if let Some(error) = status.errors.get("credentials").or_else(|| status.errors.get("limits")) {
        return Err(error.clone());
    }
    let mut limits = status.data.ok_or("accountResponseUnavailable")?;
    if let Some(updated_at) = status.updated_at.get("limits") {
        limits.updated_at.clone_from(updated_at);
    }
    limits.auth_context = Some(current.context());
    Ok(Some(limits))
}

// Only a managed refresh can rotate the credentials and require a new snapshot.
pub(crate) fn refresh_managed_current(snapshot: &native::Snapshot) -> Result<bool, String> {
    let Some(service) = SERVICE.get() else {
        return Ok(false);
    };
    let Some(identity) = snapshot
        .content
        .as_deref()
        .and_then(|s| credential_identity(s).ok())
    else {
        return Ok(false);
    };
    let Ok((_, store)) = service.store() else {
        return Ok(false);
    };
    let Some(account) = store.accounts.iter().find(|a| a.identity == identity) else {
        return Ok(false);
    };
    let lock = service.account_lock(&account.id);
    let _guard = lock.lock().unwrap();
    service.valid_account(&account.id, false).map(|_| true)
}

pub(crate) fn refresh_current_after_unauthorized(
    original: &native::Snapshot,
) -> Result<bool, String> {
    let Some(service) = SERVICE.get() else {
        return Ok(false);
    };
    if selected_codex_environment() != original.environment {
        return Err("accountAuthConflict".into());
    }
    let current = native::snapshot(&original.environment)?;
    let identity = original
        .content
        .as_deref()
        .and_then(|s| credential_identity(s).ok());
    if identity.is_none()
        || current
            .content
            .as_deref()
            .and_then(|s| credential_identity(s).ok())
            != identity
    {
        return Err("accountAuthConflict".into());
    }
    let (_, store) = service.store()?;
    let Some(account) = store
        .accounts
        .iter()
        .find(|a| Some(&a.identity) == identity.as_ref())
    else {
        return Ok(false);
    };
    let lock = service.account_lock(&account.id);
    let _guard = lock.lock().unwrap();
    service.valid_account(&account.id, current.context() == original.context())?;
    Ok(true)
}

pub(crate) fn changed(app: &tauri::AppHandle) {
    let _ = app.emit("codex-accounts-changed", ());
}

#[tauri::command]
pub(crate) async fn list_codex_accounts(
    service: tauri::State<'_, Arc<AccountService>>,
    local_quota: tauri::State<'_, Arc<crate::local_quota::LocalQuota>>,
) -> Result<AccountList, String> {
    let service = service.inner().clone();
    let local_quota = local_quota.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut list = service.list()?;
        let identity = list.current_chatgpt.as_ref().and(list.current_identity.as_ref());
        list.local_quota = Some(local_quota.snapshot(&list.home, identity));
        Ok(list)
    })
        .await
        .map_err(|_| "accountTaskFailed")?
}
#[tauri::command]
pub(crate) async fn import_current_codex_account(
    app: tauri::AppHandle,
    service: tauri::State<'_, Arc<AccountService>>,
) -> Result<String, String> {
    let service = service.inner().clone();
    let result = tauri::async_runtime::spawn_blocking(move || service.import_current())
        .await
        .map_err(|_| "accountTaskFailed")??;
    changed(&app);
    Ok(result)
}
#[tauri::command]
pub(crate) async fn add_codex_api_key(
    app: tauri::AppHandle,
    service: tauri::State<'_, Arc<AccountService>>,
    name: String,
    api_key: String,
    base_url: String,
    profile_name: Option<String>,
) -> Result<String, String> {
    let service = service.inner().clone();
    let id = tauri::async_runtime::spawn_blocking(move || {
        service.add_api_key(
            &name,
            &api_key,
            &base_url,
            profile_name.as_deref().unwrap_or_default(),
        )
    })
    .await
    .map_err(|_| "accountTaskFailed")??;
    changed(&app);
    Ok(id)
}
#[tauri::command]
pub(crate) async fn fetch_codex_account_status(
    service: tauri::State<'_, Arc<AccountService>>,
    account_id: String,
    reuse_recent: Option<bool>,
) -> Result<AccountStatus, String> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        if reuse_recent.unwrap_or(false) {
            service.fetch_status_since(&account_id, Some(recent_status_cutoff()))
        } else {
            service.fetch_status(&account_id)
        }
    })
    .await
    .map_err(|_| "accountTaskFailed")?
}
#[tauri::command]
pub(crate) async fn switch_codex_account(
    app: tauri::AppHandle,
    service: tauri::State<'_, Arc<AccountService>>,
    local_quota: tauri::State<'_, Arc<crate::local_quota::LocalQuota>>,
    account_id: String,
    expected_auth_context: String,
) -> Result<SwitchResult, String> {
    let service = service.inner().clone();
    let local_quota = local_quota.inner().clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let result = service.switch(&account_id, &expected_auth_context);
        local_quota.auth_changed();
        result
    })
    .await
    .map_err(|_| "accountTaskFailed")??;
    changed(&app);
    Ok(result)
}
#[tauri::command]
pub(crate) async fn remove_codex_account(
    app: tauri::AppHandle,
    service: tauri::State<'_, Arc<AccountService>>,
    account_id: String,
) -> Result<(), String> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || service.remove(&account_id))
        .await
        .map_err(|_| "accountTaskFailed")??;
    changed(&app);
    Ok(())
}

#[cfg(test)]
mod tests;

#[tauri::command]
pub(crate) async fn current_codex_auth_context() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        native::snapshot(&selected_codex_environment()).map(|s| s.context())
    })
    .await
    .map_err(|_| "accountTaskFailed")?
}
