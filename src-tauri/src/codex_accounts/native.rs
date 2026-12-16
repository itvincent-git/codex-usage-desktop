use super::{policy::ConfigLayer, storage};
use crate::codex_environment::{CodexEnvironment, CodexRuntime};
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
};

// Protocol verified against openai/codex dbaead0106de82bd129a4f6f503d173ad5109f68:
// auth.lock (read/modify/write), then resolved auth.json.lock (commit).
pub(crate) static AUTH_OPERATION: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Clone)]
pub(crate) struct Snapshot {
    pub environment: CodexEnvironment,
    pub content: Option<String>,
    config: [ConfigLayer; 2],
    pub(super) documents: [toml::Table; 2],
    pub config_path: PathBuf,
    pub path: PathBuf,
}

impl Snapshot {
    pub fn user_config(&self) -> &str {
        self.config[0].config.as_deref().unwrap_or_default()
    }

    pub fn checked_auth(&self) -> Result<crate::codex_auth::CodexAuth, String> {
        let content = self.content.as_deref().ok_or("chatgptLoginRequired")?;
        let auth = crate::codex_auth::parse_codex_auth(content)?;
        check_login(self, !auth.is_chatgpt)?;
        if auth.is_chatgpt {
            check_workspace(self, auth.account_id.as_deref().unwrap_or_default())?;
        }
        Ok(auth)
    }

    pub fn context(&self) -> String {
        storage::fingerprint(
            serde_json::json!([
                self.environment.home,
                format!("{:?}", self.environment.runtime),
                self.path,
                self.config,
                self.config_path,
                self.content
            ])
            .to_string()
            .as_bytes(),
        )
    }
    pub fn credential_hash(&self) -> String {
        storage::fingerprint(self.content.as_deref().unwrap_or("").as_bytes())
    }
}

pub(crate) fn check_backend(environment: &CodexEnvironment) -> Result<(), String> {
    if matches!(environment.runtime, CodexRuntime::Wsl { .. }) {
        snapshot(environment).map(|_| ())
    } else {
        validate_layers(&read_config(environment)?.0).map(|_| ())
    }
}

fn present(path: &Path) -> Result<bool, String> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(_) => Err("accountConfigUnreadable".into()),
    }
}

fn read_layer(directory: PathBuf) -> Result<ConfigLayer, String> {
    let read = |name: &str| {
        let path = directory.join(name);
        if !present(&path)? {
            return Ok(None);
        }
        fs::read_to_string(path)
            .map(Some)
            .map_err(|_| "accountConfigUnreadable".to_owned())
    };
    Ok(ConfigLayer {
        managed: present(&directory.join("managed_config.toml"))?,
        config: read("config.toml")?,
        requirements: read("requirements.toml")?,
        directory,
    })
}

fn read_config(environment: &CodexEnvironment) -> Result<([ConfigLayer; 2], PathBuf), String> {
    #[cfg(test)]
    let system = environment.home.join("test-system");
    #[cfg(not(test))]
    let system = system_directory()?;
    let path = environment.home.join("config.toml");
    let config_path = if present(&path)? {
        fs::canonicalize(path).map_err(|_| "accountConfigUnreadable")?
    } else {
        path
    };
    let config = [read_layer(environment.home.clone())?, read_layer(system)?];
    Ok((config, config_path))
}

#[cfg(all(not(test), not(windows)))]
fn system_directory() -> Result<PathBuf, String> {
    #[cfg(target_os = "macos")]
    check_managed_preferences()?;
    Ok(PathBuf::from("/etc/codex"))
}

#[cfg(all(not(test), windows))]
fn system_directory() -> Result<PathBuf, String> {
    super::windows::system_directory()
}

#[cfg(all(not(test), target_os = "macos"))]
fn check_managed_preferences() -> Result<(), String> {
    use std::ffi::c_void;
    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFStringCreateWithCString(
            allocator: *const c_void,
            text: *const std::ffi::c_char,
            encoding: u32,
        ) -> *const c_void;
        fn CFPreferencesAppValueIsForced(key: *const c_void, application: *const c_void) -> u8;
        fn CFRelease(value: *const c_void);
    }
    unsafe {
        let application =
            CFStringCreateWithCString(std::ptr::null(), c"com.openai.codex".as_ptr(), 0x08000100);
        if application.is_null() {
            return Err("accountManagedUnsupported".into());
        }
        let mut unsupported = false;
        for key in [c"config_toml_base64", c"requirements_toml_base64"] {
            let key = CFStringCreateWithCString(std::ptr::null(), key.as_ptr(), 0x08000100);
            if key.is_null() {
                unsupported = true;
                continue;
            }
            unsupported |= CFPreferencesAppValueIsForced(key, application) != 0;
            CFRelease(key);
        }
        CFRelease(application);
        if unsupported {
            return Err("accountManagedUnsupported".into());
        }
    }
    Ok(())
}

fn validate_layers(config: &[ConfigLayer; 2]) -> Result<[toml::Table; 2], String> {
    Ok([config[0].validate()?, config[1].validate()?])
}

pub(super) fn check_login(snapshot: &Snapshot, api_key: bool) -> Result<(), String> {
    for config in &snapshot.documents {
        if config
            .get("forced_login_method")
            .and_then(toml::Value::as_str)
            .is_some_and(|method| method != if api_key { "api" } else { "chatgpt" })
        {
            return Err("accountLoginRestricted".into());
        }
        if api_key && config.contains_key("forced_chatgpt_workspace_id") {
            return Err("accountWorkspaceRestricted".into());
        }
    }
    Ok(())
}

