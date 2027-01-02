use std::{
    path::PathBuf,
    process::Stdio,
    time::{Duration, Instant},
};

const ENDPOINT: &str = "user/starred/itvincent-git/codex-usage-desktop";

fn gh_path() -> Option<PathBuf> {
    let path = std::env::var_os("PATH").unwrap_or_default();
    let dirs = std::env::split_paths(&path);
    #[cfg(target_os = "macos")]
    let dirs = dirs.chain(["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from));
    dirs.filter(|dir| dir.is_absolute())
        .map(|dir| dir.join(if cfg!(windows) { "gh.exe" } else { "gh" }))
        .find(|file| file.is_file())
}

fn parse_status(stdout: &[u8], success: bool, method: &str) -> &'static str {
    let text = String::from_utf8_lossy(stdout);
    let mut header = text.split_whitespace();
    if !header.next().is_some_and(|s| s.starts_with("HTTP/")) {
        return "unavailable";
    }
    match header.next() {
        Some("204") if success => "starred",
        // gh exits with a nonzero code for a 404.
        Some("404") if method == "GET" => "unstarred",
        _ => "unavailable",
    }
}

fn request(method: &str) -> Option<&'static str> {
    // Never run the user's gh in a WebDriver build.
    if cfg!(feature = "e2e") {
        let (header, success) = if method == "GET" {
            ("HTTP/2 404 Not Found", false)
        } else {
            ("HTTP/2 204 No Content", true)
        };
        return Some(parse_status(header.as_bytes(), success, method));
    }
    run_gh(
        crate::background_process::command(gh_path()?),
        method,
        Duration::from_secs(5),
    )
}

fn run_gh(
    mut command: std::process::Command,
    method: &str,
    timeout: Duration,
) -> Option<&'static str> {
    let mut child = command
        .args([
            "api",
            "--hostname",
            "github.com",
            "--include",
            "-X",
            method,
            ENDPOINT,
        ])
        .env("GH_PROMPT_DISABLED", "1")
        .env("GH_NO_UPDATE_NOTIFIER", "1")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => {
                let output = child.wait_with_output().ok()?;
                return Some(parse_status(
                    &output.stdout,
                    output.status.success(),
                    method,
                ));
            }
            Ok(None) if start.elapsed() < timeout => {
                std::thread::sleep(Duration::from_millis(50));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
}

async fn run(method: &'static str) -> &'static str {
    tauri::async_runtime::spawn_blocking(move || request(method))
        .await
        .ok()
        .flatten()
        .unwrap_or("unavailable")
}

#[tauri::command]
pub(crate) async fn get_github_star_status() -> &'static str {
    run("GET").await
}

#[tauri::command]
pub(crate) async fn star_github_repo() -> &'static str {
    run("PUT").await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(unix)]
    #[test]
    fn checks_cli_arguments_and_handles_timeouts() {
        let fake = |script: &str| {
            let mut command = std::process::Command::new("/bin/sh");
            command.args(["-c", script, "gh"]);
            command
        };
        let script = r#"
            test "$GH_PROMPT_DISABLED" = 1 || exit 2
            test "$*" = "api --hostname github.com --include -X $6 user/starred/itvincent-git/codex-usage-desktop" || exit 2
            case "$6" in
                GET) echo 'HTTP/2 404 Not Found'; exit 1 ;;
                PUT) echo 'HTTP/2 204 No Content' ;;
            esac
        "#;
        let timeout = Duration::from_secs(2);
        assert_eq!(run_gh(fake(script), "GET", timeout), Some("unstarred"));
        assert_eq!(run_gh(fake(script), "PUT", timeout), Some("starred"));
        assert_eq!(
            run_gh(fake("exec sleep 10"), "GET", Duration::from_millis(50)),
            None
        );
    }

    #[test]
    fn distinguishes_missing_star_from_failed_requests() {
        for method in ["GET", "PUT"] {
            assert_eq!(
                parse_status(b"HTTP/2.0 204 No Content\r\n", true, method),
                "starred"
            );
            for response in ["HTTP/2 401", "HTTP/2 403", "gh: 404", ""] {
                assert_eq!(
                    parse_status(response.as_bytes(), false, method),
                    "unavailable"
                );
            }
        }
        assert_eq!(
            parse_status(b"HTTP/1.1 404 Not Found", false, "GET"),
            "unstarred"
        );
        assert_eq!(
            parse_status(b"HTTP/1.1 404 Not Found", false, "PUT"),
            "unavailable"
        );
    }
}
