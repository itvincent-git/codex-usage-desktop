use crate::{
    codex_accounts::{native, Identity},
    codex_environment::{selected_codex_environment, CodexRuntime},
    scanner::{extract_quota_snapshots, quota_rate_limits},
    session_file::{is_session_file, open_session_file, FileId},
    types::CodexLimitWindow,
};
use chrono::{DateTime, Utc};
use notify::{event::ModifyKind, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File, Metadata},
    io::{self, BufRead, BufReader, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{mpsc, Mutex},
    thread,
    time::{Duration, Instant, SystemTime},
};
use tauri::Emitter;
use walkdir::WalkDir;

const BATCH_INTERVAL: Duration = Duration::from_millis(200);
const FALLBACK_INTERVAL: Duration = Duration::from_secs(1);
const LOG_DIRS: [&str; 2] = ["sessions", "archived_sessions"];
pub(crate) const UPDATED: &str = "codex-local-quota-updated";

#[derive(Clone, PartialEq, Eq)]
struct Binding {
    home: PathBuf,
    identity: Option<Identity>,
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
    #[serde(skip)]
    source: PathBuf,
}

#[derive(Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LocalQuotaSnapshot {
    enabled: bool,
    scope_id: Option<DateTime<Utc>>,
    revision: u64,
    session: Option<Observation>,
    weekly: Option<Observation>,
}

impl LocalQuotaSnapshot {
    fn merge(&mut self, newer: Self, mut on_window_change: impl FnMut(&str, &Observation)) -> bool {
        let mut changed = false;
        for (label, saved, sample) in [
            ("5-hour", &mut self.session, newer.session),
            ("weekly", &mut self.weekly, newer.weekly),
        ] {
            if let Some(sample) = sample.filter(|sample| {
                saved
                    .as_ref()
                    .is_none_or(|previous| sample.observed_at > previous.observed_at)
            }) {
                if saved
                    .as_ref()
                    .is_none_or(|previous| previous.window != sample.window)
                {
                    on_window_change(label, &sample);
                }
                *saved = Some(sample);
                changed = true;
            }
        }
        changed
    }
}

#[derive(Default)]
struct State {
    scope: Option<Scope>,
    quota: LocalQuotaSnapshot,
    pending_sessions: HashSet<PathBuf>,
}

pub(crate) struct LocalQuota {
    state: Mutex<State>,
}

