use crate::{
    codex_accounts::{native, Identity},
    codex_environment::{selected_codex_environment, CodexRuntime},
    scanner::{extract_quota_snapshots, quota_rate_limits},
    session_file::{is_session_file, open_session_file},
    types::CodexLimitWindow,
};
use chrono::{DateTime, Utc};
use notify::{event::ModifyKind, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File, Metadata},
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{mpsc, Arc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime},
};
use tauri::Emitter;
use walkdir::WalkDir;

const BATCH_INTERVAL: Duration = Duration::from_millis(200);
const FALLBACK_INTERVAL: Duration = Duration::from_secs(1);
const LOG_DIRS: [&str; 2] = ["sessions", "archived_sessions"];
pub(crate) const UPDATED: &str = "codex-local-quota-updated";

#[derive(Clone, Deserialize, Serialize, PartialEq, Eq)]
struct Binding {
    home: PathBuf,
    identity: Identity,
}

#[derive(Clone, PartialEq, Eq)]
struct Scope {
    binding: Binding,
    since: DateTime<Utc>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Observation {
    window: CodexLimitWindow,
    observed_at: DateTime<Utc>,
    membership_level: Option<String>,
}

#[derive(Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LocalQuotaSnapshot {
    enabled: bool,
    session: Option<Observation>,
    weekly: Option<Observation>,
}

impl LocalQuotaSnapshot {
    fn merge(&mut self, newer: Self) -> bool {
        let mut changed = false;
        for (saved, sample) in [
            (&mut self.session, newer.session),
            (&mut self.weekly, newer.weekly),
        ] {
            if let Some(sample) = sample.filter(|sample| {
                saved
                    .as_ref()
                    .is_none_or(|previous| sample.observed_at > previous.observed_at)
            }) {
                *saved = Some(sample);
                changed = true;
            }
        }
        changed
    }
}

#[derive(Default)]
struct State {
    binding: Option<Binding>,
    scope: Option<Scope>,
    quota: LocalQuotaSnapshot,
}

pub(crate) struct LocalQuota {
    path: PathBuf,
    state: Mutex<State>,
}

impl LocalQuota {
    pub fn new(path: PathBuf) -> Self {
        let binding = match crate::codex_accounts::storage::read(&path) {
            Ok(binding) => binding,
            Err(error) => {
                log::warn!("Could not load the local quota binding: {error}");
                None
            }
        };
        Self {
            path,
            state: Mutex::new(State {
                binding,
                ..State::default()
            }),
        }
    }

    pub fn snapshot(&self, home: &Path, identity: Option<&Identity>) -> LocalQuotaSnapshot {
        let state = self.state.lock().unwrap();
        if !state
            .binding
            .as_ref()
            .is_some_and(|binding| binding.home == home && identity == Some(&binding.identity))
        {
            return LocalQuotaSnapshot::default();
        }
        LocalQuotaSnapshot {
            enabled: true,
            ..state.quota.clone()
        }
    }

    pub fn is_active(&self) -> bool {
        self.state.lock().unwrap().scope.is_some()
    }

    pub fn home_changed(&self, home: &Path) {
        let mut state = self.state.lock().unwrap();
        if state
            .scope
            .as_ref()
            .is_some_and(|scope| scope.binding.home != home)
        {
            state.scope = None;
            state.quota = LocalQuotaSnapshot::default();
        }
    }

    fn configure(&self, enabled: bool, expected_auth_context: &str) -> Result<(), String> {
        let _guard = native::AUTH_OPERATION.lock().unwrap();
        let environment = selected_codex_environment();
        let snapshot = native::snapshot(&environment)?;
        if snapshot.context() != expected_auth_context {
            return Err("accountAuthConflict".into());
        }
        let binding = if enabled {
            let identity = crate::codex_accounts::snapshot_chatgpt_identity(&snapshot)?
                .ok_or("accountChatgptRequired")?;
            Some(Binding {
                home: environment.home,
                identity,
            })
        } else {
            None
        };
        let mut state = self.state.lock().unwrap();
        crate::codex_accounts::storage::save(&self.path, &binding)?;
        state.scope = binding.clone().map(|binding| Scope {
            binding,
            since: Utc::now(),
        });
        state.binding = binding;
        state.quota = LocalQuotaSnapshot::default();
        Ok(())
    }

    pub fn auth_changed(&self) {
        self.sync_scope();
    }