pub(super) fn check_workspace(snapshot: &Snapshot, account: &str) -> Result<(), String> {
    for config in &snapshot.documents {
        if let Some(allowed) = config.get("forced_chatgpt_workspace_id") {
            let matches = allowed.as_str() == Some(account)
                || allowed
                    .as_array()
                    .is_some_and(|v| v.iter().any(|v| v.as_str() == Some(account)));
            if account.is_empty() || !matches {
                return Err("accountWorkspaceRestricted".into());
            }
        }
    }
    Ok(())
}

pub(crate) fn snapshot(environment: &CodexEnvironment) -> Result<Snapshot, String> {
    if let CodexRuntime::Wsl { distribution } = &environment.runtime {
        let response = wsl_request(
            environment,
            distribution,
            serde_json::json!({"operation":"read"}),
        )?;
        return wsl_snapshot(environment, response);
    }
    let (config, config_path) = read_config(environment)?;
    let documents = validate_layers(&config)?;
    let path = storage::auth_path(&environment.home)?;
    let content = match fs::read_to_string(&path) {
        Ok(s) => Some(s),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => return Err("codexAuthUnreadable".into()),
    };
    Ok(Snapshot {
        config_path,
        environment: environment.clone(),
        content,
        config,
        documents,
        path,
    })
}

pub(super) fn wsl_snapshot(
    environment: &CodexEnvironment,
    response: Value,
) -> Result<Snapshot, String> {
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Response {
        config: [ConfigLayer; 2],
        config_path: PathBuf,
        path: PathBuf,
        content: Option<String>,
    }
    let response: Response =
        serde_json::from_value(response).map_err(|_| "accountConfigUnreadable")?;
    Ok(Snapshot {
        environment: environment.clone(),
        documents: validate_layers(&response.config)?,
        config: response.config,
        config_path: response.config_path,
        path: response.path,
        content: response.content,
    })
}

pub(super) fn commit(expected: &Snapshot, target: &str) -> Result<(), String> {
    commit_with_config(expected, target, None)
}

pub(super) fn commit_with_config(
    expected: &Snapshot,
    target: &str,
    config: Option<&str>,
) -> Result<(), String> {
    if let CodexRuntime::Wsl { distribution } = &expected.environment.runtime {
        wsl_request(
            &expected.environment,
            distribution,
            serde_json::json!({"operation":"commit", "expected":expected.content, "config":expected.config, "path":expected.path, "target":target, "targetConfig":config, "configPath":expected.config_path}),
        )?;
        return Ok(());
    }
    if !expected.environment.home.exists() {
        storage::private_directory(&expected.environment.home)?;
    }
    let _outer = storage::lock(&expected.environment.home.join("auth.lock"))?;
    let _inner = storage::lock(&expected.path.with_extension("json.lock"))?;
    let _config_lock = if config.is_some() {
        Some(storage::lock(
            &expected.config_path.with_extension("toml.lock"),
        )?)
    } else {
        None
    };
    if snapshot(&expected.environment)?.context() != expected.context() {
        return Err("accountAuthConflict".into());
    }
    storage::atomic_write(&expected.path, target.as_bytes())?;
    if let Some(config) = config {
        storage::atomic_write(&expected.config_path, config.as_bytes())?;
    }
    if config.is_some_and(|config| {
        fs::read_to_string(&expected.config_path).ok().as_deref() != Some(config)
    }) || fs::read_to_string(&expected.path).ok().as_deref() != Some(target)
    {
        return Err("accountAuthConflict".into());
    }
    Ok(())
}

fn wsl_request(
    environment: &CodexEnvironment,
    distribution: &str,
    mut request: Value,
) -> Result<Value, String> {
    use std::{
        io::Write,
        process::Stdio,
        time::{Duration, Instant},
    };
    let home = wsl_home(environment)?;
    request["home"] = home.into();
    request["system"] = "/etc/codex".into();
    let mut child = crate::background_process::command("wsl.exe")
        .args([
            "-d",
            distribution,
            "--",
            "python3",
            "-c",
            include_str!("wsl_auth.py"),
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "accountWslToolsRequired")?;
    let bytes = serde_json::to_vec(&request).map_err(|_| "accountStorageInvalid")?;
    let mut input = child.stdin.take().ok_or("accountWslToolsRequired")?;
    // Write concurrently: credential documents can exceed a pipe buffer.
    let writer = std::thread::spawn(move || input.write_all(&bytes));
    let mut output = child.stdout.take().ok_or("accountWslToolsRequired")?;
    let reader = std::thread::spawn(move || {
        use std::io::Read;
        let mut bytes = Vec::new();
        output.read_to_end(&mut bytes).map(|_| bytes)
    });
    let deadline = Instant::now() + Duration::from_secs(15);
    loop {
        if let Ok(Some(status)) = child.try_wait() {
            let _ = child.wait();
            let _ = writer.join();
            let bytes = reader
                .join()
                .ok()
                .and_then(Result::ok)
                .ok_or("accountWslToolsRequired")?;
            let result: Value =
                serde_json::from_slice(&bytes).map_err(|_| "accountWslToolsRequired")?;
            if !status.success() {
                return Err(result["error"]
                    .as_str()
                    .unwrap_or("accountWslToolsRequired")
                    .into());
            }
            return Ok(result);
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err("accountWslToolsRequired".into());
        }
        std::thread::sleep(Duration::from_millis(25));
    }
}

pub(crate) fn wsl_home(environment: &CodexEnvironment) -> Result<String, String> {
    let home = environment.home.to_string_lossy();
    home.strip_prefix(r"\\wsl$\")
        .or_else(|| home.strip_prefix(r"\\wsl.localhost\"))
        .and_then(|s| s.split_once('\\'))
        .map(|(_, s)| format!("/{}", s.replace('\\', "/")))
        .ok_or_else(|| "accountBackendUnsupported".into())
}
