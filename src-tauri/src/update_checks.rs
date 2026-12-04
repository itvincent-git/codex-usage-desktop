use crate::types::UpdateCheckResponse;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::async_runtime::{channel, Receiver, Sender};

const CHECK_INTERVAL: Duration = Duration::from_secs(24 * 60 * 60);
const RETRY_INTERVAL: Duration = Duration::from_secs(60 * 60);
type CheckResult = Result<UpdateCheckResponse, String>;

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct LegacyUpdateCheck {
    success_at_ms: Option<u64>,
    failure_at_ms: Option<u64>,
    result_json: Option<String>,
}

#[derive(Deserialize, Serialize)]
struct SavedCheck {
    app_version: String,
    next_check_at_ms: u64,
    result: Option<UpdateCheckResponse>,
}

struct Schedule {
    saved: SavedCheck,
    deadline: Instant,
}

impl Schedule {
    fn restore(saved: SavedCheck, now: Instant, now_ms: u64) -> Self {
        let delay = if saved.result.is_some() {
            CHECK_INTERVAL
        } else {
            RETRY_INTERVAL
        };
        let remaining = Duration::from_millis(saved.next_check_at_ms.saturating_sub(now_ms));
        Self {
            saved,
            deadline: now + remaining.min(delay),
        }
    }

    fn complete(&mut self, result: &CheckResult, now: Instant, now_ms: u64) {
        let delay = match result {
            Ok(info) => {
                self.saved.result = Some(info.clone());
                CHECK_INTERVAL
            }
            Err(_) => RETRY_INTERVAL,
        };
        self.deadline = now + delay;
        self.saved.next_check_at_ms = now_ms + delay.as_millis() as u64;
    }

    fn remaining(&self, now: Instant) -> Duration {
        self.deadline.saturating_duration_since(now)
    }
}

#[derive(Default)]
struct State {
    schedule: Option<Schedule>,
    manual_requests: Vec<Sender<CheckResult>>,
    stopped: bool,
}

pub(crate) struct UpdateChecks {
    path: PathBuf,
    version: String,
    state: Mutex<State>,
    changed: Condvar,
}

impl UpdateChecks {
    pub(crate) fn new(path: PathBuf, version: String) -> Self {
        let schedule = match fs::read(&path)
            .and_then(|bytes| serde_json::from_slice::<SavedCheck>(&bytes).map_err(io::Error::from))
        {
            Ok(mut saved) => {
                if saved.app_version != version {
                    saved.app_version.clone_from(&version);
                    saved.next_check_at_ms = 0;
                }
                normalize_result(saved.result.as_mut(), &version);
                Some(Schedule::restore(saved, Instant::now(), epoch_ms()))
            }
            Err(error) if error.kind() == io::ErrorKind::NotFound => None,
            Err(error) => {
                log::warn!("Failed to load update check state: {error}");
                None
            }
        };
        Self {
            path,
            version,
            state: Mutex::new(State {
                schedule,
                ..State::default()
            }),
            changed: Condvar::new(),
        }
    }

    pub(crate) fn initialize(&self, legacy: LegacyUpdateCheck) -> Option<UpdateCheckResponse> {
        let mut state = self.state.lock().unwrap();
        let schedule = state.schedule.get_or_insert_with(|| {
            let mut result = legacy
                .result_json
                .and_then(|json| serde_json::from_str(&json).ok());
            normalize_result(result.as_mut(), &self.version);
            let success_deadline = result
                .as_ref()
                .and(legacy.success_at_ms)
                .filter(|&time| time > 0)
                .map_or(0, |time| {
                    time.saturating_add(CHECK_INTERVAL.as_millis() as u64)
                });
            let failure_deadline = legacy
                .failure_at_ms
                .filter(|&time| time > 0)
                .map_or(0, |time| {
                    time.saturating_add(RETRY_INTERVAL.as_millis() as u64)
                });
            let saved = SavedCheck {
                app_version: self.version.clone(),
                next_check_at_ms: success_deadline.max(failure_deadline),
                result,
            };
            self.save(&saved);
            Schedule::restore(saved, Instant::now(), epoch_ms())
        });
        self.changed.notify_one();
        schedule.saved.result.clone()
    }

