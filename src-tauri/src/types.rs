use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ModelUsage {
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_output_tokens: i64,
    pub total_tokens: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_fallback: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyUsageRow {
    pub date: String,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
    pub models: BTreeMap<String, ModelUsage>,
    pub projects: BTreeMap<String, ProjectUsage>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProjectUsage {
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_output_tokens: i64,
    pub total_tokens: i64,
    pub models: BTreeMap<String, ModelUsage>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewDailyRow {
    pub date: String,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
    pub five_hour_percent: Option<f64>,
    pub weekly_percent: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewTotals {
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
    pub avg_tokens_per_day: f64,
    pub avg_cost_per_day: f64,
    pub cache_hit_rate: f64,
    pub cost_per_million_tokens: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewModelRow {
    pub model: String,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
    pub pricing_status: PricingStatus,
    pub input_cost_per_million_tokens: Option<f64>,
    pub cached_input_cost_per_million_tokens: Option<f64>,
    pub output_cost_per_million_tokens: Option<f64>,
    pub effective_cost_per_million_tokens: Option<f64>,
    pub five_hour_quota: Option<ModelQuotaEstimate>,
    pub weekly_quota: Option<ModelQuotaEstimate>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelQuotaEstimate {
    pub percent: f64,
    pub lower_percent: f64,
    pub upper_percent: f64,
    pub percent_per_million_tokens: f64,
    pub lower_percent_per_million_tokens: f64,
    pub upper_percent_per_million_tokens: f64,
    pub sampled_tokens: i64,
    pub samples: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum PricingStatus {
    Priced,
    Free,
    Unavailable,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelPricingCatalogEntry {
    pub model: String,
    pub provider: String,
    pub pricing_status: PricingStatus,
    pub input_cost_per_million_tokens: Option<f64>,
    pub cached_input_cost_per_million_tokens: Option<f64>,
    pub output_cost_per_million_tokens: Option<f64>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ModelPricingCatalogResponse {
    pub is_limited: bool,
    pub models: Vec<ModelPricingCatalogEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewProjectRow {
    pub project: String,
    pub display_name: String,
    pub last_active_date: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_root: Option<String>,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectReference {
    pub path: String,
    pub display_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_root: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectAnalyticsModelRow {
    pub model: String,
    pub total_tokens: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectAnalyticsResponse {
    pub project: String,
    pub display_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub codex_project_root: Option<String>,
    pub range: String,
    pub start_date: String,
    pub end_date: String,
    pub timezone: String,
    pub summary: OverviewProjectRow,
    pub models: Vec<ProjectAnalyticsModelRow>,
    pub daily: Vec<OverviewDailyRow>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewResponse {
    pub range: String,
    pub days: i64,
    pub timezone: String,
    pub start_date: String,
    pub end_date: String,
    pub updated_at: Option<String>,
    pub daily: Vec<OverviewDailyRow>,
    pub totals: OverviewTotals,
    pub models: Vec<OverviewModelRow>,
    pub projects: Vec<OverviewProjectRow>,
    pub project_daily: BTreeMap<String, Vec<OverviewDailyRow>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyUsageRow {
    pub month: String,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
    pub five_hour_percent: Option<f64>,
    pub weekly_percent: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlyUsageResponse {
    pub timezone: String,
    pub start_month: String,
    pub end_month: String,
    pub updated_at: Option<String>,
    pub monthly: Vec<MonthlyUsageRow>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScanResponse {
    pub imported_days: usize,
    pub scanned_at: String,
    pub timezone: String,
    pub metrics: ScanMetrics,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ScanMetrics {
    pub total_ms: u128,
    pub pricing_ms: u128,
    pub parse_ms: u128,
    pub db_ms: u128,
    pub files_scanned: usize,
    pub files_parsed: usize,
    pub files_reused: usize,
    pub bytes_read: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResponse {
    pub path: String,
    pub format: String,
    pub range: String,
    pub exported_at: String,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodexLimitWindow {
    pub used_percent: f64,
    pub remaining_percent: f64,
    pub window_minutes: Option<i64>,
    pub resets_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodexResetCredit {
    pub id: String,
    pub expires_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodexCredits {
    #[serde(alias = "has_credits")]
    pub has_credits: bool,
    pub unlimited: bool,
    pub balance: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodexLimitsResponse {
    pub session: Option<CodexLimitWindow>,
    pub weekly: Option<CodexLimitWindow>,
    pub credits: Option<CodexCredits>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    #[serde(default)]
    pub credits_is_mock: bool,
    pub reset_credits_available_count: Option<i64>,
    pub reset_credits: Option<Vec<CodexResetCredit>>,
    pub updated_at: String,
    pub source: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub quota_observed_at: Option<chrono::DateTime<chrono::Utc>>,
    pub account: Option<String>,
    pub membership_level: Option<String>,
    pub workspace_name: Option<String>,
    pub subscription_expires_at: Option<String>,
    pub subscription_will_renew: Option<bool>,
    pub subscription_active: Option<bool>,
    pub auth_context: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodexWindowActivationResponse {
    pub status: CodexWindowActivationStatus,
    pub auth_context: Option<String>,
    pub limits: Option<CodexLimitsResponse>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum CodexWindowActivationStatus {
    Started,
    AlreadyActive,
    RecentlyRequested,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodexQuotaForecastResponse {
    pub updated_at: String,
    pub last_reset_at: Option<String>,
    pub has_official_signal: bool,
    pub latest_alert: Option<CodexForecastAlert>,
    pub recent_posts: Option<Vec<CodexForecastPost>>,
    pub evidence_posts: Option<Vec<CodexForecastPost>>,
    pub evidence_stale: bool,
    pub evidence_updated_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct CodexForecastPost {
    pub id: String,
    pub text: String,
    pub url: String,
    pub at: String,
    #[serde(default)]
    pub is_reply: bool,
    #[serde(rename(deserialize = "in_reply_to_tweet_id", serialize = "replyToId"))]
    pub reply_to_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct CodexForecastAlert {
    pub id: Option<String>,
    pub kind: Option<String>,
    pub state: Option<String>,
    pub pending: Option<String>,
    pub source_at: Option<String>,
    pub summary: Option<String>,
    pub localized_summary: Option<String>,
    pub url: Option<String>,
    pub score: Option<i64>,
    pub window: Option<CodexForecastWindow>,
    pub observed_at: Option<String>,
    pub confirmed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all(serialize = "camelCase", deserialize = "snake_case"))]
pub struct CodexForecastWindow {
    pub label: Option<String>,
    pub start_at: Option<String>,
    pub end_at: Option<String>,
    pub time_zone: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CodexResetSource {
    pub author: Option<String>,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CodexResetAnnouncement {
    pub id: String,
    #[serde(rename(deserialize = "reset_type", serialize = "resetType"))]
    pub reset_type: String,
    #[serde(rename(deserialize = "announced_at", serialize = "announcedAt"))]
    pub announced_at: String,
    pub text: String,
    pub source: CodexResetSource,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UsageRefreshResponse {
    pub window_hidden: bool,
    pub scan: ScanResponse,
    pub limits: Option<CodexLimitsResponse>,
    pub limits_error: Option<String>,
    pub limits_skipped: bool,
    pub refreshed_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResponse {
    pub has_update: bool,
    pub current_version: String,
    pub latest_version: String,
    pub latest_tag: String,
    pub release_name: Option<String>,
    pub release_notes: Option<String>,
    pub release_url: String,
    pub etag: Option<String>,
    pub not_modified: Option<bool>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInstallResponse {
    pub version: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadProgress {
    pub downloaded: u64,
    pub total: Option<u64>,
    pub finished: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDailyUsageRow {
    pub date: String,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
    pub models: Vec<String>,
    pub projects: Vec<String>,
    pub quota_usage: Option<SessionQuotaUsage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionQuotaUsage {
    pub five_hour: Vec<SessionQuotaWindowUsage>,
    pub weekly: Vec<SessionQuotaWindowUsage>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionQuotaWindowUsage {
    pub window_minutes: i64,
    pub resets_at: Option<String>,
    pub observed_start_at: String,
    pub observed_end_at: String,
    pub observed_start_percent: f64,
    pub observed_end_percent: f64,
    pub observed_delta_percent: f64,
    pub below_resolution: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDetailRow {
    #[serde(default)]
    pub thread_id: Option<String>,
    pub path: String,
    pub session_id: String,
    pub thread_name: Option<String>,
    pub agent_session_id: Option<String>,
    pub parent_session_id: Option<String>,
    pub agent_depth: usize,
    pub agent_path: Option<String>,
    pub agent_nickname: Option<String>,
    pub agent_role: Option<String>,
    pub modified_at_ms: i64,
    pub size_bytes: i64,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
    pub models: Vec<String>,
    pub projects: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub project_references: Vec<ProjectReference>,
    pub turn_count: usize,
    pub daily_usage: Vec<SessionDailyUsageRow>,
    pub quota_usage: Option<SessionQuotaUsage>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSessionDay {
    pub date: String,
    pub session_count: usize,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSessionDaysResponse {
    pub start_date: String,
    pub end_date: String,
    pub timezone: String,
    pub total_sessions: usize,
    pub matching_sessions: usize,
    pub days: Vec<ProjectSessionDay>,
    pub next_before: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionReplaySummary {
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub duration_ms: Option<i64>,
    pub time_to_first_token_ms: Option<i64>,
    pub cwd: Option<String>,
    pub projects: Vec<String>,
    pub models: Vec<String>,
    pub cli_version: Option<String>,
    pub git: BTreeMap<String, String>,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_output_tokens: i64,
    pub total_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
    pub turn_count: usize,
    pub message_count: usize,
    pub tool_call_count: usize,
    pub patch_count: usize,
    pub error_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionReplayMessage {
    pub timestamp: Option<String>,
    pub kind: String,
    pub text: String,
    #[serde(default)]
    pub raw_jsonl_line_numbers: Vec<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionReplayToolCall {
    pub call_id: Option<String>,
    pub name: String,
    pub status: Option<String>,
    pub arguments: Option<String>,
    pub output: Option<String>,
    pub stderr: Option<String>,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub duration_ms: Option<i64>,
    pub is_error: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub command_executions: Vec<SessionReplayToolCall>,
    #[serde(default)]
    pub native_command: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionReplayPatchResult {
    pub call_id: Option<String>,
    pub success: Option<bool>,
    pub output: Option<String>,
    pub timestamp: Option<String>,
    pub is_error: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionReplayTokenEvent {
    pub timestamp: Option<String>,
    pub model: String,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_output_tokens: i64,
    pub total_tokens: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum SessionReplayItem {
    Message {
        timestamp: Option<String>,
        role: String,
        source: String,
        text: String,
        #[serde(default)]
        raw_jsonl_line_numbers: Vec<usize>,
    },
    Reasoning {
        timestamp: Option<String>,
        text: String,
        #[serde(default)]
        raw_jsonl_line_numbers: Vec<usize>,
    },
    ToolCall {
        #[serde(flatten)]
        tool: SessionReplayToolCall,
        #[serde(default)]
        raw_jsonl_line_numbers: Vec<usize>,
    },
    Patch {
        #[serde(flatten)]
        patch: SessionReplayPatchResult,
        #[serde(default)]
        raw_jsonl_line_numbers: Vec<usize>,
    },
    TokenUsage {
        #[serde(flatten)]
        usage: SessionReplayTokenEvent,
        #[serde(default)]
        raw_jsonl_line_numbers: Vec<usize>,
    },
    Error {
        timestamp: Option<String>,
        text: String,
        #[serde(default)]
        raw_jsonl_line_numbers: Vec<usize>,
    },
    Notice {
        timestamp: Option<String>,
        label: String,
        text: Option<String>,
        #[serde(default)]
        raw_jsonl_line_numbers: Vec<usize>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionReplayTurn {
    pub turn_id: String,
    pub started_at: Option<String>,
    pub completed_at: Option<String>,
    pub duration_ms: Option<i64>,
    pub system_messages: Vec<SessionReplayMessage>,
    pub user_messages: Vec<SessionReplayMessage>,
    pub assistant_messages: Vec<SessionReplayMessage>,
    pub reasoning_summaries: Vec<SessionReplayMessage>,
    pub tool_calls: Vec<SessionReplayToolCall>,
    pub patch_results: Vec<SessionReplayPatchResult>,
    pub token_events: Vec<SessionReplayTokenEvent>,
    pub errors: Vec<String>,
    pub items: Vec<SessionReplayItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionReplayAgent {
    pub path: String,
    pub session_id: String,
    pub parent_session_id: Option<String>,
    pub depth: usize,
    pub agent_path: String,
    pub nickname: Option<String>,
    pub role: Option<String>,
    pub thread_name: Option<String>,
    pub input_tokens: i64,
    pub cached_input_tokens: i64,
    pub output_tokens: i64,
    #[serde(rename = "costUSD")]
    pub cost_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SessionReplayDetail {
    pub path: String,
    pub session_id: String,
    pub thread_name: Option<String>,
    pub modified_at_ms: i64,
    pub size_bytes: i64,
    #[serde(skip)]
    pub raw_jsonl: String,
    pub agents: Vec<SessionReplayAgent>,
    pub summary: SessionReplaySummary,
    pub turns: Vec<SessionReplayTurn>,
}

#[cfg(test)]
mod tests {
    use super::SessionReplayItem;

    #[test]
    fn serializes_replay_item_fields_as_camel_case() {
        let item = SessionReplayItem::Message {
            timestamp: None,
            role: "user".to_string(),
            source: "user_message".to_string(),
            text: "Hello".to_string(),
            raw_jsonl_line_numbers: vec![3],
        };

        let value = serde_json::to_value(item).expect("replay item should serialize");

        assert_eq!(value["rawJsonlLineNumbers"], serde_json::json!([3]));
        assert!(value.get("raw_jsonl_line_numbers").is_none());
    }
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRescanResponse {
    pub scan: ScanResponse,
    pub session: SessionDetailRow,
    pub detail: SessionReplayDetail,
}
