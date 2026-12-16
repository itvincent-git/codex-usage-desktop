use serde::{Deserialize, Serialize};
use std::path::PathBuf;

// Keep the exact files for conflict checks, including absent vs. empty files.
#[derive(Clone, Deserialize, Serialize)]
pub(super) struct ConfigLayer {
    pub directory: PathBuf,
    pub config: Option<String>,
    pub requirements: Option<String>,
    pub managed: bool,
}

impl ConfigLayer {
    pub fn validate(&self) -> Result<toml::Table, String> {
        if self.managed {
            return Err("accountManagedUnsupported".into());
        }
        if let Some(text) = &self.requirements {
            let requirements: toml::Table =
                toml::from_str(text).map_err(|_| "accountRequirementsInvalid")?;
            for (key, value) in &requirements {
                if key == "cli_auth_credentials_store" && value.as_str() == Some("keyring") {
                    return Err("accountKeyringUnsupported".into());
                }
                if !supported_requirement(key, value) {
                    log::debug!(
                        "Unsupported Codex requirements file={:?} key={key:?}",
                        self.directory.join("requirements.toml")
                    );
                    return Err("accountManagedUnsupported".into());
                }
            }
        }
        validate_config(self.config.as_deref().unwrap_or_default())
    }
}

fn supported_requirement(key: &str, value: &toml::Value) -> bool {
    match key {
        "cli_auth_credentials_store" => value.as_str() == Some("file"),
        "allowed_approval_policies" | "allowed_sandbox_modes" => value
            .as_array()
            .is_some_and(|items| items.iter().all(toml::Value::is_str)),
        "model" | "model_reasoning_effort" => value.is_str(),
        "models" => value.as_table().is_some_and(|models| {
            models.iter().all(|(scope, settings)| {
                scope == "new_thread"
                    && settings.as_table().is_some_and(|fields| {
                        fields.iter().all(|(field, value)| {
                            matches!(field.as_str(), "model" | "model_reasoning_effort")
                                && value.is_str()
                        })
                    })
            })
        }),
        "features" => value.as_table().is_some_and(|features| {
            features.iter().all(|(feature, value)| {
                matches!(feature.as_str(), "hooks" | "unified_exec" | "pets") && value.is_bool()
            })
        }),
        _ => false,
    }
}

pub(super) fn validate_config(text: &str) -> Result<toml::Table, String> {
    let config: toml::Table = toml::from_str(text).map_err(|_| "accountConfigInvalid")?;
    if config
        .get("cli_auth_credentials_store")
        .and_then(toml::Value::as_str)
        == Some("keyring")
    {
        return Err("accountKeyringUnsupported".into());
    }
    fn check(table: &toml::Table, root: bool) -> bool {
        table.iter().all(|(key, value)| match key.as_str() {
            "cli_auth_credentials_store" => root && value.as_str() == Some("file"),
            "forced_login_method" => root && matches!(value.as_str(), Some("chatgpt" | "api")),
            "forced_chatgpt_workspace_id" => {
                root && (value.is_str()
                    || value
                        .as_array()
                        .is_some_and(|v| v.iter().all(toml::Value::is_str)))
            }
            "profile" | "auth_mode" | "chatgpt_base_url" => false,
            _ => value.as_table().is_none_or(|child| check(child, false)),
        })
    }
    if !check(&config, true) {
        return Err("accountBackendUnsupported".into());
    }
    Ok(config)
}