    pub(crate) fn request(&self) -> Receiver<CheckResult> {
        let (sender, receiver) = channel(1);
        let mut state = self.state.lock().unwrap();
        if !state.stopped {
            state.manual_requests.push(sender);
            self.changed.notify_one();
        }
        receiver
    }

    pub(crate) fn stop(&self) {
        let mut state = self.state.lock().unwrap();
        state.stopped = true;
        state.manual_requests.clear();
        self.changed.notify_one();
    }

    pub(crate) fn run(
        &self,
        mut check: impl FnMut(Option<String>) -> CheckResult,
        mut publish: impl FnMut(&UpdateCheckResponse),
    ) {
        loop {
            let (cached, manual) = {
                let mut state = self.state.lock().unwrap();
                loop {
                    if state.stopped {
                        return;
                    }
                    if let Some(schedule) = &state.schedule {
                        let manual = !state.manual_requests.is_empty();
                        let wait = schedule.remaining(Instant::now());
                        if manual || wait.is_zero() {
                            break (schedule.saved.result.clone(), manual);
                        }
                        state = self.changed.wait_timeout(state, wait).unwrap().0;
                    } else {
                        state = self.changed.wait(state).unwrap();
                    }
                }
            };

            let etag = if manual {
                None
            } else {
                cached.as_ref().and_then(|info| info.etag.clone())
            };
            let result = check(etag).map(|info| {
                cached
                    .filter(|cached| {
                        info.not_modified == Some(true)
                            && cached.latest_version == info.latest_version
                    })
                    .unwrap_or(info)
            });

            let mut state = self.state.lock().unwrap();
            if state.stopped {
                return;
            }
            let schedule = state.schedule.as_mut().unwrap();
            // Move the in-memory deadline before attempting any disk writes.
            schedule.complete(&result, Instant::now(), epoch_ms());
            self.save(&schedule.saved);
            let waiters = std::mem::take(&mut state.manual_requests);
            drop(state);
            match &result {
                Ok(info) => publish(info),
                Err(error) => log::warn!("Update check failed: {error}"),
            }
            for waiter in waiters {
                let _ = waiter.try_send(result.clone());
            }
        }
    }

    fn save(&self, state: &SavedCheck) {
        if let Err(error) = save(&self.path, state) {
            log::warn!("Failed to save update check state: {error}");
        }
    }
}

fn normalize_result(result: Option<&mut UpdateCheckResponse>, version: &str) {
    if let Some(result) = result {
        result.current_version = version.to_owned();
        result.has_update = crate::is_newer(version, &result.latest_version);
        if !result.has_update {
            result.etag = None;
        }
    }
}