    fn sync_scope(&self) -> (Option<Scope>, bool) {
        let binding = self.state.lock().unwrap().binding.clone();
        let environment = selected_codex_environment();
        let identity = binding
            .as_ref()
            .filter(|binding| binding.home == environment.home)
            .and_then(|_| {
                let snapshot = native::snapshot(&environment).ok()?;
                crate::codex_accounts::snapshot_identity(&snapshot).ok()?
            });
        let mut state = self.state.lock().unwrap();
        if binding != state.binding {
            return (state.scope.clone(), false);
        }
        if let Some(binding) = binding.filter(|binding| {
            binding.home == environment.home && selected_codex_environment() == environment
        }) {
            if identity.as_ref() == Some(&binding.identity) {
                if state.scope.is_none() {
                    state.scope = Some(Scope {
                        binding,
                        since: Utc::now(),
                    });
                }
                return (state.scope.clone(), false);
            }
            if identity.is_some() {
                // This home has used a different account. Require a new opt-in before trusting it.
                if let Err(error) =
                    crate::codex_accounts::storage::save(&self.path, &Option::<Binding>::None)
                {
                    log::warn!("Could not clear the local quota binding: {error}");
                }
                state.binding = None;
            }
        }
        let changed = state.scope.take().is_some();
        state.quota = LocalQuotaSnapshot::default();
        (None, changed)
    }

    pub fn run(&self, app: tauri::AppHandle) {
        let mut logs: Option<Logs> = None;
        let mut last_check = None::<Instant>;
        loop {
            let scope = if last_check.is_none_or(|check| check.elapsed() >= FALLBACK_INTERVAL) {
                last_check = Some(Instant::now());
                let (scope, cleared) = self.sync_scope();
                if cleared {
                    let _ = app.emit(UPDATED, ());
                }
                scope
            } else {
                self.state.lock().unwrap().scope.clone()
            };
            let Some(scope) = scope else {
                logs = None;
                thread::sleep(BATCH_INTERVAL);
                continue;
            };
            if logs.as_ref().is_none_or(|logs| logs.scope != scope) {
                logs = Some(Logs::new(scope));
            }
            let logs = logs.as_mut().unwrap();
            let samples = logs.read_changes();
            if samples.session.is_none() && samples.weekly.is_none() {
                continue;
            }
            let (active, cleared) = self.sync_scope();
            let changed = active.as_ref() == Some(&logs.scope) && {
                let mut state = self.state.lock().unwrap();
                state.scope.as_ref() == active.as_ref() && state.quota.merge(samples)
            };
            if changed || cleared {
                let _ = app.emit(UPDATED, ());
            }
        }
    }
}

#[tauri::command]
pub(crate) async fn configure_local_quota(
    app: tauri::AppHandle,
    state: tauri::State<'_, Arc<LocalQuota>>,
    enabled: bool,
    expected_auth_context: String,
) -> Result<(), String> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || state.configure(enabled, &expected_auth_context))
        .await
        .map_err(|error| error.to_string())??;
    let _ = app.emit(UPDATED, ());
    Ok(())
}

#[derive(Debug, PartialEq, Eq)]
struct FileId {
    created: Option<SystemTime>,
    #[cfg(unix)]
    inode: (u64, u64),
}