impl LocalQuota {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(State::default()),
        }
    }

    pub fn snapshot(&self, home: &Path, identity: Option<&Identity>) -> LocalQuotaSnapshot {
        let state = self.state.lock().unwrap();
        if !state.scope.as_ref().is_some_and(|scope| {
            identity.is_some()
                && scope.binding.home == home
                && identity == scope.binding.identity.as_ref()
        }) {
            return LocalQuotaSnapshot::default();
        }
        LocalQuotaSnapshot {
            enabled: true,
            ..state.quota.clone()
        }
    }

    pub fn is_active(&self) -> bool {
        self.state
            .lock()
            .unwrap()
            .scope
            .as_ref()
            .is_some_and(|scope| scope.binding.identity.is_some())
    }

    pub fn take_pending_sessions(&self) -> HashSet<PathBuf> {
        std::mem::take(&mut self.state.lock().unwrap().pending_sessions)
    }

    pub fn auth_changed(&self) {
        self.sync_scope();
    }

    fn sync_scope(&self) -> (Option<Scope>, bool) {
        let mut state = self.state.lock().unwrap();
        let environment = selected_codex_environment();
        let identity = native::snapshot(&environment)
            .ok()
            .and_then(|snapshot| {
                crate::codex_accounts::snapshot_chatgpt_identity(&snapshot)
                    .ok()
                    .flatten()
            })
            .filter(|_| selected_codex_environment() == environment);
        // Session logs are local even when there is no ChatGPT quota to observe.
        let binding = Binding {
            home: environment.home,
            identity,
        };

        if state.scope.as_ref().map(|scope| &scope.binding) == Some(&binding) {
            return (state.scope.clone(), false);
        }
        let changed = binding.identity.is_some()
            || state
                .scope
                .as_ref()
                .is_some_and(|scope| scope.binding.identity.is_some());
        if state
            .scope
            .as_ref()
            .is_some_and(|scope| scope.binding.home != binding.home)
        {
            state.pending_sessions.clear();
        }
        let since = Utc::now();
        state.quota = LocalQuotaSnapshot {
            scope_id: Some(since),
            enabled: binding.identity.is_some(),
            ..Default::default()
        };
        state.scope = Some(Scope { binding, since });
        (state.scope.clone(), changed)
    }

    pub fn run(&self, app: tauri::AppHandle) {
        let mut logs: Option<Logs> = None;
        let mut last_check = None::<Instant>;
        loop {
            let scope = if last_check.is_none_or(|check| check.elapsed() >= FALLBACK_INTERVAL) {
                last_check = Some(Instant::now());
                let (scope, binding_changed) = self.sync_scope();
                if binding_changed {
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
            let (samples, paths) = logs.read_changes();
            if !paths.is_empty() {
                let mut state = self.state.lock().unwrap();
                if state.scope.as_ref() == Some(&logs.scope) {
                    let notify = state.pending_sessions.is_empty();
                    state.pending_sessions.extend(paths);
                    drop(state);
                    if notify {
                        let _ = app.emit("session-logs-changed", ());
                    }
                }
            }
            if samples.session.is_none() && samples.weekly.is_none() {
                continue;
            }
            let (active, binding_changed) = self.sync_scope();
            if binding_changed {
                let _ = app.emit(UPDATED, ());
            }
            if active.as_ref() == Some(&logs.scope) {
                let mut state = self.state.lock().unwrap();
                if state.scope.as_ref() == active.as_ref()
                    && state.quota.merge(samples, |label, sample| {
                        let percent = sample.window.remaining_percent.round();
                        log::info!(
                            "{label} quota {percent}% left · {}",
                            sample.source.display()
                        );
                    })
                {
                    state.quota.revision += 1;
                    let snapshot = state.quota.clone();
                    drop(state);
                    let _ = app.emit_to("main", UPDATED, snapshot);
                }
            }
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
    verified: bool,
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
    polled: HashMap<PathBuf, FileStamp>,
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
            polled: HashMap::new(),
        }
    }

    fn read_changes(&mut self) -> (LocalQuotaSnapshot, Vec<PathBuf>) {
        let mut changed = Vec::new();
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
                self.polled.retain(|path, _| !path.starts_with(&root));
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
        let mut directories = HashSet::new();
        for event in self.events.try_iter().take(1024) {
            match event {
                Ok(event) if event.need_rescan() => {
                    directories.extend(self.roots.keys().cloned());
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
                            directories.insert(path);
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
            if self.watcher.is_some() {
                self.poll_changes(&mut paths, &mut directories);
            } else {
                directories.extend(self.roots.keys().cloned());
                self.files.retain(|path, _| path.is_file());
            }
            self.last_metadata_check = Some(Instant::now());
        }

        for directory in directories {
            self.find_recent(&directory, &mut paths);
        }

        let mut jobs = std::mem::take(&mut self.retries);
        for path in paths {
            jobs.entry(path).or_insert(5);
        }
        let mut samples = LocalQuotaSnapshot::default();
        for (path, attempts) in jobs {
            match self.read_file(&path, attempts > 0, &mut changed) {
                Ok(latest) => {
                    samples.merge(latest, |_, _| {});
                }
                Err(error) if error.kind() == io::ErrorKind::NotFound => {
                    self.files.remove(&path);
                    if let Ok(relative) = path.strip_prefix(&self.home) {
                        changed.push(self.scope.binding.home.join(relative));
                    }
                }
                Err(_) if attempts > 0 => {
                    self.retries.insert(path, attempts - 1);
                }
                Err(_) => {}
            }
        }
        (samples, changed)
    }

    // Directory timestamps detect new open files. Existing plain rollouts can
    // resume in any date folder, but cold compressed history needs no polling.
    fn poll_changes(&mut self, paths: &mut HashSet<PathBuf>, directories: &mut HashSet<PathBuf>) {
        self.polled.retain(|path, stamp| {
            let metadata = match fs::symlink_metadata(path) {
                Ok(metadata) => metadata,
                Err(error) if error.kind() == io::ErrorKind::NotFound => {
                    if is_session_file(path) {
                        paths.insert(path.clone());
                    }
                    return false;
                }
                Err(_) => return true,
            };
            let latest = FileStamp::new(&metadata);
            if *stamp != latest {
                *stamp = latest;
                if metadata.is_dir() {
                    directories.insert(path.clone());
                } else if metadata.is_file() {
                    paths.insert(path.clone());
                }
            }
            true
        });
    }

    fn find_recent(&mut self, directory: &Path, paths: &mut HashSet<PathBuf>) {
        let poll = cfg!(target_os = "macos") && self.watcher.is_some();
        for entry in WalkDir::new(directory).into_iter().filter_map(Result::ok) {
            let file = entry.file_type().is_file() && is_session_file(entry.path());
            if !file && !(poll && entry.file_type().is_dir()) {
                continue;
            }
            let Ok(metadata) = entry.metadata() else {
                continue;
            };
            let stamp = FileStamp::new(&metadata);
            if file
                && stamp
                    .modified
                    .is_some_and(|time| DateTime::<Utc>::from(time) >= self.scope.since)
                && self
                    .files
                    .get(entry.path())
                    .is_none_or(|(old, _)| *old != stamp)
            {
                paths.insert(entry.path().to_path_buf());
            }
            if poll && (!file || entry.path().extension().is_some_and(|ext| ext == "jsonl")) {
                self.polled.insert(entry.into_path(), stamp);
            }
        }
    }

    fn read_file(
        &mut self,
        path: &Path,
        retry: bool,
        changed: &mut Vec<PathBuf>,
    ) -> io::Result<LocalQuotaSnapshot> {
        let metadata = fs::symlink_metadata(path)?;
        if !metadata.is_file() {
            return Ok(LocalQuotaSnapshot::default());
        }
        let stamp = FileStamp::new(&metadata);
        if cfg!(target_os = "macos") && self.watcher.is_some() {
            self.polled
                .insert(path.to_path_buf(), FileStamp::new(&metadata));
        }
        let compressed = path.extension().is_some_and(|extension| extension == "zst");
        let mut cursor = Cursor::default();
        if let Some((previous, saved)) = self.files.get(path) {
            if previous == &stamp {
                return Ok(LocalQuotaSnapshot::default());
            }
            if !compressed && previous.id == stamp.id && stamp.len > previous.len {
                cursor = Cursor {
                    offset: saved.offset,
                    verified: saved.verified,
                };
            }
        }

        let source = path.strip_prefix(&self.home).unwrap_or(path);
        changed.push(self.scope.binding.home.join(source));
        if self.scope.binding.identity.is_none() {
            self.files.insert(path.to_path_buf(), (stamp, cursor));
            return Ok(LocalQuotaSnapshot::default());
        }
        let result = if compressed {
            open_session_file(path)
                .and_then(|mut reader| self.read_records(&mut reader, &mut cursor, true, source))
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
                source,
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
        source: &Path,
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
                let Some(identity) = &self.scope.binding.identity else {
                    continue;
                };
                cursor.verified = payload["creator_user_id"].as_str() == Some(&identity.user_id)
                    && payload["creator_account_id"].as_str() == Some(&identity.workspace_id)
                    && payload["model_provider"]
                        .as_str()
                        .is_none_or(|provider| provider == "openai");
            }
            if !cursor.verified || entry["type"] != "event_msg" || payload["type"] != "token_count"
            {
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
                let window = if sample.window_minutes == 300 {
                    &mut samples.session
                } else {
                    &mut samples.weekly
                };
                if window
                    .as_ref()
                    .is_none_or(|previous| sample.timestamp > previous.observed_at)
                {
                    let used_percent = sample.used_percent.clamp(0.0, 100.0);
                    *window = Some(Observation {
                        observed_at: sample.timestamp,
                        membership_level: membership_level.clone(),
                        window: CodexLimitWindow {
                            used_percent,
                            remaining_percent: 100.0 - used_percent,
                            window_minutes: Some(sample.window_minutes),
                            resets_at: sample.resets_at,
                        },
                        source: source.to_path_buf(),
                    });
                }
            }
        }
        Ok(if !cursor.verified {
            LocalQuotaSnapshot::default()
        } else {
            samples
        })
    }
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;

    #[test]
    fn polling_finds_resumed_and_new_rollouts_without_checking_cold_archives() {
        let home = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&home).unwrap();
        let plain = home.join("old.jsonl");
        let compressed = home.join("old.jsonl.zst");
        fs::write(&plain, "{}\n").unwrap();
        fs::write(&compressed, []).unwrap();
        let mut logs = Logs::new(Scope {
            binding: Binding {
                home: home.clone(),
                identity: None,
            },
            since: Utc::now(),
        });
        logs.find_recent(&home, &mut HashSet::new());
        assert!(logs.polled.contains_key(&plain));
        assert!(!logs.polled.contains_key(&compressed));
        fs::write(&plain, "{}\n{}\n").unwrap();
        let new_dir = home.join("today");
        fs::create_dir(&new_dir).unwrap();
        let new_file = new_dir.join("live.jsonl");
        fs::write(&new_file, "{}\n").unwrap();

        let mut paths = HashSet::new();
        let mut directories = HashSet::new();
        logs.poll_changes(&mut paths, &mut directories);
        assert!(paths.contains(&plain));
        assert!(directories.contains(&home));
        for directory in directories {
            logs.find_recent(&directory, &mut paths);
        }
        assert!(logs.polled.contains_key(&new_file));
        paths.clear();
        logs.poll_changes(&mut paths, &mut HashSet::new());
        assert!(paths.is_empty());
        fs::remove_dir_all(home).unwrap();
    }
}