fn epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn save(path: &Path, state: &SavedCheck) -> io::Result<()> {
    let bytes = serde_json::to_vec(state)?;
    let temporary = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    let result = fs::write(&temporary, bytes).and_then(|()| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(temporary);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::thread;

    fn info() -> UpdateCheckResponse {
        UpdateCheckResponse {
            current_version: "7.3.0".into(),
            latest_version: "8.1.0".into(),
            latest_tag: "app-v8.1.0".into(),
            has_update: true,
            release_name: None,
            release_notes: None,
            release_url: String::new(),
            etag: Some("release-etag".into()),
            not_modified: Some(false),
        }
    }

    #[test]
    fn success_and_failure_wait_until_their_exact_deadlines() {
        let now = Instant::now();
        let mut schedule = Schedule::restore(
            SavedCheck {
                app_version: "7.3.0".into(),
                next_check_at_ms: 0,
                result: None,
            },
            now,
            1,
        );
        assert!(schedule.remaining(now).is_zero());
        schedule.complete(&Ok(info()), now, 1);
        let before_boundary = now + CHECK_INTERVAL - Duration::from_millis(1);
        assert_eq!(
            schedule.remaining(before_boundary),
            Duration::from_millis(1)
        );
        let boundary = now + CHECK_INTERVAL;
        assert!(schedule.remaining(boundary).is_zero());

        let failure = Err("GitHub request failed after fetching the manifest".into());
        schedule.complete(&failure, boundary, 1 + CHECK_INTERVAL.as_millis() as u64);
        assert_eq!(schedule.saved.result, Some(info()));
        assert_eq!(schedule.remaining(boundary), RETRY_INTERVAL);
        assert!(!schedule
            .remaining(boundary + RETRY_INTERVAL - Duration::from_millis(1))
            .is_zero());
        assert!(schedule.remaining(boundary + RETRY_INTERVAL).is_zero());

        schedule.complete(&Ok(info()), boundary + RETRY_INTERVAL, 1);
        assert_eq!(
            schedule.remaining(boundary + RETRY_INTERVAL),
            CHECK_INTERVAL
        );
    }

    #[test]
    fn manual_requests_join_an_inflight_automatic_check_even_if_saving_fails() {
        for result in [Ok(info()), Err("GitHub connection failed".into())] {
            let path = std::env::temp_dir()
                .join(uuid::Uuid::new_v4().to_string())
                .join("update-check.json");
            let checks = UpdateChecks::new(path.clone(), "7.3.0".into());
            checks.initialize(LegacyUpdateCheck {
                success_at_ms: Some(epoch_ms() - CHECK_INTERVAL.as_millis() as u64),
                result_json: Some(serde_json::to_string(&info()).unwrap()),
                ..LegacyUpdateCheck::default()
            });
            let (started, wait_for_start) = mpsc::channel();
            thread::scope(|scope| {
                let (finish, wait_for_finish) = mpsc::channel();
                let expected = result.clone();
                let checks = &checks;
                let worker = scope.spawn(move || {
                    checks.run(
                        |etag| {
                            started.send(etag).unwrap();
                            wait_for_finish.recv().unwrap();
                            expected.clone()
                        },
                        |_| {},
                    );
                });
                assert_eq!(
                    wait_for_start
                        .recv_timeout(Duration::from_secs(5))
                        .unwrap()
                        .as_deref(),
                    Some("release-etag"),
                );
                let mut first = checks.request();
                let mut second = checks.request();
                let before_finish = Instant::now();
                finish.send(()).unwrap();
                let first_result = first.blocking_recv();
                let second_result = second.blocking_recv();
                let after_finish = Instant::now();
                checks.stop();
                worker.join().unwrap();

                assert_eq!(first_result, Some(result.clone()));
                assert_eq!(second_result, Some(result.clone()));
                let state = checks.state.lock().unwrap();
                let schedule = state.schedule.as_ref().unwrap();
                let delay = if result.is_ok() {
                    CHECK_INTERVAL
                } else {
                    RETRY_INTERVAL
                };
                assert!(schedule.deadline >= before_finish + delay);
                assert!(schedule.deadline <= after_finish + delay);
                assert_eq!(schedule.saved.result, Some(info()));
                assert!(!path.exists());
                assert!(wait_for_start.try_recv().is_err());
            });
        }
    }

    #[test]
    fn restart_restores_the_legacy_check_deadline_and_rechecks_after_an_upgrade() {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let path = dir.join("update-check.json");
        let checks = UpdateChecks::new(path.clone(), "7.3.0".into());
        let success_at_ms = epoch_ms() - CHECK_INTERVAL.as_millis() as u64;
        let failure_at_ms = epoch_ms();
        assert_eq!(
            checks.initialize(LegacyUpdateCheck {
                success_at_ms: Some(success_at_ms),
                failure_at_ms: Some(failure_at_ms),
                result_json: Some(serde_json::to_string(&info()).unwrap()),
            }),
            Some(info())
        );
        let reopened = UpdateChecks::new(path.clone(), "7.3.0".into());
        assert_eq!(
            reopened.initialize(LegacyUpdateCheck::default()),
            Some(info())
        );
        let state = reopened.state.lock().unwrap();
        let schedule = state.schedule.as_ref().unwrap();
        assert_eq!(
            schedule.saved.next_check_at_ms,
            failure_at_ms + RETRY_INTERVAL.as_millis() as u64
        );
        assert!(schedule.remaining(Instant::now()) <= RETRY_INTERVAL);
        assert!(!schedule.remaining(Instant::now()).is_zero());

        let upgraded = UpdateChecks::new(path, "8.1.0".into());
        let result = upgraded.initialize(LegacyUpdateCheck::default()).unwrap();
        assert_eq!(result.current_version, "8.1.0");
        assert!(!result.has_update);
        assert_eq!(result.etag, None);
        assert!(upgraded
            .state
            .lock()
            .unwrap()
            .schedule
            .as_ref()
            .unwrap()
            .remaining(Instant::now())
            .is_zero());
        fs::remove_dir_all(dir).unwrap();
    }
}
