use super::storage;
use crate::codex_environment::{CodexEnvironment, CodexRuntime};
use serde_json::Value;
use std::{fs, path::PathBuf};

// Protocol verified against openai/codex dbaead0106de82bd129a4f6f503d173ad5109f68:
// auth.lock (read/modify/write), then resolved auth.json.lock (commit).
pub(crate) static AUTH_OPERATION: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Clone)]
pub(crate) struct Snapshot {
    pub environment: CodexEnvironment,
    pub content: Option<String>,
    pub config: String,
    pub user_config: String,
    pub config_path: PathBuf,
    pub path: PathBuf,
}

impl Snapshot {
    pub fn context(&self) -> String {
        storage::fingerprint(
            serde_json::json!([
                self.environment.home,
                format!("{:?}", self.environment.runtime),
                self.path,
                self.config,
                self.config_path,
                self.user_config,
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
        read_config(environment).map(|_| ())
    }
}

fn read_config(environment: &CodexEnvironment) -> Result<String, String> {
    // Managed layers cannot safely be inferred from auth.json.
    check_managed_preferences()?;
    let system = system_directory()?;
    let config_paths = [
        environment.home.join("config.toml"),
        system.join("config.toml"),
    ];
    let requirement_paths = [
        environment.home.join("requirements.toml"),
        system.join("requirements.toml"),
    ];
    for path in [
        environment.home.join("managed_config.toml"),
        system.join("managed_config.toml"),
    ] {
        if path.try_exists().map_err(|_| "accountBackendUnsupported")? {
            return Err("accountBackendUnsupported".into());
        }
    }
    let mut config = String::new();
    for path in config_paths {
        let text = match fs::read_to_string(&path) {
            Ok(text) => text,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
            Err(_) => return Err("accountBackendUnsupported".into()),
        };
        validate_config(&text)?;
        config.push_str(&format!("{}:{text}\n", path.display()));
    }
    for path in requirement_paths {
        let text = match fs::read_to_string(&path) {
            Ok(text) => text,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
            Err(_) => return Err("accountBackendUnsupported".into()),
        };
        validate_requirements(&text)?;
        config.push_str(&format!("{}:{text}\n", path.display()));
    }
    Ok(config)
}

#[cfg(not(windows))]
fn system_directory() -> Result<PathBuf, String> {
    Ok(PathBuf::from("/etc/codex"))
}

#[cfg(windows)]
fn system_directory() -> Result<PathBuf, String> {
    super::windows::system_directory()
}

#[cfg(not(target_os = "macos"))]
fn check_managed_preferences() -> Result<(), String> {
    Ok(())
}

#[cfg(target_os = "macos")]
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
            return Err("accountBackendUnsupported".into());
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
            return Err("accountBackendUnsupported".into());
        }
    }
    Ok(())
}

pub(super) fn validate_config(text: &str) -> Result<(), String> {
    validate_document(text, false)
}

pub(super) fn validate_requirements(text: &str) -> Result<(), String> {
    validate_document(text, true)
}

fn validate_document(text: &str, requirements: bool) -> Result<(), String> {
    let config: toml::Value = toml::from_str(text).map_err(|_| "accountBackendUnsupported")?;
    fn check(value: &toml::Value, root: bool, requirements: bool) -> bool {
        let Some(table) = value.as_table() else {
            return true;
        };
        table.iter().all(|(key, value)| match key.as_str() {
            "cli_auth_credentials_store" => root && value.as_str() == Some("file"),
            "forced_login_method" => root && matches!(value.as_str(), Some("chatgpt" | "api")),
            // Workspace allowlists are checked against the target separately.
            "forced_chatgpt_workspace_id" => {
                root && (value.is_str()
                    || value
                        .as_array()
                        .is_some_and(|v| v.iter().all(toml::Value::is_str)))
            }
            "profile" | "auth_mode" | "chatgpt_base_url" => false,
            "model_provider" | "openai_base_url" | "allowed_auth_methods" if requirements => false,
            _ => check(value, false, requirements),
        })
    }
    if !check(&config, true, requirements) {
        return Err("accountBackendUnsupported".into());
    }
    Ok(())
}

pub(super) fn config_documents(snapshot: &Snapshot) -> Result<Vec<String>, String> {
    let documents: Vec<String> = if matches!(snapshot.environment.runtime, CodexRuntime::Wsl { .. })
    {
        serde_json::from_str(&snapshot.config).map_err(|_| "accountBackendUnsupported")?
    } else {
        let system = system_directory()?;
        let paths = [
            snapshot.environment.home.join("config.toml"),
            system.join("config.toml"),
            snapshot.environment.home.join("requirements.toml"),
            system.join("requirements.toml"),
        ];
        paths
            .into_iter()
            .map(|p| fs::read_to_string(p).unwrap_or_default())
            .collect()
    };
    Ok(documents)
}

pub(super) fn check_login(snapshot: &Snapshot, api_key: bool) -> Result<(), String> {
    for document in config_documents(snapshot)? {
        let config: toml::Value =
            toml::from_str(&document).map_err(|_| "accountBackendUnsupported")?;
        if config
            .get("forced_login_method")
            .and_then(toml::Value::as_str)
            .is_some_and(|method| method != if api_key { "api" } else { "chatgpt" })
            || api_key && config.get("forced_chatgpt_workspace_id").is_some()
        {
            return Err("accountBackendUnsupported".into());
        }
    }
    Ok(())
}

pub(super) fn check_workspace(snapshot: &Snapshot, account: &str) -> Result<(), String> {
    for document in config_documents(snapshot)? {
        let config: toml::Value =
            toml::from_str(&document).map_err(|_| "accountBackendUnsupported")?;
        if let Some(allowed) = config.get("forced_chatgpt_workspace_id") {
            let matches = allowed.as_str() == Some(account)
                || allowed
                    .as_array()
                    .is_some_and(|v| v.iter().any(|v| v.as_str() == Some(account)));
            if !matches {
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
        let config = response["config"]
            .as_str()
            .ok_or("accountBackendUnsupported")?
            .to_owned();
        for (index, doc) in
            serde_json::from_str::<Vec<String>>(&config)
                .map_err(|_| "accountBackendUnsupported")?
                .iter()
                .enumerate()
        {
            if index < 2 {
                validate_config(doc)?;
            } else {
                validate_requirements(doc)?;
            }
        }
        return Ok(Snapshot {
            environment: environment.clone(),
            content: response["content"].as_str().map(str::to_owned),
            user_config: response["userConfig"]
                .as_str()
                .ok_or("accountBackendUnsupported")?
                .to_owned(),
            config_path: PathBuf::from(
                response["configPath"]
                    .as_str()
                    .ok_or("accountBackendUnsupported")?,
            ),
            config,
            path: PathBuf::from(
                response["path"]
                    .as_str()
                    .ok_or("accountBackendUnsupported")?,
            ),
        });
    }
    let config = read_config(environment)?;
    let path = storage::auth_path(&environment.home)?;
    let content = match fs::read_to_string(&path) {
        Ok(s) => Some(s),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => return Err("codexAuthUnreadable".into()),
    };
    let config_path = environment.home.join("config.toml");
    let config_path = if fs::symlink_metadata(&config_path).is_ok() {
        fs::canonicalize(&config_path).map_err(|_| "accountAuthConflict")?
    } else {
        config_path
    };
    let user_config = match fs::read_to_string(&config_path) {
        Ok(s) => s,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
        Err(_) => return Err("accountBackendUnsupported".into()),
    };
    Ok(Snapshot {
        user_config,
        config_path,
        environment: environment.clone(),
        content,
        config,
        path,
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