impl FileId {
    fn new(metadata: &Metadata) -> Self {
        #[cfg(unix)]
        use std::os::unix::fs::MetadataExt;
        Self {
            created: metadata.created().ok(),
            #[cfg(unix)]
            inode: (metadata.dev(), metadata.ino()),
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
struct FileStamp {
    id: FileId,
    modified: Option<SystemTime>,
    len: u64,
}

impl FileStamp {
    fn new(metadata: &Metadata) -> Self {
        Self {
            id: FileId::new(metadata),
            modified: metadata.modified().ok(),
            len: metadata.len(),
        }
    }
}

#[derive(Default)]
struct Cursor {
    offset: u64,
    foreign: bool,
}

struct Logs {
    scope: Scope,
    home: PathBuf,
    events: mpsc::Receiver<notify::Result<notify::Event>>,
    watcher: Option<RecommendedWatcher>,
    roots: HashMap<PathBuf, FileId>,
    files: HashMap<PathBuf, (FileStamp, Cursor)>,
    retries: HashMap<PathBuf, u8>,
    last_metadata_check: Option<Instant>,
}

impl Logs {
    fn new(scope: Scope) -> Self {
        let (send, events) = mpsc::channel();
        // Windows cannot reliably subscribe to changes under a WSL network path.
        let watcher = match selected_codex_environment().runtime {
            CodexRuntime::Native => notify::recommended_watcher(send).ok(),
            CodexRuntime::Wsl { .. } => None,
        };
        let home =
            fs::canonicalize(&scope.binding.home).unwrap_or_else(|_| scope.binding.home.clone());
        Self {
            scope,
            home,
            events,
            watcher,
            roots: HashMap::new(),
            files: HashMap::new(),
            retries: HashMap::new(),
            last_metadata_check: None,
        }
    }

    fn read_changes(&mut self) -> LocalQuotaSnapshot {
        let mut paths = HashSet::new();
        for directory in LOG_DIRS {
            let root = self.home.join(directory);
            let id = fs::metadata(&root)
                .ok()
                .filter(Metadata::is_dir)
                .map(|m| FileId::new(&m));
            if self.roots.get(&root) == id.as_ref() {
                continue;
            }
            if self.roots.remove(&root).is_some() {
                if let Some(watcher) = self.watcher.as_mut() {
                    let _ = watcher.unwatch(&root);
                }
                self.files.retain(|path, _| !path.starts_with(&root));
            }
            if let Some(id) = id {
                if let Some(watcher) = self.watcher.as_mut() {
                    if let Err(error) = watcher.watch(&root, RecursiveMode::Recursive) {
                        log::warn!("Local quota watcher is falling back to checking file metadata: {error}");
                        self.watcher = None;
                    }
                }
                self.find_recent(&root, &mut paths);
                self.roots.insert(root, id);
            }
        }

        thread::sleep(BATCH_INTERVAL);
        for event in self.events.try_iter().take(1024) {
            match event {
                Ok(event) if event.need_rescan() => {
                    for root in self.roots.keys() {
                        self.find_recent(root, &mut paths);
                    }
                }
                Ok(event) if !event.kind.is_access() => {
                    for path in event.paths {
                        if !self.roots.keys().any(|root| path.starts_with(root)) {
                            continue;
                        }
                        if is_session_file(&path) {
                            if matches!(
                                event.kind,
                                EventKind::Create(_) | EventKind::Modify(ModifyKind::Name(_))
                            ) {
                                self.files.remove(&path);
                            }
                            paths.insert(path);
                        } else if (event.kind.is_create()
                            || event.kind.is_modify()
                            || event.kind.is_other())
                            && path.is_dir()
                        {
                            self.find_recent(&path, &mut paths);
                        } else if event.kind.is_remove() {
                            self.files.retain(|file, _| !file.starts_with(&path));
                        }
                    }
                }
                Ok(_) => {}
                Err(error) => {
                    log::warn!(
                        "Local quota watcher is falling back to checking file metadata: {error}"
                    );
                    self.watcher = None;
                    break;
                }
            }
        }

        // macOS can defer FSEvents until Codex closes its rollout file, even after
        // complete records are visible on disk. Check local metadata while it is open.
        if (cfg!(target_os = "macos") || self.watcher.is_none())
            && self
                .last_metadata_check
                .is_none_or(|last| last.elapsed() >= FALLBACK_INTERVAL)
        {
            for root in self.roots.keys() {
                self.find_recent(root, &mut paths);
            }
            if self.watcher.is_none() {
                self.files.retain(|path, _| path.is_file());
            }
            self.last_metadata_check = Some(Instant::now());
        }

        let mut jobs = std::mem::take(&mut self.retries);
        for path in paths {
            jobs.entry(path).or_insert(5);
        }
        let mut samples = LocalQuotaSnapshot::default();
        for (path, attempts) in jobs {
            match self.read_file(&path, attempts > 0) {
                Ok(latest) => {
                    samples.merge(latest);
                }
                Err(error) if error.kind() == io::ErrorKind::NotFound => {
                    self.files.remove(&path);
                }
                Err(_) if attempts > 0 => {
                    self.retries.insert(path, attempts - 1);
                }
                Err(_) => {}
            }
        }
        samples
    }

    fn find_recent(&self, directory: &Path, paths: &mut HashSet<PathBuf>) {
        for entry in WalkDir::new(directory).into_iter().filter_map(Result::ok) {
            if entry.file_type().is_file()
                && is_session_file(entry.path())
                && entry.metadata().ok().is_some_and(|metadata| {
                    metadata
                        .modified()
                        .ok()
                        .is_some_and(|modified| DateTime::<Utc>::from(modified) >= self.scope.since)
                        && self
                            .files
                            .get(entry.path())
                            .is_none_or(|(stamp, _)| *stamp != FileStamp::new(&metadata))
                })
            {
                paths.insert(entry.into_path());
            }
        }
    }

    fn read_file(&mut self, path: &Path, retry: bool) -> io::Result<LocalQuotaSnapshot> {
        let metadata = fs::symlink_metadata(path)?;
        if !metadata.is_file() {
            return Ok(LocalQuotaSnapshot::default());
        }
        let stamp = FileStamp::new(&metadata);
        let compressed = path.extension().is_some_and(|extension| extension == "zst");
        let mut cursor = Cursor::default();
        if let Some((previous, saved)) = self.files.get(path) {
            if previous == &stamp {
                return Ok(LocalQuotaSnapshot::default());
            }
            if !compressed && previous.id == stamp.id && stamp.len > previous.len {
                cursor = Cursor {
                    offset: saved.offset,
                    foreign: saved.foreign,
                };
            }
        }

        let result = if compressed {
            open_session_file(path)
                .and_then(|mut reader| self.read_records(&mut reader, &mut cursor, true))
                .and_then(|samples| {
                    if FileStamp::new(&fs::symlink_metadata(path)?) != stamp {
                        return Err(io::ErrorKind::Interrupted.into());
                    }
                    Ok(samples)
                })
        } else {
            let mut file = File::open(path)?;
            file.seek(SeekFrom::Start(cursor.offset))?;
            let remaining = stamp.len - cursor.offset;
            self.read_records(
                &mut BufReader::new(file.take(remaining)),
                &mut cursor,
                false,
            )
        };
        if result.is_ok() || (compressed && !retry) {
            self.files.insert(path.to_path_buf(), (stamp, cursor));
        }
        result
    }

    fn read_records(
        &self,
        reader: &mut dyn BufRead,
        cursor: &mut Cursor,
        compressed: bool,
    ) -> io::Result<LocalQuotaSnapshot> {
        let mut samples = LocalQuotaSnapshot::default();
        let mut line = Vec::new();
        let mut snapshots = Vec::with_capacity(2);
        loop {
            line.clear();
            let bytes = reader.read_until(b'\n', &mut line)?;
            if bytes == 0 || (!compressed && line.last() != Some(&b'\n')) {
                break;
            }
            cursor.offset += bytes as u64;
            let Ok(entry) = serde_json::from_slice::<Value>(&line) else {
                continue;
            };
            let payload = &entry["payload"];
            if entry["type"] == "session_meta" {
                let identity = &self.scope.binding.identity;
                cursor.foreign |= payload["creator_user_id"]
                    .as_str()
                    .is_some_and(|id| id != identity.user_id)
                    || payload["creator_account_id"]
                        .as_str()
                        .is_some_and(|id| id != identity.workspace_id)
                    || payload["model_provider"]
                        .as_str()
                        .is_some_and(|provider| provider != "openai");
            }
            if cursor.foreign || entry["type"] != "event_msg" || payload["type"] != "token_count" {
                continue;
            }
            let Some(limits) = quota_rate_limits(payload) else {
                continue;
            };
            if limits
                .get("limit_id")
                .or_else(|| limits.get("limitId"))
                .and_then(Value::as_str)
                .is_some_and(|id| id != "codex")
            {
                continue;
            }
            let Some(timestamp) = entry["timestamp"]
                .as_str()
                .and_then(|time| time.parse::<DateTime<Utc>>().ok())
                .filter(|time| *time >= self.scope.since && *time <= Utc::now())
            else {
                continue;
            };
            let membership_level = limits
                .get("plan_type")
                .or_else(|| limits.get("planType"))
                .and_then(Value::as_str)
                .map(str::to_owned);
            extract_quota_snapshots(limits, timestamp, &mut snapshots);
            for sample in snapshots.drain(..) {
                let used_percent = sample.used_percent.clamp(0.0, 100.0);
                let observation = Observation {
                    observed_at: sample.timestamp,
                    membership_level: membership_level.clone(),
                    window: CodexLimitWindow {
                        used_percent,
                        remaining_percent: 100.0 - used_percent,
                        window_minutes: Some(sample.window_minutes),
                        resets_at: sample.resets_at,
                    },
                };
                let window = if sample.window_minutes == 300 {
                    &mut samples.session
                } else {
                    &mut samples.weekly
                };
                if window
                    .as_ref()
                    .is_none_or(|previous| observation.observed_at > previous.observed_at)
                {
                    *window = Some(observation);
                }
            }
        }
        Ok(if cursor.foreign {
            LocalQuotaSnapshot::default()
        } else {
            samples
        })
    }
}
