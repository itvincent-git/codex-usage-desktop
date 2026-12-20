use crate::{
    db::{
        query_session_hierarchy_records, query_session_rollup_record, SessionHierarchyRecord,
        SessionRollupRecord,
    },
    session_file::{open_session_file, read_update, LogCursor},
    types::{
        DailyUsageRow, ModelUsage, SessionDetailRow, SessionReplayAgent, SessionReplayDetail,
        SessionReplayItem, SessionReplayMessage, SessionReplayPatchResult, SessionReplaySummary,
        SessionReplayTokenEvent, SessionReplayToolCall, SessionReplayTurn,
    },
};
use chrono::{DateTime, Utc};
use rusqlite::Connection;
use serde_json::Value;
use std::{
    collections::{BTreeMap, BTreeSet},
    io::BufRead,
    path::Path,
    sync::Arc,
};

const LEGACY_FALLBACK_MODEL: &str = "gpt-5";
const UNGROUPED_TURN_ID: &str = "Ungrouped";

#[derive(Debug, Clone, Default)]
struct RawUsage {
    input_tokens: i64,
    cached_input_tokens: i64,
    output_tokens: i64,
    reasoning_output_tokens: i64,
    total_tokens: i64,
}

#[derive(Debug, Default)]
struct ReplayParseState {
    line_offsets: Vec<u64>,
    parsed_bytes: u64,
    previous_totals: Option<RawUsage>,
    current_model: Option<String>,
    current_project_path: Option<String>,
    current_turn_id: Option<String>,
    first_token_at: Option<DateTime<Utc>>,
    start_at: Option<DateTime<Utc>>,
    end_at: Option<DateTime<Utc>>,
    cli_version: Option<String>,
    cwd: Option<String>,
    git: BTreeMap<String, String>,
    system_messages: Vec<SessionReplayMessage>,
    turns: BTreeMap<String, Arc<SessionReplayTurn>>,
    turn_order: Vec<String>,
    pending_tools: BTreeMap<String, (String, String, Option<String>)>,
    tool_aliases: BTreeMap<String, String>,
    cell_tools: BTreeMap<String, (String, String)>,
    process_continuations: BTreeMap<String, ProcessContinuation>,
    process_exit_codes: BTreeMap<String, Vec<i64>>,
    active_exec_call_id: Option<String>,
    token_target_tool: Option<(String, String)>,
    command_executions: BTreeMap<String, (String, SessionReplayToolCall, Vec<usize>)>,
}

// Count replay groups while scanning, without retaining messages or tool output.
#[derive(Default)]
pub(crate) struct SessionTurnCounter {
    current: Option<String>,
    ids: std::collections::BTreeSet<String>,
}

impl SessionTurnCounter {
    pub(crate) fn ingest(&mut self, entry: &Value) {
        if let Some(id) = find_turn_id(entry) {
            self.current = Some(id);
        }
        let entry_type = entry["type"].as_str().unwrap_or("");
        if entry_type == "session_meta" {
            return;
        }
        let event = if matches!(entry_type, "event_msg" | "response_item") {
            &entry["payload"]
        } else {
            entry
        };
        if let Some(id) = find_turn_id(event) {
            self.current = Some(id);
        }
        let event_type = event["type"].as_str().unwrap_or(entry_type);
        // Token-only logs are recorded by the scanner after validating their usage.
        if event_type == "token_count" {
            return;
        }
        let has_message = (is_user_message(event_type, event)
            || is_assistant_message(event_type, event)
            || is_system_message(event_type, event)
            || is_reasoning_message(event_type))
            && extract_message_text(event).is_some();
        if entry_type == "turn_context"
            || matches!(
                event_type,
                "task_started"
                    | "task_complete"
                    | "task_completed"
                    | "context_compacted"
                    | "compacted"
            )
            || has_message
            || is_tool_call(event_type)
            || is_tool_output(event_type)
            || is_patch_event(event_type)
            || is_error_event(event_type, event)
            || (event_type == "item_completed"
                && matches!(
                    event.pointer("/item/type").and_then(Value::as_str),
                    Some("CommandExecution")
                )
                && string_field(&event["item"], "id").is_some())
            || (event_type == "item_completed"
                && event.pointer("/item/type").and_then(Value::as_str) == Some("Extension")
                && event.pointer("/item/kind").and_then(Value::as_str) == Some("clock.sleep"))
        {
            self.record_current();
        }
    }

    pub(crate) fn record_current(&mut self) {
        self.ids.insert(
            self.current
                .as_deref()
                .unwrap_or(UNGROUPED_TURN_ID)
                .to_string(),
        );
    }

    pub(crate) fn len(&self) -> usize {
        self.ids.len()
    }
}

#[cfg(test)]
pub fn fetch_session_detail(db: &Connection, path: &str) -> Result<SessionReplayDetail, String> {
    let record = query_session_rollup_record(db, path)?
        .ok_or_else(|| "Session file is not indexed".to_string())?;
    let raw_jsonl = crate::session_file::read_session_file(Path::new(&record.path))?;
    fetch_session_detail_with_raw(db, path, raw_jsonl)
}

pub(crate) fn fetch_session_detail_with_raw(
    db: &Connection,
    path: &str,
    raw_jsonl: String,
) -> Result<SessionReplayDetail, String> {
    let record = query_session_rollup_record(db, path)?
        .ok_or_else(|| "Session file is not indexed".to_string())?;
    let agents = build_agent_hierarchy(db, path)?;
    Ok(parse_session_detail_with_agents(record, raw_jsonl, agents))
}

#[cfg(test)]
fn parse_session_detail(record: SessionRollupRecord, raw_jsonl: String) -> SessionReplayDetail {
    parse_session_detail_with_agents(record, raw_jsonl, Vec::new())
}

fn parse_session_detail_with_agents(
    record: SessionRollupRecord,
    raw_jsonl: String,
    agents: Vec<SessionReplayAgent>,
) -> SessionReplayDetail {
    let mut state = ReplayParseState::default();
    state.append(&raw_jsonl);
    state.detail(record, raw_jsonl, agents, None).0
}

impl ReplayParseState {
    fn append(&mut self, raw: &str) {
        for line in raw.split_inclusive('\n') {
            self.line_offsets.push(self.parsed_bytes);
            self.parsed_bytes += line.len() as u64;
            if let Ok(entry) = serde_json::from_str::<Value>(line) {
                self.ingest(&entry, self.line_offsets.len());
            }
        }
    }

    // Share history between snapshots. Only turns modified by new records or
    // by native command reconciliation need a private copy.
    fn render_turns(&self) -> Vec<Arc<SessionReplayTurn>> {
        let mut state = ReplayParseState {
            turns: self.turns.clone(),
            turn_order: self.turn_order.clone(),
            system_messages: self.system_messages.clone(),
            command_executions: self.command_executions.clone(),
            ..Default::default()
        };
        state.materialize_command_executions();

        state
            .turn_order
            .iter()
            .filter_map(|id| state.turns.remove(id))
            .collect()
    }

    fn detail(
        &self,
        record: SessionRollupRecord,
        raw_jsonl: String,
        agents: Vec<SessionReplayAgent>,
        previous: Option<&[Arc<SessionReplayTurn>]>,
    ) -> (SessionReplayDetail, Option<Vec<Value>>) {
        let session_id = Path::new(&record.path)
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or(&record.path)
            .to_string();

        let turns = self.render_turns();
        let mut summary = build_summary(&record.rows, &turns, self);
        summary.turn_count = turns.len();
        summary.message_count = turns
            .iter()
            .map(|turn| {
                turn.user_messages.len()
                    + turn.assistant_messages.len()
                    + turn.reasoning_summaries.len()
            })
            .sum();
        summary.tool_call_count = turns.iter().map(|turn| turn.tool_calls.len()).sum();
        summary.patch_count = turns.iter().map(|turn| turn.patch_results.len()).sum();
        summary.error_count = turns.iter().map(|turn| turn.errors.len()).sum::<usize>()
            + turns
                .iter()
                .flat_map(|turn| turn.tool_calls.iter())
                .filter(|tool| tool.is_error)
                .count()
            + turns
                .iter()
                .flat_map(|turn| turn.patch_results.iter())
                .filter(|patch| patch.is_error)
                .count();

        let mut prefixes = previous.map(|_| Vec::with_capacity(turns.len()));
        let mut changed = Vec::new();
        for (index, turn) in turns.into_iter().enumerate() {
            let old = previous
                .and_then(|turns| turns.get(index))
                .filter(|old| old.turn_id == turn.turn_id);
            if old.is_some_and(|old| Arc::ptr_eq(old, &turn)) {
                prefixes.as_mut().unwrap().push(Value::Bool(true));
                continue;
            }
            let mut turn = Arc::unwrap_or_clone(turn);
            turn.duration_ms =
                duration_between(turn.started_at.as_deref(), turn.completed_at.as_deref());
            if let Some(prefixes) = &mut prefixes {
                prefixes.push(old.map_or(Value::Null, |old| trim_turn(old, &mut turn)));
            }
            changed.push(turn);
        }
        (
            SessionReplayDetail {
                path: record.path,
                session_id,
                thread_name: record.prompt_title.filter(|title| !title.is_empty()),
                modified_at_ms: record.modified_at_ms,
                size_bytes: record.size_bytes,
                raw_jsonl,
                agents,
                summary,
                turns: changed,
            },
            prefixes,
        )
    }
}

// Only the visible replay is kept. The revision ties a delta to the exact
// response the caller has, including when tabs switch or requests overlap.
#[derive(Default)]
pub struct LiveReplay {
    path: String,
    revision: u64,
    cursor: Option<LogCursor>,
    state: ReplayParseState,
    agents: Vec<SessionReplayAgent>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplayUpdate {
    #[serde(flatten)]
    pub detail: SessionReplayDetail,
    revision: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    prefixes: Option<Vec<serde_json::Value>>,
}

// Tools, mirrored messages and token records can update earlier entries.
// Keep each unchanged prefix and replace the remainder, even within a turn.
fn trim_prefix<T: PartialEq>(before: &[T], after: &mut Vec<T>) -> usize {
    let keep = before
        .iter()
        .zip(after.iter())
        .take_while(|(a, b)| a == b)
        .count();
    after.drain(..keep);
    keep
}

fn trim_turn(before: &SessionReplayTurn, after: &mut SessionReplayTurn) -> Value {
    serde_json::json!({
        "systemMessages": trim_prefix(&before.system_messages, &mut after.system_messages),
        "userMessages": trim_prefix(&before.user_messages, &mut after.user_messages),
        "assistantMessages": trim_prefix(&before.assistant_messages, &mut after.assistant_messages),
        "reasoningSummaries": trim_prefix(&before.reasoning_summaries, &mut after.reasoning_summaries),
        "toolCalls": trim_prefix(&before.tool_calls, &mut after.tool_calls),
        "patchResults": trim_prefix(&before.patch_results, &mut after.patch_results),
        "tokenEvents": trim_prefix(&before.token_events, &mut after.token_events),
        "errors": trim_prefix(&before.errors, &mut after.errors),
        "items": trim_prefix(&before.items, &mut after.items),
    })
}

impl LiveReplay {
    pub fn release(&mut self) {
        // Do not reuse a revision still held by a suspended tab.
        *self = Self {
            revision: self.revision,
            ..Self::default()
        };
    }

    pub fn line_offsets(&self, path: &str, lines: &[usize]) -> Option<Vec<u64>> {
        if self.path != path || self.cursor.is_none() {
            return None;
        }
        lines
            .iter()
            .map(|n| self.state.line_offsets.get(n.checked_sub(1)?).copied())
            .collect()
    }

    pub fn fetch(
        &mut self,
        db: &Connection,
        path: &str,
        since: Option<u64>,
    ) -> Result<ReplayUpdate, String> {
        let record = query_session_rollup_record(db, path)?
            .ok_or_else(|| "Session file is not indexed".to_string())?;
        let cursor = self
            .cursor
            .as_ref()
            .filter(|_| self.path == path && since == Some(self.revision));
        let (raw, appended, cursor) = read_update(Path::new(path), cursor)?;
        let before = if appended {
            Some(self.state.render_turns())
        } else {
            self.agents = build_agent_hierarchy(db, path)?;
            self.state = ReplayParseState::default();
            self.path = path.to_string();
            None
        };
        self.cursor = cursor;
        self.revision += 1;
        self.state.append(&raw);
        let (mut detail, prefixes) =
            self.state
                .detail(record, raw, self.agents.clone(), before.as_deref());
        if let Some(agent) = detail.agents.iter_mut().find(|a| a.path == path) {
            agent.input_tokens = detail.summary.input_tokens;
            agent.cached_input_tokens = detail.summary.cached_input_tokens;
            agent.output_tokens = detail.summary.output_tokens;
            agent.cost_usd = detail.summary.cost_usd;
        }
        if self.cursor.is_none() {
            self.state = ReplayParseState::default();
        }
        Ok(ReplayUpdate {
            detail,
            revision: self.revision,
            prefixes,
        })
    }
}

fn build_agent_hierarchy(
    db: &Connection,
    selected_path: &str,
) -> Result<Vec<SessionReplayAgent>, String> {
    let mut agents = load_session_agents(db)?;
    let Some(selected) = agents.iter().find(|agent| agent.path == selected_path) else {
        return Ok(Vec::new());
    };

    let parents = agents
        .iter()
        .map(|agent| (agent.session_id.clone(), agent.parent_session_id.clone()))
        .collect::<BTreeMap<_, _>>();
    let mut root_id = selected.session_id.clone();
    let mut visited = BTreeSet::new();
    while visited.insert(root_id.clone()) {
        let Some(Some(parent_id)) = parents.get(&root_id) else {
            break;
        };
        if !parents.contains_key(parent_id) {
            break;
        }
        root_id = parent_id.clone();
    }

    let mut related_ids = BTreeSet::from([root_id.clone()]);
    loop {
        let previous_len = related_ids.len();
        for agent in &agents {
            if agent
                .parent_session_id
                .as_ref()
                .is_some_and(|parent_id| related_ids.contains(parent_id))
            {
                related_ids.insert(agent.session_id.clone());
            }
        }
        if related_ids.len() == previous_len {
            break;
        }
    }
    agents.retain(|agent| related_ids.contains(&agent.session_id));
    let minimum_depth = agents.iter().map(|agent| agent.depth).min().unwrap_or(0);
    for agent in &mut agents {
        agent.depth = agent.depth.saturating_sub(minimum_depth);
    }
    agents.sort_by(|left, right| left.agent_path.split('/').cmp(right.agent_path.split('/')));

    fn visit_agent(
        session_id: &str,
        agents: &[SessionReplayAgent],
        visited: &mut BTreeSet<String>,
        ordered: &mut Vec<SessionReplayAgent>,
    ) {
        if !visited.insert(session_id.to_string()) {
            return;
        }
        if let Some(agent) = agents.iter().find(|agent| agent.session_id == session_id) {
            ordered.push(agent.clone());
        }
        for child in agents
            .iter()
            .filter(|agent| agent.parent_session_id.as_deref() == Some(session_id))
        {
            visit_agent(&child.session_id, agents, visited, ordered);
        }
    }

    let mut ordered = Vec::new();
    let mut ordered_ids = BTreeSet::new();
    visit_agent(&root_id, &agents, &mut ordered_ids, &mut ordered);
    for agent in &agents {
        visit_agent(&agent.session_id, &agents, &mut ordered_ids, &mut ordered);
    }
    Ok(ordered)
}

pub fn load_session_agents(db: &Connection) -> Result<Vec<SessionReplayAgent>, String> {
    // The project index already stores agent metadata for the indexed file version.
    // Reuse it instead of reopening every rollout when a single session is refreshed.
    let mut statement = db
        .prepare(
            "SELECT i.path, i.detail_json FROM project_session_index i
         JOIN session_file_rollups f ON f.path = i.path
         WHERE i.source_updated_at = f.updated_at",
        )
        .map_err(|error| error.to_string())?;
    let cached = statement
        .query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?
        .collect::<Result<BTreeMap<_, _>, _>>()
        .map_err(|error| error.to_string())?;
    Ok(query_session_hierarchy_records(db)?
        .into_iter()
        .filter_map(|record| {
            let session = cached
                .get(&record.path)
                .and_then(|json| serde_json::from_str::<SessionDetailRow>(json).ok());
            if let Some(session) = session {
                return Some(SessionReplayAgent {
                    path: record.path,
                    session_id: session.agent_session_id?,
                    parent_session_id: session.parent_session_id,
                    depth: session.agent_depth,
                    agent_path: session.agent_path.unwrap_or_else(|| "/root".into()),
                    nickname: session.agent_nickname,
                    role: session.agent_role,
                    thread_name: record.prompt_title.filter(|title| !title.is_empty()),
                    input_tokens: record.input_tokens,
                    cached_input_tokens: record.cached_input_tokens,
                    output_tokens: record.output_tokens,
                    cost_usd: record.cost_usd,
                });
            }
            read_session_agent(record)
        })
        .collect())
}

pub(crate) fn read_session_agent(record: SessionHierarchyRecord) -> Option<SessionReplayAgent> {
    let reader = open_session_file(Path::new(&record.path)).ok()?;
    for line in reader.lines().map_while(Result::ok) {
        let Ok(entry) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        if entry.get("type").and_then(Value::as_str) != Some("session_meta") {
            continue;
        }
        let payload = entry.get("payload")?;
        let session_id =
            string_field(payload, "id").or_else(|| string_field(payload, "session_id"))?;
        let spawn = payload.pointer("/source/subagent/thread_spawn");
        return Some(SessionReplayAgent {
            path: record.path,
            session_id,
            parent_session_id: spawn.and_then(|value| string_field(value, "parent_thread_id")),
            depth: spawn
                .and_then(|value| value.get("depth"))
                .and_then(Value::as_u64)
                .unwrap_or(0) as usize,
            agent_path: spawn
                .and_then(|value| string_field(value, "agent_path"))
                .unwrap_or_else(|| "/root".to_string()),
            nickname: spawn.and_then(|value| string_field(value, "agent_nickname")),
            role: spawn.and_then(|value| string_field(value, "agent_role")),
            thread_name: record.prompt_title.filter(|title| !title.is_empty()),
            input_tokens: record.input_tokens,
            cached_input_tokens: record.cached_input_tokens,
            output_tokens: record.output_tokens,
            cost_usd: record.cost_usd,
        });
    }
    None
}

impl ReplayParseState {
    fn ingest(&mut self, entry: &Value, line_number: usize) {
        let timestamp = entry
            .get("timestamp")
            .and_then(Value::as_str)
            .map(ToString::to_string);
        let parsed_time = timestamp
            .as_deref()
            .and_then(|value| DateTime::parse_from_rfc3339(value).ok())
            .map(|value| value.with_timezone(&Utc));
        if let Some(parsed_time) = parsed_time {
            self.start_at = Some(
                self.start_at
                    .map_or(parsed_time, |start| start.min(parsed_time)),
            );
            self.end_at = Some(self.end_at.map_or(parsed_time, |end| end.max(parsed_time)));
        }

        if let Some(turn_id) = find_turn_id(entry) {
            self.current_turn_id = Some(turn_id);
        }

        let entry_type = entry.get("type").and_then(Value::as_str).unwrap_or("");
        let payload = entry.get("payload").unwrap_or(&Value::Null);

        match entry_type {
            "session_meta" => {
                self.capture_meta(payload, timestamp, line_number);
                return;
            }
            "turn_context" => {
                self.capture_context(payload);
                let turn_id = self
                    .current_turn_id
                    .clone()
                    .unwrap_or_else(|| UNGROUPED_TURN_ID.to_string());
                let turn = self.turn_mut(&turn_id);
                if turn.started_at.is_none() {
                    turn.started_at = timestamp;
                }
                return;
            }
            _ => {}
        }

        let event = if matches!(entry_type, "event_msg" | "response_item") {
            payload
        } else {
            entry
        };
        let event_type = event
            .get("type")
            .and_then(Value::as_str)
            .unwrap_or(entry_type);
        if let Some(turn_id) = find_turn_id(event) {
            self.current_turn_id = Some(turn_id);
        }

        if event_type == "token_count" {
            self.ingest_token_event(event, timestamp, parsed_time, line_number);
            return;
        }

        let turn_id = self
            .current_turn_id
            .clone()
            .unwrap_or_else(|| UNGROUPED_TURN_ID.to_string());

        if event_type == "item_completed"
            && event.pointer("/item/type").and_then(Value::as_str) == Some("Extension")
            && event.pointer("/item/kind").and_then(Value::as_str) == Some("clock.sleep")
        {
            self.ingest_clock_sleep_completion(&turn_id, event, timestamp, line_number);
            return;
        }

        if event_type == "item_completed"
            && event.pointer("/item/type").and_then(Value::as_str) == Some("CommandExecution")
        {
            self.ingest_command_execution(&turn_id, event, timestamp.clone(), line_number);
            if let (None, Some(call_id), Some(exit_code)) = (
                event.pointer("/item/id").and_then(Value::as_str),
                self.active_exec_call_id.as_ref(),
                event.pointer("/item/exit_code").and_then(Value::as_i64),
            ) {
                self.process_exit_codes
                    .entry(call_id.clone())
                    .or_default()
                    .push(exit_code);
            }
            return;
        }

        match event_type {
            "task_started" => {
                let turn = self.turn_mut(&turn_id);
                turn.started_at = timestamp;
            }
            "task_complete" | "task_completed" => {
                let turn = self.turn_mut(&turn_id);
                turn.completed_at = timestamp;
            }
            _ if is_user_message(event_type, event) => {
                if let Some(text) = extract_message_text(event) {
                    let turn = self.turn_mut(&turn_id);
                    if push_unique_message(
                        &mut turn.user_messages,
                        SessionReplayMessage {
                            timestamp: timestamp.clone(),
                            kind: event_type.to_string(),
                            text: text.clone(),
                            raw_jsonl_line_numbers: vec![line_number],
                        },
                    ) {
                        turn.items.push(SessionReplayItem::Message {
                            timestamp,
                            role: "user".to_string(),
                            source: event_type.to_string(),
                            text,
                            raw_jsonl_line_numbers: vec![line_number],
                        });
                    } else {
                        append_message_raw_jsonl_line(turn, "user", &text, line_number);
                    }
                }
            }
            _ if is_assistant_message(event_type, event) => {
                if let Some(text) = extract_message_text(event) {
                    let turn = self.turn_mut(&turn_id);
                    if push_unique_message(
                        &mut turn.assistant_messages,
                        SessionReplayMessage {
                            timestamp: timestamp.clone(),
                            kind: event_type.to_string(),
                            text: text.clone(),
                            raw_jsonl_line_numbers: vec![line_number],
                        },
                    ) {
                        turn.items.push(SessionReplayItem::Message {
                            timestamp,
                            role: "assistant".to_string(),
                            source: event_type.to_string(),
                            text,
                            raw_jsonl_line_numbers: vec![line_number],
                        });
                    } else {
                        append_message_raw_jsonl_line(turn, "assistant", &text, line_number);
                    }
                }
            }
            _ if is_system_message(event_type, event) => {
                if let Some(text) = extract_message_text(event) {
                    let role = string_field(event, "role").unwrap_or_else(|| "system".to_string());
                    let turn = self.turn_mut(&turn_id);
                    if push_unique_message(
                        &mut turn.system_messages,
                        SessionReplayMessage {
                            timestamp: timestamp.clone(),
                            kind: event_type.to_string(),
                            text: text.clone(),
                            raw_jsonl_line_numbers: vec![line_number],
                        },
                    ) {
                        turn.items.push(SessionReplayItem::Message {
                            timestamp,
                            role,
                            source: event_type.to_string(),
                            text,
                            raw_jsonl_line_numbers: vec![line_number],
                        });
                    } else {
                        append_message_raw_jsonl_line(turn, &role, &text, line_number);
                    }
                }
            }
            _ if is_reasoning_message(event_type) => {
                if let Some(text) = extract_message_text(event) {
                    let turn = self.turn_mut(&turn_id);
                    if push_unique_message(
                        &mut turn.reasoning_summaries,
                        SessionReplayMessage {
                            timestamp: timestamp.clone(),
                            kind: event_type.to_string(),
                            text: text.clone(),
                            raw_jsonl_line_numbers: vec![line_number],
                        },
                    ) {
                        turn.items.push(SessionReplayItem::Reasoning {
                            timestamp,
                            text,
                            raw_jsonl_line_numbers: vec![line_number],
                        });
                    }
                }
            }
            _ if is_tool_call(event_type) => {
                let call_id = extract_call_id(event);
                let name = extract_tool_name(event).unwrap_or_else(|| event_type.to_string());
                let arguments = extract_tool_arguments(event);
                if let (Some(call_id), Some(continuation)) = (
                    call_id.as_ref(),
                    arguments
                        .as_deref()
                        .and_then(|arguments| extract_process_continuation(&name, arguments)),
                ) {
                    if let Some((target_turn_id, target_call_id)) =
                        self.cell_tools.get(&continuation.session_id).cloned()
                    {
                        if let Some((_, target_name, target_arguments)) =
                            self.pending_tools.get(&target_call_id).cloned()
                        {
                            self.pending_tools.insert(
                                call_id.clone(),
                                (target_turn_id.clone(), target_name, target_arguments),
                            );
                            self.tool_aliases
                                .insert(call_id.clone(), target_call_id.clone());
                            self.process_continuations
                                .insert(call_id.clone(), continuation);
                            self.active_exec_call_id = Some(call_id.clone());
                            self.append_tool_raw_jsonl_line(
                                &target_turn_id,
                                &target_call_id,
                                line_number,
                            );
                            return;
                        }
                    }
                }
                if let Some(call_id) = &call_id {
                    self.pending_tools.insert(
                        call_id.clone(),
                        (turn_id.clone(), name.clone(), arguments.clone()),
                    );
                    if is_exec_command_call(&name, arguments.as_deref()) {
                        self.active_exec_call_id = Some(call_id.clone());
                    }
                }
                let tool = SessionReplayToolCall {
                    call_id,
                    name,
                    status: None,
                    arguments,
                    output: None,
                    stderr: None,
                    started_at: timestamp,
                    completed_at: None,
                    duration_ms: None,
                    is_error: false,
                    command_executions: Vec::new(),
                    native_command: false,
                };
                let turn = self.turn_mut(&turn_id);
                turn.tool_calls.push(tool.clone());
                turn.items.push(SessionReplayItem::ToolCall {
                    tool,
                    raw_jsonl_line_numbers: vec![line_number],
                });
            }
            _ if is_tool_output(event_type) => {
                self.ingest_tool_output(&turn_id, event, timestamp, line_number);
            }
            _ if is_patch_event(event_type) => {
                self.ingest_patch_event(&turn_id, event, timestamp, line_number);
            }
            _ if is_error_event(event_type, event) => {
                let text = extract_error_text(event).unwrap_or_else(|| event_type.to_string());
                let turn = self.turn_mut(&turn_id);
                turn.errors.push(text.clone());
                turn.items.push(SessionReplayItem::Error {
                    timestamp,
                    text,
                    raw_jsonl_line_numbers: vec![line_number],
                });
            }
            "context_compacted" | "compacted" => {
                self.turn_mut(&turn_id)
                    .items
                    .push(SessionReplayItem::Notice {
                        timestamp,
                        label: "context_compacted".to_string(),
                        text: string_field(event, "message"),
                        raw_jsonl_line_numbers: vec![line_number],
                    })
            }
            _ => {}
        }
    }

    fn ingest_command_execution(
        &mut self,
        turn_id: &str,
        event: &Value,
        timestamp: Option<String>,
        line_number: usize,
    ) {
        let item = &event["item"];
        let Some(id) = string_field(item, "id") else {
            return;
        };
        let command = item["command"]
            .as_str()
            .map(ToString::to_string)
            .or_else(|| {
                let args = item["command"]
                    .as_array()?
                    .iter()
                    .map(Value::as_str)
                    .collect::<Option<Vec<_>>>()?;
                // Codex executes shell commands through a login-shell wrapper.
                Some(
                    if args.len() == 3
                        && matches!(args[1], "-lc" | "-c")
                        && matches!(args[0].rsplit('/').next(), Some("zsh" | "bash" | "sh"))
                    {
                        args[2].to_string()
                    } else {
                        args.join(" ")
                    },
                )
            });
        let Some(command) = command.filter(|command| !command.is_empty()) else {
            return;
        };
        let millis_timestamp = |key: &str| {
            event[key]
                .as_i64()
                .filter(|ms| *ms > 0)
                .and_then(DateTime::<Utc>::from_timestamp_millis)
                .map(|time| time.to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
        };
        let started_at = millis_timestamp("started_at_ms");
        let status = string_field(item, "status");
        let running = matches!(status.as_deref(), Some("in_progress" | "running"));
        let completed_at = if running {
            None
        } else {
            millis_timestamp("completed_at_ms").or(timestamp)
        };
        let workdir = string_field(item, "cwd").map(|cwd| {
            reqwest::Url::parse(&cwd)
                .ok()
                .and_then(|url| url.to_file_path().ok())
                .map(|path| path.to_string_lossy().into_owned())
                .unwrap_or(cwd)
        });
        let stdout = item["stdout"]
            .as_str()
            .or_else(|| item["aggregated_output"].as_str());
        let exit_code = item["exit_code"].as_i64();
        let process_id = item["process_id"]
            .as_str()
            .map(ToString::to_string)
            .or_else(|| item["process_id"].as_i64().map(|id| id.to_string()));
        let terminal = item["source"].as_str() == Some("unified_exec_interaction");
        let arguments = if terminal {
            serde_json::json!({"session_id": process_id, "chars": item["interaction_input"].as_str().unwrap_or("")})
        } else {
            serde_json::json!({"cmd": command, "workdir": workdir})
        };
        let tool = SessionReplayToolCall {
            call_id: Some(id.clone()),
            name: if terminal {
                "write_stdin"
            } else {
                "exec_command"
            }
            .to_string(),
            status: if running {
                Some("running".to_string())
            } else {
                status
            },
            arguments: Some(arguments.to_string()),
            output: Some(
                serde_json::json!({
                    "output": stdout, "stderr": item["stderr"], "exit_code": exit_code,
                    "session_id": process_id,
                })
                .to_string(),
            ),
            stderr: None,
            duration_ms: duration_between(started_at.as_deref(), completed_at.as_deref())
                .or_else(|| item["duration_ms"].as_i64())
                .or_else(|| {
                    item["duration"]["secs"].as_i64().map(|secs| {
                        secs * 1000 + item["duration"]["nanos"].as_i64().unwrap_or(0) / 1_000_000
                    })
                }),
            started_at,
            completed_at,
            is_error: exit_code.is_some_and(|code| code != 0)
                || matches!(item["status"].as_str(), Some("failed" | "declined")),
            command_executions: Vec::new(),
            native_command: true,
        };
        let (_, previous, lines) = self
            .command_executions
            .entry(id)
            .or_insert_with(|| (turn_id.to_string(), tool.clone(), Vec::new()));
        *previous = tool;
        lines.push(line_number);
    }

    fn materialize_command_executions(&mut self) {
        let mut executions = std::mem::take(&mut self.command_executions)
            .into_values()
            .collect::<Vec<_>>();
        executions.sort_by_key(|(_, tool, lines)| (tool.started_at.clone(), lines[0]));
        for (turn_id, execution, lines) in executions {
            let turn = self.turn_mut(&turn_id);
            let exact = turn
                .tool_calls
                .iter()
                .position(|tool| tool.call_id == execution.call_id);
            // Completion can arrive during another tool call. Only the command's recorded
            // start time can place it inside an outer exec; ambiguous records stay independent.
            let candidates = turn
                .tool_calls
                .iter()
                .enumerate()
                .filter(|(_, tool)| {
                    execution.name == "exec_command"
                        && tool.name.rsplit('.').next() == Some("exec")
                        && execution
                            .started_at
                            .as_deref()
                            .zip(tool.started_at.as_deref())
                            .zip(tool.completed_at.as_deref())
                            .and_then(|((start, from), to)| {
                                Some((
                                    DateTime::parse_from_rfc3339(start).ok()?,
                                    DateTime::parse_from_rfc3339(from).ok()?,
                                    DateTime::parse_from_rfc3339(to).ok()?,
                                ))
                            })
                            .is_some_and(|(start, from, to)| start >= from && start <= to)
                        && is_exec_command_call(&tool.name, tool.arguments.as_deref())
                })
                .map(|(index, _)| index)
                .collect::<Vec<_>>();
            let target = exact.or_else(|| (candidates.len() == 1).then(|| candidates[0]));
            if let Some(index) = target {
                let tool = &mut turn.tool_calls[index];
                if exact.is_some() {
                    tool.output = execution.output;
                    tool.stderr = execution.stderr;
                    if tool.status.as_deref() != Some("stopped") {
                        tool.status = execution.status;
                        tool.is_error = execution.is_error;
                    }
                    tool.started_at = execution.started_at.or(tool.started_at.take());
                    tool.completed_at = execution.completed_at;
                    tool.duration_ms = execution.duration_ms;
                } else {
                    tool.command_executions.push(execution);
                }
                if let Some(SessionReplayItem::ToolCall { tool: item_tool, raw_jsonl_line_numbers }) = turn.items.iter_mut()
                    .find(|item| matches!(item, SessionReplayItem::ToolCall { tool: item_tool, .. } if item_tool.call_id == tool.call_id))
                {
                    *item_tool = tool.clone();
                    raw_jsonl_line_numbers.extend(lines);
                    raw_jsonl_line_numbers.sort_unstable();
                    raw_jsonl_line_numbers.dedup();
                }
            } else {
                turn.tool_calls.push(execution.clone());
                let position = turn
                    .items
                    .iter()
                    .position(|item| {
                        let (SessionReplayItem::Message {
                            raw_jsonl_line_numbers,
                            ..
                        }
                        | SessionReplayItem::Reasoning {
                            raw_jsonl_line_numbers,
                            ..
                        }
                        | SessionReplayItem::ToolCall {
                            raw_jsonl_line_numbers,
                            ..
                        }
                        | SessionReplayItem::Patch {
                            raw_jsonl_line_numbers,
                            ..
                        }
                        | SessionReplayItem::TokenUsage {
                            raw_jsonl_line_numbers,
                            ..
                        }
                        | SessionReplayItem::Error {
                            raw_jsonl_line_numbers,
                            ..
                        }
                        | SessionReplayItem::Notice {
                            raw_jsonl_line_numbers,
                            ..
                        }) = item;
                        raw_jsonl_line_numbers
                            .first()
                            .is_some_and(|line| *line > lines[0])
                    })
                    .unwrap_or(turn.items.len());
                turn.items.insert(
                    position,
                    SessionReplayItem::ToolCall {
                        tool: execution,
                        raw_jsonl_line_numbers: lines,
                    },
                );
            }
        }
    }

    fn capture_meta(&mut self, payload: &Value, timestamp: Option<String>, line_number: usize) {
        if let Some(cwd) = string_field(payload, "cwd") {
            self.cwd = Some(cwd.clone());
            self.current_project_path = Some(cwd);
        }
        self.cli_version = string_field(payload, "cli_version")
            .or_else(|| string_field(payload, "cliVersion"))
            .or_else(|| string_field(payload, "version"))
            .or_else(|| self.cli_version.clone());

        if let Some(git) = payload.get("git").and_then(Value::as_object) {
            for (key, value) in git {
                if let Some(value) = value.as_str() {
                    self.git.insert(key.clone(), value.to_string());
                }
            }
        }

        if let Some(text) = extract_system_prompt_text(payload) {
            if !self
                .system_messages
                .iter()
                .any(|message| message.text == text)
            {
                self.system_messages.push(SessionReplayMessage {
                    timestamp,
                    kind: "base_instructions".to_string(),
                    text,
                    raw_jsonl_line_numbers: vec![line_number],
                });
            }
        }
    }

    fn capture_context(&mut self, payload: &Value) {
        if let Some(model) = extract_model(payload) {
            self.current_model = Some(model);
        }
        if let Some(project_path) = string_field(payload, "cwd") {
            self.current_project_path = Some(project_path);
        }
    }

    fn ingest_token_event(
        &mut self,
        payload: &Value,
        timestamp: Option<String>,
        parsed_time: Option<DateTime<Utc>>,
        line_number: usize,
    ) {
        let info = payload.get("info").unwrap_or(&Value::Null);
        let last_usage = normalize_raw_usage(info.get("last_token_usage"));
        let total_usage = normalize_raw_usage(info.get("total_token_usage"));
        let raw = last_usage.or_else(|| {
            total_usage
                .as_ref()
                .map(|current| subtract_raw_usage(current, self.previous_totals.as_ref()))
        });

        if let Some(total_usage) = total_usage {
            self.previous_totals = Some(total_usage);
        }

        let Some(raw) = raw else {
            return;
        };
        let usage = convert_to_delta(&raw);
        if usage.input_tokens == 0
            && usage.cached_input_tokens == 0
            && usage.output_tokens == 0
            && usage.reasoning_output_tokens == 0
        {
            return;
        }

        if let Some(parsed_time) = parsed_time {
            self.first_token_at = Some(
                self.first_token_at
                    .map_or(parsed_time, |first| first.min(parsed_time)),
            );
        }

        let model = extract_model(&merge_payload_info(payload, info))
            .or_else(|| self.current_model.clone())
            .unwrap_or_else(|| LEGACY_FALLBACK_MODEL.to_string());
        self.current_model = Some(model.clone());

        let turn_id = self
            .current_turn_id
            .clone()
            .unwrap_or_else(|| UNGROUPED_TURN_ID.to_string());
        let usage = SessionReplayTokenEvent {
            timestamp,
            model,
            input_tokens: usage.input_tokens,
            cached_input_tokens: usage.cached_input_tokens,
            output_tokens: usage.output_tokens,
            reasoning_output_tokens: usage.reasoning_output_tokens,
            total_tokens: usage.total_tokens,
        };
        let token_target = self.token_target_tool.take();
        let turn = self.turn_mut(&turn_id);
        turn.token_events.push(usage.clone());
        if let Some((_target_turn_id, target_call_id)) =
            token_target.filter(|(target_turn_id, _)| target_turn_id == &turn_id)
        {
            if let Some(tool_index) = turn.items.iter().position(|item| {
                matches!(item, SessionReplayItem::ToolCall { tool, .. } if tool.call_id.as_ref() == Some(&target_call_id))
            }) {
                let token_item = SessionReplayItem::TokenUsage {
                    usage,
                    raw_jsonl_line_numbers: vec![line_number],
                };
                if matches!(turn.items.get(tool_index + 1), Some(SessionReplayItem::TokenUsage { .. })) {
                    turn.items[tool_index + 1] = token_item;
                } else {
                    turn.items.insert(tool_index + 1, token_item);
                }
                return;
            }
        }
        turn.items.push(SessionReplayItem::TokenUsage {
            usage,
            raw_jsonl_line_numbers: vec![line_number],
        });
    }

    fn ingest_clock_sleep_completion(
        &mut self,
        fallback_turn_id: &str,
        event: &Value,
        timestamp: Option<String>,
        line_number: usize,
    ) {
        let item = &event["item"];
        let Some(call_id) = string_field(item, "id") else {
            return;
        };
        let arguments = item["durationMs"]
            .as_u64()
            .map(|duration| serde_json::json!({ "duration_ms": duration }).to_string());
        let (turn_id, _, _) = self
            .pending_tools
            .entry(call_id.clone())
            .or_insert_with(|| {
                (
                    fallback_turn_id.to_string(),
                    "clock.sleep".to_string(),
                    arguments.clone(),
                )
            })
            .clone();
        let millis_timestamp = |key: &str| {
            event[key]
                .as_i64()
                .and_then(DateTime::<Utc>::from_timestamp_millis)
                .map(|time| time.to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
        };
        let started_at = millis_timestamp("started_at_ms");
        let completed_at = millis_timestamp("completed_at_ms").or(timestamp);
        let turn = self.turn_mut(&turn_id);
        let index = turn
            .tool_calls
            .iter()
            .position(|tool| tool.call_id.as_ref() == Some(&call_id));
        let tool = if let Some(index) = index {
            &mut turn.tool_calls[index]
        } else {
            turn.tool_calls.push(SessionReplayToolCall {
                call_id: Some(call_id.clone()),
                name: "clock.sleep".to_string(),
                status: None,
                arguments: None,
                output: None,
                stderr: None,
                started_at: None,
                completed_at: None,
                duration_ms: None,
                is_error: false,
                command_executions: Vec::new(),
                native_command: false,
            });
            turn.tool_calls.last_mut().unwrap()
        };
        tool.name = "clock.sleep".to_string();
        if tool.arguments.is_none() {
            tool.arguments = arguments;
        }
        tool.started_at = started_at.or(tool.started_at.take());
        tool.completed_at = completed_at.or(tool.completed_at.take());
        if tool.output.is_none() {
            // Lifecycle completion does not tell us whether sleep was interrupted.
            tool.status = Some("completed".to_string());
        }
        tool.duration_ms =
            duration_between(tool.started_at.as_deref(), tool.completed_at.as_deref());
        let tool = tool.clone();
        if let Some(SessionReplayItem::ToolCall { tool: item_tool, raw_jsonl_line_numbers }) = turn.items.iter_mut()
            .find(|entry| matches!(entry, SessionReplayItem::ToolCall { tool, .. } if tool.call_id.as_ref() == Some(&call_id)))
        {
            *item_tool = tool;
            raw_jsonl_line_numbers.push(line_number);
        } else {
            turn.items.push(SessionReplayItem::ToolCall { tool, raw_jsonl_line_numbers: vec![line_number] });
        }
    }

    fn ingest_tool_output(
        &mut self,
        fallback_turn_id: &str,
        event: &Value,
        timestamp: Option<String>,
        line_number: usize,
    ) {
        let source_call_id = extract_call_id(event);
        let continuation = source_call_id
            .as_ref()
            .and_then(|call_id| self.process_continuations.remove(call_id));
        let call_id = source_call_id
            .as_ref()
            .and_then(|call_id| self.tool_aliases.get(call_id))
            .cloned()
            .or_else(|| source_call_id.clone());
        let (turn_id, name, arguments) = call_id
            .as_ref()
            .and_then(|call_id| {
                self.pending_tools
                    .get(call_id)
                    .or_else(|| {
                        source_call_id
                            .as_ref()
                            .and_then(|source_call_id| self.pending_tools.get(source_call_id))
                    })
                    .cloned()
            })
            .unwrap_or_else(|| {
                (
                    fallback_turn_id.to_string(),
                    extract_tool_name(event).unwrap_or_else(|| "tool".to_string()),
                    None,
                )
            });
        let output = extract_tool_output(event);
        let stderr = string_field(event, "stderr").or_else(|| {
            event
                .get("output")
                .and_then(|output| string_field(output, "stderr"))
        });
        let recorded_exit_codes = source_call_id
            .as_ref()
            .and_then(|call_id| self.process_exit_codes.remove(call_id))
            .unwrap_or_default();
        if source_call_id.as_ref() == self.active_exec_call_id.as_ref() {
            self.active_exec_call_id = None;
        }
        let authoritative_exit_code =
            (recorded_exit_codes.len() == 1).then(|| recorded_exit_codes[0]);
        let output_state = output
            .as_deref()
            .map(|output| parse_process_output(output, authoritative_exit_code))
            .unwrap_or_default();
        let is_batched_process_activity = name.rsplit('.').next() == Some("exec")
            && (output_state.process_result_count > 1
                || arguments.as_deref().is_some_and(is_orchestration_batch));
        let is_process_activity = !is_batched_process_activity
            && (continuation.is_some()
                || is_exec_command_call(&name, arguments.as_deref())
                || output_state.cell_id.is_some()
                || output_state.has_process_exit);
        let process_was_stopped = is_process_activity
            && (output_state.is_stopped
                || continuation.as_ref().is_some_and(|value| {
                    value.input.as_deref() == Some("\u{3}") && output_state.has_process_exit
                }));
        let status = if process_was_stopped {
            Some("stopped".to_string())
        } else if is_process_activity && output_state.is_error {
            Some("failed".to_string())
        } else if continuation.as_ref().is_some_and(|value| {
            value.kind == ProcessContinuationKind::WriteStdin && !output_state.has_process_exit
        }) {
            Some("running".to_string())
        } else if is_batched_process_activity {
            // Child process state must not replace the outer script's state.
            let text = output.as_deref().and_then(decode_tool_output_text);
            let text = text.as_deref().or(output.as_deref()).unwrap_or("");
            if text.starts_with("Script running with cell ID ") {
                Some("running".to_string())
            } else if text.starts_with("Script failed") {
                Some("failed".to_string())
            } else {
                string_field(event, "status").or_else(|| Some("completed".to_string()))
            }
        } else if output_state.is_running {
            Some("running".to_string())
        } else {
            string_field(event, "status").or_else(|| Some("completed".to_string()))
        };
        let is_error = !process_was_stopped
            && ((is_process_activity && output_state.is_error)
                || status
                    .as_deref()
                    .map(|status| {
                        !matches!(
                            status,
                            "success" | "ok" | "completed" | "running" | "stopped"
                        )
                    })
                    .unwrap_or(false)
                || stderr
                    .as_deref()
                    .map(|value| !value.trim().is_empty())
                    .unwrap_or(false));

        let turn = self.turn_mut(&turn_id);
        if let Some(call_id) = &call_id {
            if let Some(tool_index) = turn
                .tool_calls
                .iter()
                .position(|tool| tool.call_id.as_ref() == Some(call_id))
            {
                let tool = &mut turn.tool_calls[tool_index];
                let output = if is_process_activity {
                    merge_process_output(
                        continuation.as_ref().and_then(process_input_marker),
                        output_state.output,
                    )
                } else {
                    output
                };
                tool.output = merge_process_output(tool.output.take(), output);
                tool.stderr = stderr;
                tool.status = status.clone();
                tool.completed_at = if status.as_deref() == Some("running") {
                    None
                } else if tool.name == "clock.sleep" {
                    tool.completed_at.take().or(timestamp.clone())
                } else {
                    timestamp.clone()
                };
                tool.duration_ms = if is_process_activity {
                    duration_between(tool.started_at.as_deref(), timestamp.as_deref())
                        .or(output_state.duration_ms)
                } else {
                    output_state.duration_ms.or_else(|| {
                        duration_between(tool.started_at.as_deref(), tool.completed_at.as_deref())
                    })
                };
                tool.is_error = is_error;
                let registered_cell = output_state
                    .cell_id
                    .filter(|_| !is_batched_process_activity)
                    .zip(tool.call_id.clone())
                    .map(|(cell_id, call_id)| (cell_id, (turn_id.clone(), call_id)));
                if let Some(SessionReplayItem::ToolCall { tool: item_tool, raw_jsonl_line_numbers }) = turn
                    .items
                    .iter_mut()
                    .find(|item| matches!(item, SessionReplayItem::ToolCall { tool, .. } if tool.call_id.as_ref() == Some(call_id)))
                {
                    *item_tool = tool.clone();
                    raw_jsonl_line_numbers.push(line_number);
                }
                if let Some((cell_id, tool_ref)) = registered_cell {
                    self.cell_tools.insert(cell_id, tool_ref);
                }
                self.token_target_tool = Some((turn_id, call_id.clone()));
                return;
            }
        }

        if let Some(tool_index) = turn.tool_calls.iter().rposition(|tool| {
            tool.call_id.is_none() && tool.completed_at.is_none() && tool.name == name
        }) {
            let tool = &mut turn.tool_calls[tool_index];
            if tool.call_id.is_none() {
                tool.call_id = call_id;
            }
            tool.output = output;
            tool.stderr = stderr;
            tool.status = status;
            tool.completed_at = timestamp;
            tool.duration_ms =
                duration_between(tool.started_at.as_deref(), tool.completed_at.as_deref());
            tool.is_error = is_error;
            if let Some(SessionReplayItem::ToolCall { tool: item_tool, raw_jsonl_line_numbers }) = turn
                .items
                .iter_mut()
                .rev()
                .find(|item| matches!(item, SessionReplayItem::ToolCall { tool, .. } if tool.completed_at.is_none() && tool.name == name))
            {
                *item_tool = tool.clone();
                raw_jsonl_line_numbers.push(line_number);
            }
            return;
        }

        let tool = SessionReplayToolCall {
            call_id,
            name,
            status,
            arguments,
            output,
            stderr,
            started_at: None,
            completed_at: timestamp,
            duration_ms: None,
            is_error,
            command_executions: Vec::new(),
            native_command: false,
        };
        turn.tool_calls.push(tool.clone());
        turn.items.push(SessionReplayItem::ToolCall {
            tool,
            raw_jsonl_line_numbers: vec![line_number],
        });
    }

    fn ingest_patch_event(
        &mut self,
        fallback_turn_id: &str,
        event: &Value,
        timestamp: Option<String>,
        line_number: usize,
    ) {
        let success = event.get("success").and_then(Value::as_bool).or_else(|| {
            event
                .get("payload")
                .and_then(|payload| payload.get("success"))
                .and_then(Value::as_bool)
        });
        let output = extract_tool_output(event).or_else(|| extract_message_text(event));
        let is_error = success == Some(false);
        let patch = SessionReplayPatchResult {
            call_id: extract_call_id(event),
            success,
            output,
            timestamp,
            is_error,
        };
        let turn = self.turn_mut(fallback_turn_id);
        turn.patch_results.push(patch.clone());
        turn.items.push(SessionReplayItem::Patch {
            patch,
            raw_jsonl_line_numbers: vec![line_number],
        });
    }

    fn turn_mut(&mut self, turn_id: &str) -> &mut SessionReplayTurn {
        if !self.turns.contains_key(turn_id) {
            self.turn_order.push(turn_id.to_string());
            let mut turn = empty_turn(turn_id);
            turn.system_messages = self.system_messages.clone();
            turn.items
                .extend(
                    self.system_messages
                        .iter()
                        .map(|message| SessionReplayItem::Message {
                            timestamp: message.timestamp.clone(),
                            role: "system".to_string(),
                            source: message.kind.clone(),
                            text: message.text.clone(),
                            raw_jsonl_line_numbers: message.raw_jsonl_line_numbers.clone(),
                        }),
                );
            self.turns.insert(turn_id.to_string(), Arc::new(turn));
        }
        Arc::make_mut(self.turns.get_mut(turn_id).expect("turn exists"))
    }

    fn append_tool_raw_jsonl_line(&mut self, turn_id: &str, call_id: &str, line_number: usize) {
        let Some(turn) = self.turns.get_mut(turn_id).map(Arc::make_mut) else {
            return;
        };
        if let Some(SessionReplayItem::ToolCall {
            raw_jsonl_line_numbers,
            ..
        }) = turn
            .items
            .iter_mut()
            .find(|item| matches!(item, SessionReplayItem::ToolCall { tool, .. } if tool.call_id.as_deref() == Some(call_id)))
        {
            raw_jsonl_line_numbers.push(line_number);
        }
    }
}

fn empty_turn(turn_id: &str) -> SessionReplayTurn {
    SessionReplayTurn {
        turn_id: turn_id.to_string(),
        started_at: None,
        completed_at: None,
        duration_ms: None,
        system_messages: Vec::new(),
        user_messages: Vec::new(),
        assistant_messages: Vec::new(),
        reasoning_summaries: Vec::new(),
        tool_calls: Vec::new(),
        patch_results: Vec::new(),
        token_events: Vec::new(),
        errors: Vec::new(),
        items: Vec::new(),
    }
}

fn push_unique_message(
    messages: &mut Vec<SessionReplayMessage>,
    message: SessionReplayMessage,
) -> bool {
    let is_mirrored_rollout_event = messages.last().is_some_and(|existing| {
        existing.text == message.text
            && ((existing.kind == "message") != (message.kind == "message"))
    });
    if is_mirrored_rollout_event {
        return false;
    }
    messages.push(message);
    true
}

fn append_message_raw_jsonl_line(
    turn: &mut SessionReplayTurn,
    role: &str,
    text: &str,
    line_number: usize,
) {
    if let Some(SessionReplayItem::Message {
        raw_jsonl_line_numbers,
        ..
    }) = turn.items.iter_mut().rev().find(|item| {
        matches!(item, SessionReplayItem::Message { role: item_role, text: item_text, .. } if item_role == role && item_text == text)
    }) {
        raw_jsonl_line_numbers.push(line_number);
    }
}

fn build_summary(
    rows: &[DailyUsageRow],
    turns: &[Arc<SessionReplayTurn>],
    state: &ReplayParseState,
) -> SessionReplaySummary {
    let mut summary = SessionReplaySummary {
        start_time: state
            .start_at
            .map(|value| value.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)),
        end_time: state
            .end_at
            .map(|value| value.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)),
        duration_ms: state
            .start_at
            .zip(state.end_at)
            .map(|(start, end)| (end - start).num_milliseconds().max(0)),
        time_to_first_token_ms: state
            .start_at
            .zip(state.first_token_at)
            .map(|(start, first)| (first - start).num_milliseconds().max(0)),
        cwd: state
            .cwd
            .clone()
            .or_else(|| state.current_project_path.clone()),
        cli_version: state.cli_version.clone(),
        git: state.git.clone(),
        ..SessionReplaySummary::default()
    };

    let mut projects = BTreeSet::new();
    let mut models = BTreeSet::new();
    for row in rows {
        summary.input_tokens += row.input_tokens;
        summary.cached_input_tokens += row.cached_input_tokens;
        summary.output_tokens += row.output_tokens;
        summary.reasoning_output_tokens += row.reasoning_output_tokens;
        summary.total_tokens += row.total_tokens;
        summary.cost_usd += row.cost_usd;
        models.extend(row.models.keys().cloned());
        projects.extend(row.projects.keys().cloned());
    }
    for turn in turns {
        models.extend(turn.token_events.iter().map(|event| event.model.clone()));
    }
    if let Some(project_path) = &state.current_project_path {
        projects.insert(project_path.clone());
    }

    summary.projects = projects.into_iter().collect();
    summary.models = models.into_iter().collect();
    summary
}

fn is_user_message(event_type: &str, event: &Value) -> bool {
    matches!(
        event_type,
        "user_message" | "user_message_delta" | "input_text"
    ) || event_type.contains("user_message")
        || (event_type == "message" && string_field(event, "role").as_deref() == Some("user"))
}

fn is_assistant_message(event_type: &str, event: &Value) -> bool {
    matches!(
        event_type,
        "assistant_message" | "agent_message" | "assistant_message_delta" | "output_text"
    ) || event_type.contains("assistant_message")
        || event_type.contains("agent_message")
        || (event_type == "message" && string_field(event, "role").as_deref() == Some("assistant"))
}

fn is_system_message(event_type: &str, event: &Value) -> bool {
    event_type == "message"
        && matches!(
            string_field(event, "role").as_deref(),
            Some("system" | "developer")
        )
}

fn is_reasoning_message(event_type: &str) -> bool {
    event_type.contains("reasoning") || event_type.contains("summary")
}

fn is_tool_call(event_type: &str) -> bool {
    (event_type.contains("tool_call") && !is_tool_output(event_type))
        || matches!(
            event_type,
            "function_call"
                | "custom_tool_call"
                | "local_shell_call"
                | "tool_search_call"
                | "web_search_call"
                | "image_generation_call"
        )
        || event_type == "exec_command_begin"
        || event_type == "mcp_tool_call_begin"
}

fn is_tool_output(event_type: &str) -> bool {
    event_type.contains("tool_result")
        || event_type.contains("tool_output")
        || event_type == "exec_command_end"
        || event_type == "mcp_tool_call_end"
        || event_type == "web_search_end"
        || event_type == "image_generation_end"
        || matches!(
            event_type,
            "function_call_output" | "custom_tool_call_output" | "tool_search_output"
        )
}

fn is_patch_event(event_type: &str) -> bool {
    event_type.contains("patch_apply") || event_type.contains("apply_patch")
}

fn is_error_event(event_type: &str, event: &Value) -> bool {
    event_type.contains("error")
        || string_field(event, "level").as_deref() == Some("error")
        || string_field(event, "status").as_deref() == Some("failed")
}

fn find_turn_id(value: &Value) -> Option<String> {
    string_field(value, "turn_id")
        .or_else(|| string_field(value, "turnId"))
        .or_else(|| {
            value.get("payload").and_then(|payload| {
                string_field(payload, "turn_id").or_else(|| string_field(payload, "turnId"))
            })
        })
}

fn extract_message_text(value: &Value) -> Option<String> {
    string_field(value, "message")
        .or_else(|| string_field(value, "text"))
        .or_else(|| string_field(value, "content"))
        .or_else(|| {
            value.get("message").and_then(|message| {
                string_field(message, "content").or_else(|| string_field(message, "text"))
            })
        })
        .or_else(|| {
            value.get("item").and_then(|item| {
                string_field(item, "text").or_else(|| string_field(item, "content"))
            })
        })
        .or_else(|| extract_content_text(value.get("content")?))
        .or_else(|| extract_content_text(value.get("summary")?))
        .or_else(|| {
            value
                .get("content")
                .filter(|content| content.is_array() || content.is_object())
                .map(value_to_compact_string)
        })
}

fn extract_content_text(content: &Value) -> Option<String> {
    let texts = content
        .as_array()?
        .iter()
        .filter_map(|part| {
            string_field(part, "text")
                .or_else(|| string_field(part, "content"))
                .or_else(|| summarize_non_text_content(part))
        })
        .collect::<Vec<_>>();
    if texts.is_empty() {
        None
    } else {
        Some(texts.join("\n"))
    }
}

fn summarize_non_text_content(part: &Value) -> Option<String> {
    let kind = string_field(part, "type")?;
    let value = string_field(part, "image_url")
        .or_else(|| string_field(part, "file_url"))
        .or_else(|| string_field(part, "name"));
    let value = value.map(|value| {
        if value.starts_with("data:") {
            "embedded data".to_string()
        } else {
            value
        }
    });
    Some(match value {
        Some(value) => format!("[{kind}: {value}]"),
        None => format!("[{kind}]"),
    })
}

fn extract_system_prompt_text(value: &Value) -> Option<String> {
    value
        .get("base_instructions")
        .and_then(|instructions| string_field(instructions, "text"))
        .or_else(|| string_field(value, "system_prompt"))
        .or_else(|| string_field(value, "systemPrompt"))
        .or_else(|| string_field(value, "instructions"))
}

fn extract_call_id(value: &Value) -> Option<String> {
    string_field(value, "call_id")
        .or_else(|| string_field(value, "callId"))
        .or_else(|| string_field(value, "id"))
        .or_else(|| {
            value
                .get("output")
                .and_then(|output| string_field(output, "call_id"))
        })
}

fn extract_tool_name(value: &Value) -> Option<String> {
    string_field(value, "name")
        .map(|name| match string_field(value, "namespace") {
            Some(namespace)
                if !namespace.is_empty()
                    && namespace != "functions"
                    && !name.starts_with(&format!("{namespace}.")) =>
            {
                format!("{namespace}.{name}")
            }
            _ => name,
        })
        .or_else(|| string_field(value, "tool_name"))
        .or_else(|| string_field(value, "command"))
        .or_else(|| {
            value.get("tool").and_then(|tool| {
                string_field(tool, "name").or_else(|| tool.as_str().map(ToString::to_string))
            })
        })
        .or_else(|| match value.get("type").and_then(Value::as_str) {
            Some("local_shell_call") => Some("local_shell".to_string()),
            Some("tool_search_call") => Some("tool_search".to_string()),
            Some("web_search_call") => Some("web_search".to_string()),
            Some("web_search_end") => Some("web_search".to_string()),
            Some("image_generation_call") => Some("image_generation".to_string()),
            Some("image_generation_end") => Some("image_generation".to_string()),
            _ => None,
        })
}

fn extract_tool_arguments(value: &Value) -> Option<String> {
    value
        .get("arguments")
        .or_else(|| value.get("args"))
        .or_else(|| value.get("params"))
        .or_else(|| value.get("input"))
        .or_else(|| value.get("action"))
        .or_else(|| value.get("execution"))
        .or_else(|| value.get("revised_prompt"))
        .map(value_to_compact_string)
}

fn extract_tool_output(value: &Value) -> Option<String> {
    string_field(value, "output")
        .or_else(|| string_field(value, "stdout"))
        .or_else(|| string_field(value, "stderr"))
        .or_else(|| string_field(value, "result"))
        .or_else(|| value.get("results").map(value_to_pretty_string))
        .or_else(|| string_field(value, "saved_path"))
        .or_else(|| value.get("output").map(value_to_pretty_string))
}

fn extract_error_text(value: &Value) -> Option<String> {
    string_field(value, "error")
        .or_else(|| string_field(value, "message"))
        .or_else(|| value.get("error").map(value_to_compact_string))
}

fn value_to_compact_string(value: &Value) -> String {
    value
        .as_str()
        .map(ToString::to_string)
        .unwrap_or_else(|| value.to_string())
}

fn value_to_pretty_string(value: &Value) -> String {
    value.as_str().map(ToString::to_string).unwrap_or_else(|| {
        serde_json::to_string_pretty(value).unwrap_or_else(|_| value.to_string())
    })
}

fn duration_between(start: Option<&str>, end: Option<&str>) -> Option<i64> {
    let start = start
        .and_then(|value| DateTime::parse_from_rfc3339(value).ok())
        .map(|value| value.with_timezone(&Utc))?;
    let end = end
        .and_then(|value| DateTime::parse_from_rfc3339(value).ok())
        .map(|value| value.with_timezone(&Utc))?;
    Some((end - start).num_milliseconds().max(0))
}

#[derive(Default)]
struct ProcessOutputState {
    cell_id: Option<String>,
    duration_ms: Option<i64>,
    output: Option<String>,
    process_result_count: usize,
    has_process_exit: bool,
    is_running: bool,
    is_stopped: bool,
    is_error: bool,
}

fn parse_process_output(output: &str, authoritative_exit_code: Option<i64>) -> ProcessOutputState {
    let decoded_output = decode_tool_output_text(output);
    let output = decoded_output.as_deref().unwrap_or(output);
    let process_result_count = count_structured_process_results(output);
    let cell_id = output
        .split("Script running with cell ID ")
        .nth(1)
        .and_then(|value| value.lines().next())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToString::to_string)
        .or_else(|| extract_process_session_id(output));
    let duration_ms = ["Wall time ", "Wait time "].iter().find_map(|prefix| {
        output.split(prefix).nth(1).and_then(|value| {
            value
                .split_whitespace()
                .next()
                .and_then(|seconds| seconds.parse::<f64>().ok())
                .map(|seconds| (seconds * 1000.0).round() as i64)
        })
    });
    let normalized = output.to_ascii_lowercase();
    let detected_exit_code = output
        .lines()
        .filter_map(|line| {
            if let Ok(value) = serde_json::from_str::<Value>(line) {
                let result = if value.get("status").and_then(Value::as_str) == Some("fulfilled") {
                    value.get("value").unwrap_or(&value)
                } else {
                    &value
                };
                return result.get("exit_code").and_then(Value::as_i64);
            }
            let line = line.trim().to_ascii_lowercase();
            [
                "exit code:",
                "process exited with code",
                "command failed with exit code",
            ]
            .iter()
            .find_map(|prefix| {
                line.strip_prefix(prefix)?
                    .trim()
                    .trim_end_matches('.')
                    .parse::<i64>()
                    .ok()
            })
        })
        .max_by_key(|code| (*code != 0, *code));
    let exit_code = authoritative_exit_code.or(detected_exit_code);
    let signal = ["SIGINT", "SIGTERM", "SIGKILL", "SIGHUP"]
        .into_iter()
        .find(|signal| {
            authoritative_exit_code.is_none()
                && output.lines().any(|line| {
                    line == format!("Process stopped with signal {signal}")
                        || serde_json::from_str::<Value>(line)
                            .ok()
                            .is_some_and(|value| {
                                value.get("signal").and_then(Value::as_str) == Some(*signal)
                                    || value.pointer("/value/signal").and_then(Value::as_str)
                                        == Some(*signal)
                            })
                })
        });
    let has_process_exit = exit_code.is_some() || signal.is_some();
    let is_running = cell_id.is_some() && !has_process_exit;
    let is_stopped = signal.is_some();
    let is_error = !is_stopped
        && (exit_code.is_some_and(|code| code != 0)
            || (authoritative_exit_code.is_none() && normalized.starts_with("script failed")));
    let mut process_output = extract_process_chunk(output);
    if let Some(exit_code) = exit_code {
        process_output = merge_process_output(
            process_output,
            Some(format!("Process exited with code {exit_code}")),
        );
    }
    if let Some(signal) = signal {
        process_output = merge_process_output(
            process_output,
            Some(format!("Process stopped with signal {signal}")),
        );
    }

    ProcessOutputState {
        cell_id,
        duration_ms,
        output: process_output,
        process_result_count,
        has_process_exit,
        is_running,
        is_stopped,
        is_error,
    }
}

fn count_structured_process_results(output: &str) -> usize {
    let payload = output
        .split_once("\nOutput:\n")
        .map(|(_, payload)| payload)
        .or_else(|| {
            output
                .split_once("\r\nOutput:\r\n")
                .map(|(_, payload)| payload)
        })
        .unwrap_or(output);

    payload
        .lines()
        .filter_map(|line| serde_json::from_str::<Value>(line.trim()).ok())
        .filter(|value| {
            let result = if value.get("status").and_then(Value::as_str) == Some("fulfilled") {
                value.get("value").unwrap_or(value)
            } else {
                value
            };
            value.get("status").and_then(Value::as_str) == Some("rejected")
                || ["exit_code", "session_id", "output", "stdout", "stderr"]
                    .iter()
                    .any(|key| result.get(key).is_some())
        })
        .count()
}

fn extract_process_session_id(output: &str) -> Option<String> {
    let payload = output
        .split_once("\nOutput:\n")
        .map(|(_, payload)| payload)
        .or_else(|| {
            output
                .split_once("\r\nOutput:\r\n")
                .map(|(_, payload)| payload)
        })
        .unwrap_or(output);

    std::iter::once(payload.trim())
        .chain(payload.lines().map(str::trim))
        .find_map(|candidate| {
            if let Some(session_id) = process_session_marker(candidate) {
                return Some(session_id);
            }
            let value = serde_json::from_str::<Value>(candidate).ok()?;
            let result = if value.get("status").and_then(Value::as_str) == Some("fulfilled") {
                value.get("value").unwrap_or(&value)
            } else {
                &value
            };
            result.get("session_id").and_then(|session_id| {
                session_id
                    .as_str()
                    .map(ToString::to_string)
                    .or_else(|| session_id.as_i64().map(|value| value.to_string()))
            })
        })
}

fn process_session_marker(line: &str) -> Option<String> {
    let session_id = line.trim().strip_prefix("SESSION_ID=")?.trim();
    (!session_id.is_empty()
        && session_id
            .chars()
            .all(|character| character.is_ascii_digit()))
    .then(|| session_id.to_string())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ProcessContinuationKind {
    Wait,
    WriteStdin,
}

#[derive(Debug, Clone)]
struct ProcessContinuation {
    kind: ProcessContinuationKind,
    session_id: String,
    input: Option<String>,
}

fn extract_process_continuation(tool_name: &str, arguments: &str) -> Option<ProcessContinuation> {
    let base_name = tool_name.rsplit('.').next().unwrap_or(tool_name);
    if base_name == "exec" && is_orchestration_batch(arguments) {
        return None;
    }
    let (calls, _) = scan_tool_script(arguments);
    let nested_name = (base_name == "exec" && calls.len() == 1).then(|| calls[0].0);
    let (kind, called_name, id_key) =
        if base_name == "write_stdin" || nested_name == Some("write_stdin") {
            (
                ProcessContinuationKind::WriteStdin,
                "write_stdin",
                "session_id",
            )
        } else if base_name == "wait" || nested_name == Some("wait") {
            (ProcessContinuationKind::Wait, "wait", "cell_id")
        } else {
            return None;
        };
    let parsed = extract_nested_tool_arguments(arguments, called_name);
    let session_id = parsed
        .as_ref()
        .and_then(|value| value.get(id_key))
        .and_then(|value| {
            value
                .as_str()
                .map(ToString::to_string)
                .or_else(|| value.as_i64().map(|value| value.to_string()))
        })
        .or_else(|| extract_argument_scalar(arguments, called_name, id_key))?;
    let input = (kind == ProcessContinuationKind::WriteStdin)
        .then(|| {
            parsed
                .as_ref()
                .and_then(|value| value.get("chars"))
                .and_then(Value::as_str)
                .map(ToString::to_string)
                .or_else(|| extract_argument_string(arguments, called_name, "chars"))
                .unwrap_or_default()
        })
        .filter(|value| !value.is_empty());

    Some(ProcessContinuation {
        kind,
        session_id,
        input,
    })
}

fn is_exec_command_call(tool_name: &str, arguments: Option<&str>) -> bool {
    let base_name = tool_name.rsplit('.').next().unwrap_or(tool_name);
    base_name == "exec_command"
        || (base_name == "exec"
            && arguments.is_some_and(|arguments| {
                scan_tool_script(arguments)
                    .0
                    .iter()
                    .any(|(name, _)| *name == "exec_command")
            }))
}

// A partial response can contain only one complete result from a multi-tool call.
// Count calls in the script rather than treating that result as the whole command.
fn is_orchestration_batch(arguments: &str) -> bool {
    let (calls, dynamic) = scan_tool_script(arguments);
    dynamic || calls.len() > 1
}

fn scan_tool_script(arguments: &str) -> (Vec<(&str, usize)>, bool) {
    let bytes = arguments.as_bytes();
    let mut index = 0;
    let mut calls = Vec::new();
    let mut dynamic = false;
    while index < bytes.len() {
        match bytes[index] {
            b'"' | b'\'' | b'`' => {
                let quote = bytes[index];
                if quote == b'`' {
                    dynamic = true;
                }
                index += 1;
                while index < bytes.len() {
                    if bytes[index] == b'\\' {
                        index += 2;
                    } else if bytes[index] == quote {
                        index += 1;
                        break;
                    } else {
                        index += 1;
                    }
                }
            }
            b'/' if bytes.get(index + 1) == Some(&b'/') => {
                while index < bytes.len() && bytes[index] != b'\n' {
                    index += 1;
                }
            }
            b'/' if bytes.get(index + 1) == Some(&b'*') => {
                index += 2;
                while index + 1 < bytes.len() && &bytes[index..index + 2] != b"*/" {
                    index += 1;
                }
                index += 2;
            }
            _ => {
                if bytes[index] == b'/' {
                    dynamic = true;
                }
                if bytes[index..].starts_with(b"=>")
                    || bytes[index..].starts_with(b"&&")
                    || bytes[index..].starts_with(b"||")
                    || (bytes[index] == b'?' && bytes.get(index + 1) != Some(&b'.'))
                    || bytes[index..].starts_with(b"Promise.all")
                    || ["for", "while", "if", "switch", "function"]
                        .iter()
                        .any(|word| {
                            bytes[index..].starts_with(word.as_bytes())
                                && (index == 0 || !bytes[index - 1].is_ascii_alphanumeric())
                                && bytes.get(index + word.len()).is_none_or(|next| {
                                    !next.is_ascii_alphanumeric() && *next != b'_'
                                })
                        })
                {
                    dynamic = true;
                }
                if bytes[index..].starts_with(b"tools.")
                    && (index == 0
                        || (!bytes[index - 1].is_ascii_alphanumeric()
                            && !matches!(bytes[index - 1], b'_' | b'$' | b'.')))
                {
                    let mut end = index + 6;
                    while end < bytes.len()
                        && (bytes[end].is_ascii_alphanumeric() || bytes[end] == b'_')
                    {
                        end += 1;
                    }
                    let name_end = end;
                    while end < bytes.len() && bytes[end].is_ascii_whitespace() {
                        end += 1;
                    }
                    if bytes.get(end) == Some(&b'(') {
                        calls.push((&arguments[index + 6..name_end], end + 1));
                    }
                }
                index += 1;
            }
        }
    }
    (calls, dynamic)
}

fn tool_argument_text<'a>(arguments: &'a str, tool_name: &str) -> Option<&'a str> {
    if serde_json::from_str::<Value>(arguments).is_ok_and(|value| value.is_object()) {
        return Some(arguments);
    }
    let (calls, _) = scan_tool_script(arguments);
    let (_, start) = calls.iter().find(|(name, _)| *name == tool_name)?;
    let rest = &arguments[*start..];
    let mut depth = 0;
    let mut quote = None;
    let mut escaped = false;
    for (index, character) in rest.char_indices() {
        if let Some(delimiter) = quote {
            if escaped {
                escaped = false;
            } else if character == '\\' {
                escaped = true;
            } else if character == delimiter {
                quote = None;
            }
            continue;
        }
        match character {
            '"' | '\'' | '`' => quote = Some(character),
            '(' => depth += 1,
            ')' if depth == 0 => return Some(&rest[..index]),
            ')' => depth -= 1,
            _ => {}
        }
    }
    None
}

fn extract_nested_tool_arguments(arguments: &str, tool_name: &str) -> Option<Value> {
    if let Ok(value) = serde_json::from_str::<Value>(arguments) {
        return value.is_object().then_some(value);
    }
    let rest = tool_argument_text(arguments, tool_name)?.trim_start();
    if !rest.starts_with('{') {
        return None;
    }
    let start = 0;
    let bytes = rest.as_bytes();
    let mut depth = 0_i32;
    let mut in_string = false;
    let mut escaped = false;
    for index in start..bytes.len() {
        let byte = bytes[index];
        if in_string {
            if escaped {
                escaped = false;
            } else if byte == b'\\' {
                escaped = true;
            } else if byte == b'"' {
                in_string = false;
            }
            continue;
        }
        match byte {
            b'"' => in_string = true,
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return serde_json::from_str(&rest[start..=index]).ok();
                }
            }
            _ => {}
        }
    }
    None
}

fn tool_argument_property<'a>(arguments: &'a str, tool_name: &str, key: &str) -> Option<&'a str> {
    let text = tool_argument_text(arguments, tool_name)?;
    let mut depth = 0;
    let mut quote = None;
    let mut escaped = false;
    let mut skip_until = 0;
    for (index, character) in text.char_indices() {
        if index < skip_until {
            continue;
        }
        if let Some(delimiter) = quote {
            if escaped {
                escaped = false;
            } else if character == '\\' {
                escaped = true;
            } else if character == delimiter {
                quote = None;
            }
            continue;
        }
        if text[index..].starts_with("//") {
            skip_until = text[index..]
                .find('\n')
                .map_or(text.len(), |end| index + end);
            continue;
        }
        if text[index..].starts_with("/*") {
            skip_until = text[index + 2..]
                .find("*/")
                .map_or(text.len(), |end| index + end + 4);
            continue;
        }
        match character {
            '"' | '\'' | '`' => quote = Some(character),
            '{' => depth += 1,
            '}' => depth -= 1,
            _ if depth == 1
                && text[index..].starts_with(key)
                && (index == 0
                    || !text.as_bytes()[index - 1].is_ascii_alphanumeric()
                        && text.as_bytes()[index - 1] != b'_') =>
            {
                if let Some(value) = text[index + key.len()..].trim_start().strip_prefix(':') {
                    return Some(value.trim_start());
                }
            }
            _ => {}
        }
    }
    None
}

fn extract_argument_scalar(arguments: &str, tool_name: &str, key: &str) -> Option<String> {
    let value = tool_argument_property(arguments, tool_name, key)?;
    let value = value.trim_start_matches(['"', '\'']);
    let value = value
        .split(|character: char| {
            character.is_whitespace() || matches!(character, ',' | '}' | ')' | '\\' | '"' | '\'')
        })
        .next()
        .unwrap_or("");
    (!value.is_empty()).then(|| value.to_string())
}

fn extract_argument_string(arguments: &str, tool_name: &str, key: &str) -> Option<String> {
    let value = tool_argument_property(arguments, tool_name, key)?;
    if value.starts_with('"') {
        let mut escaped = false;
        for (index, character) in value.char_indices().skip(1) {
            if escaped {
                escaped = false;
            } else if character == '\\' {
                escaped = true;
            } else if character == '"' {
                return serde_json::from_str(&value[..=index]).ok();
            }
        }
    }
    None
}

fn process_input_marker(continuation: &ProcessContinuation) -> Option<String> {
    let input = continuation.input.as_deref()?;
    if input == "\u{3}" {
        Some("› Sent Ctrl+C".to_string())
    } else {
        Some(format!("› Sent: {}", input.trim_end_matches(['\r', '\n'])))
    }
}

fn extract_process_chunk(output: &str) -> Option<String> {
    let decoded_output = decode_tool_output_text(output);
    let output = decoded_output.as_deref().unwrap_or(output);
    let payload = output
        .split_once("\nOutput:\n")
        .map(|(_, payload)| payload)
        .or_else(|| {
            output
                .split_once("\r\nOutput:\r\n")
                .map(|(_, payload)| payload)
        })
        .unwrap_or(output);
    if let Ok(value) = serde_json::from_str::<Value>(payload.trim()) {
        if let Some(chunk) = value.get("output").and_then(Value::as_str) {
            return (!chunk.is_empty()).then(|| chunk.to_string());
        }
        if value.as_object().is_some_and(|object| object.is_empty()) {
            return None;
        }
    }
    let cleaned = payload
        .lines()
        .filter(|line| process_session_marker(line).is_none())
        .map(|line| {
            let Ok(value) = serde_json::from_str::<Value>(line) else {
                return line.to_string();
            };
            let result = if value.get("status").and_then(Value::as_str) == Some("fulfilled") {
                value.get("value").unwrap_or(&value)
            } else {
                &value
            };
            let Some(stdout) = result.get("output").and_then(Value::as_str) else {
                return line.to_string();
            };
            let stderr = result.get("stderr").and_then(Value::as_str).unwrap_or("");
            [stdout, stderr]
                .into_iter()
                .filter(|text| !text.is_empty())
                .collect::<Vec<_>>()
                .join("\n")
        })
        .collect::<Vec<_>>()
        .join("\n");
    let cleaned = cleaned.trim();
    (!cleaned.is_empty()).then(|| cleaned.to_string())
}

fn decode_tool_output_text(output: &str) -> Option<String> {
    let value = serde_json::from_str::<Value>(output).ok()?;
    let blocks = value.as_array()?;
    let text = blocks
        .iter()
        .filter_map(|block| block.get("text").and_then(Value::as_str))
        .collect::<Vec<_>>()
        .join("\n");
    (!text.is_empty()).then_some(text)
}

fn merge_process_output(existing: Option<String>, new: Option<String>) -> Option<String> {
    match (existing, new) {
        (Some(existing), Some(new)) if existing != new => Some(format!("{existing}\n{new}")),
        (Some(existing), _) => Some(existing),
        (_, new) => new,
    }
}

fn merge_payload_info(payload: &Value, info: &Value) -> Value {
    let mut merged = payload.as_object().cloned().unwrap_or_default();
    merged.insert("info".to_string(), info.clone());
    Value::Object(merged)
}

fn normalize_raw_usage(value: Option<&Value>) -> Option<RawUsage> {
    let value = value?;
    if !value.is_object() {
        return None;
    }

    let input = number_field(value, "input_tokens");
    let cached = number_field(value, "cached_input_tokens")
        .or_else(|| number_field(value, "cache_read_input_tokens"))
        .unwrap_or(0);
    let output = number_field(value, "output_tokens").unwrap_or(0);
    let reasoning = number_field(value, "reasoning_output_tokens").unwrap_or(0);
    let total = number_field(value, "total_tokens").unwrap_or(0);

    Some(RawUsage {
        input_tokens: input.unwrap_or(0),
        cached_input_tokens: cached,
        output_tokens: output,
        reasoning_output_tokens: reasoning,
        total_tokens: if total > 0 {
            total
        } else {
            input.unwrap_or(0) + output
        },
    })
}

fn number_field(value: &Value, field: &str) -> Option<i64> {
    value.get(field).and_then(Value::as_i64)
}

fn subtract_raw_usage(current: &RawUsage, previous: Option<&RawUsage>) -> RawUsage {
    RawUsage {
        input_tokens: (current.input_tokens
            - previous.map(|value| value.input_tokens).unwrap_or(0))
        .max(0),
        cached_input_tokens: (current.cached_input_tokens
            - previous.map(|value| value.cached_input_tokens).unwrap_or(0))
        .max(0),
        output_tokens: (current.output_tokens
            - previous.map(|value| value.output_tokens).unwrap_or(0))
        .max(0),
        reasoning_output_tokens: (current.reasoning_output_tokens
            - previous
                .map(|value| value.reasoning_output_tokens)
                .unwrap_or(0))
        .max(0),
        total_tokens: (current.total_tokens
            - previous.map(|value| value.total_tokens).unwrap_or(0))
        .max(0),
    }
}

fn convert_to_delta(raw: &RawUsage) -> ModelUsage {
    ModelUsage {
        input_tokens: raw.input_tokens,
        cached_input_tokens: raw.cached_input_tokens.min(raw.input_tokens),
        output_tokens: raw.output_tokens,
        reasoning_output_tokens: raw.reasoning_output_tokens,
        total_tokens: if raw.total_tokens > 0 {
            raw.total_tokens
        } else {
            raw.input_tokens + raw.output_tokens
        },
        is_fallback: None,
    }
}

fn extract_model(value: &Value) -> Option<String> {
    if let Some(info) = value.get("info") {
        if let Some(model) =
            string_field(info, "model").or_else(|| string_field(info, "model_name"))
        {
            return Some(model);
        }
        if let Some(model) = info
            .get("metadata")
            .and_then(|metadata| string_field(metadata, "model"))
        {
            return Some(model);
        }
    }

    string_field(value, "model").or_else(|| {
        value
            .get("metadata")
            .and_then(|metadata| string_field(metadata, "model"))
    })
}

fn string_field(value: &Value, field: &str) -> Option<String> {
    value
        .get(field)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToString::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{open_database, upsert_session_file_rollups, SessionFileRollup};
    use std::{
        fs,
        io::Write,
        sync::atomic::{AtomicU64, Ordering},
    };

    static TEMP_DIR_COUNTER: AtomicU64 = AtomicU64::new(0);

    #[test]
    fn merges_clock_sleep_completion_without_pairing_background_commands_or_losing_tokens() {
        let records: Vec<Value> =
            serde_json::from_str(include_str!("../../e2e/fixtures/clock-sleep.json")).unwrap();
        let detail = parse_session_detail(
            record("/tmp/sleep.jsonl"),
            records
                .iter()
                .map(Value::to_string)
                .collect::<Vec<_>>()
                .join("\n"),
        );
        let turn = &detail.turns[0];
        assert_eq!(turn.tool_calls.len(), 2);
        let sleep = turn
            .tool_calls
            .iter()
            .find(|tool| tool.name == "clock.sleep")
            .unwrap();
        assert_eq!(
            sleep.output.as_deref(),
            Some("Wall time: 20.0673 seconds\nSleep completed.")
        );
        assert_eq!(sleep.status.as_deref(), Some("completed"));
        assert_eq!(
            sleep.started_at.as_deref(),
            Some("2026-10-10T18:28:33.185Z")
        );
        assert_eq!(sleep.completed_at.as_deref(), Some("2026-10-10T18:28:53.209Z"));
        assert_eq!(sleep.duration_ms, Some(20024));
        assert!(!sleep.is_error);
        assert!(sleep.command_executions.is_empty());
        assert!(
            matches!(&turn.items[0], SessionReplayItem::ToolCall { raw_jsonl_line_numbers, .. } if raw_jsonl_line_numbers == &vec![2, 4, 5])
        );
        assert!(turn.items.iter().any(|item| matches!(item, SessionReplayItem::TokenUsage { usage, .. } if usage.total_tokens == 82301)));
        assert_eq!(
            turn.tool_calls
                .iter()
                .filter(|tool| tool.native_command)
                .count(),
            1
        );
    }

    #[test]
    fn upserts_clock_sleep_extension_only_records_and_keeps_interrupted_output() {
        let completion = event_msg(
            "2026-10-10T18:28:53.209Z",
            serde_json::json!({
                "type": "item_completed", "item": { "type": "Extension", "kind": "clock.sleep", "id": "sleep-only", "durationMs": 20000 },
                "started_at_ms": 1791656913185_i64, "completed_at_ms": 1791656933209_i64,
            }),
        );
        let output = response_item(
            "2026-10-10T18:28:53.256Z",
            serde_json::json!({
                "type": "function_call_output", "call_id": "sleep-only", "output": "Wall time: 3.1000 seconds\nSleep interrupted by new input."
            }),
        );
        let partial = parse_session_detail(record("/tmp/sleep.jsonl"), completion.clone());
        let sleep = &partial.turns[0].tool_calls[0];
        assert_eq!(sleep.name, "clock.sleep");
        assert_eq!(sleep.arguments.as_deref(), Some("{\"duration_ms\":20000}"));
        assert_eq!(sleep.status.as_deref(), Some("completed"));
        assert!(sleep.output.is_none());
        let detail = parse_session_detail(
            record("/tmp/sleep.jsonl"),
            [completion.clone(), output, completion].join("\n"),
        );
        assert_eq!(detail.turns[0].tool_calls.len(), 1);
        let sleep = &detail.turns[0].tool_calls[0];
        assert!(sleep
            .output
            .as_deref()
            .unwrap()
            .contains("Sleep interrupted by new input."));
        assert!(!sleep.is_error);
        assert!(
            matches!(&detail.turns[0].items[0], SessionReplayItem::ToolCall { raw_jsonl_line_numbers, .. } if raw_jsonl_line_numbers == &vec![1, 2, 3])
        );
    }

    #[test]
    fn preserves_tool_namespaces_and_pending_sleep_calls() {
        let raw = ["clock", "other", "functions"].iter().map(|namespace| response_item("2026-10-10T18:28:33.180Z", serde_json::json!({
            "type": "function_call", "namespace": namespace, "name": "sleep", "call_id": namespace, "arguments": "{\"duration_ms\":20000}"
        }))).collect::<Vec<_>>().join("\n");
        let detail = parse_session_detail(record("/tmp/sleep.jsonl"), raw);
        assert_eq!(
            detail.turns[0]
                .tool_calls
                .iter()
                .map(|tool| tool.name.as_str())
                .collect::<Vec<_>>(),
            vec!["clock.sleep", "other.sleep", "sleep"]
        );
        assert!(detail.turns[0]
            .tool_calls
            .iter()
            .all(|tool| tool.completed_at.is_none() && tool.output.is_none()));
    }

    #[test]
    fn pairs_structured_commands_by_identity_even_when_they_finish_after_the_batch() {
        let records: Vec<Value> = serde_json::from_str(include_str!(
            "../../e2e/fixtures/structured-command-responses.json"
        ))
        .unwrap();
        let raw = std::iter::once(turn_context(
            "2026-10-09T12:00:00.000Z",
            "native-turn",
            "gpt-6",
            "/native-response-test",
        ))
        .chain(records.iter().map(Value::to_string))
        .collect::<Vec<_>>()
        .join("\n");
        let detail = parse_session_detail(record("/tmp/native.jsonl"), raw);
        let turn = &detail.turns[0];
        assert_eq!(turn.tool_calls.len(), 2);
        let batch = &turn.tool_calls[0];
        assert_eq!(batch.command_executions.len(), 3);
        assert_eq!(
            batch
                .command_executions
                .iter()
                .map(|tool| tool.call_id.as_deref().unwrap())
                .collect::<Vec<_>>(),
            vec!["exec-first", "exec-second", "exec-third"]
        );
        assert!(!batch.is_error);
        assert_eq!(
            batch.command_executions[1].status.as_deref(),
            Some("failed")
        );
        let third = &batch.command_executions[2];
        assert_eq!(
            third.started_at.as_deref(),
            Some("2026-10-09T12:00:01.600Z")
        );
        assert_eq!(
            third.completed_at.as_deref(),
            Some("2026-10-09T12:00:07.000Z")
        );
        assert!(third
            .output
            .as_deref()
            .unwrap()
            .contains("third command finished"));
        assert!(turn.tool_calls[1].command_executions.is_empty());
        assert_eq!(turn.token_events.len(), 1);
        assert!(
            matches!(&turn.items[1], SessionReplayItem::TokenUsage { usage, .. } if usage.total_tokens == 1300)
        );
        assert!(
            matches!(&turn.items[0], SessionReplayItem::ToolCall { raw_jsonl_line_numbers, .. }
            if raw_jsonl_line_numbers.contains(&8))
        );
    }

    #[test]
    fn upserts_structured_ids_and_preserves_commands_without_an_outer_call() {
        let workdir = std::env::temp_dir().join("repo").join("with space");
        let workdir_url = reqwest::Url::from_file_path(&workdir).unwrap();
        let command = |id: &str, output: &str, status: &str| {
            event_msg(
                "2026-10-09T00:00:01.000Z",
                serde_json::json!({
                    "type": "item_completed", "item": {
                        "type": "CommandExecution", "id": id, "command": ["/bin/zsh", "-lc", "same-command"],
                        "cwd": workdir_url.as_str(), "status": status, "aggregated_output": output,
                        "exit_code": if status == "in_progress" { Value::Null } else { Value::from(0) },
                    }
                }),
            )
        };
        let detail = parse_session_detail(
            record("/tmp/native.jsonl"),
            [
                command("exec-first", "partial", "in_progress"),
                command("exec-second", "other command", "completed"),
                command("exec-first", "complete", "completed"),
            ]
            .join("\n"),
        );
        let turn = &detail.turns[0];
        assert_eq!(turn.tool_calls.len(), 2);
        let first = &turn.tool_calls[0];
        assert_eq!(first.status.as_deref(), Some("completed"));
        assert_eq!(
            serde_json::from_str::<Value>(first.arguments.as_deref().unwrap()).unwrap()["workdir"],
            workdir.to_string_lossy().as_ref()
        );
        assert!(first.output.as_deref().unwrap().contains("complete"));
        assert!(!first.output.as_deref().unwrap().contains("partial"));
        assert!(
            matches!(&turn.items[0], SessionReplayItem::ToolCall { raw_jsonl_line_numbers, .. } if raw_jsonl_line_numbers == &vec![1, 3])
        );
    }

    #[test]
    fn structured_output_overrides_a_direct_calls_printed_preview() {
        let raw = [
            response_item("2026-10-09T00:00:01.000Z", serde_json::json!({
                "type": "function_call", "call_id": "direct", "name": "exec_command", "arguments": "{\"cmd\":\"first\"}",
            })),
            event_msg("2026-10-09T00:00:02.000Z", serde_json::json!({
                "type": "item_completed", "item": {"type": "CommandExecution", "id": "direct", "command": ["first"], "status": "completed", "aggregated_output": "complete output", "exit_code": 0},
            })),
            response_item("2026-10-09T00:00:03.000Z", serde_json::json!({
                "type": "function_call_output", "call_id": "direct", "output": "preview",
            })),
        ].join("\n");
        let detail = parse_session_detail(record("/tmp/native.jsonl"), raw);
        assert_eq!(detail.turns[0].tool_calls.len(), 1);
        let tool = &detail.turns[0].tool_calls[0];
        assert!(tool.command_executions.is_empty());
        assert!(tool.output.as_deref().unwrap().contains("complete output"));
    }

    #[test]
    fn does_not_guess_a_parent_for_a_command_without_a_start_time() {
        let raw = [
            response_item("2026-10-09T00:00:01.000Z", serde_json::json!({
                "type": "custom_tool_call", "call_id": "batch", "name": "exec",
                "input": "await Promise.allSettled([tools.exec_command({cmd:\"same\"})]);",
            })),
            event_msg("2026-10-09T00:00:02.000Z", serde_json::json!({
                "type": "item_completed", "item": {"type": "CommandExecution", "id": "exec-orphan", "command": ["same"], "status": "completed", "aggregated_output": "orphan output", "exit_code": 0},
            })),
            response_item("2026-10-09T00:00:03.000Z", serde_json::json!({
                "type": "custom_tool_call_output", "call_id": "batch", "output": "Script completed",
            })),
            response_item("2026-10-09T00:00:04.000Z", serde_json::json!({
                "type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "Done"}],
            })),
        ].join("\n");
        let detail = parse_session_detail(record("/tmp/native.jsonl"), raw);
        let turn = &detail.turns[0];
        assert_eq!(turn.tool_calls.len(), 2);
        assert!(turn.tool_calls[0].command_executions.is_empty());
        assert!(turn.tool_calls[1].native_command);
        assert!(
            matches!(&turn.items[1], SessionReplayItem::ToolCall { tool, .. } if tool.call_id.as_deref() == Some("exec-orphan"))
        );
        assert!(
            matches!(&turn.items[2], SessionReplayItem::Message { text, .. } if text == "Done")
        );
    }

    #[test]
    fn preserves_mapped_commands_and_polls_from_reported_session() {
        let records: Vec<Value> =
            serde_json::from_str(include_str!("../../e2e/fixtures/mixed-orchestration.json"))
                .unwrap();
        let raw = records
            .iter()
            .map(Value::to_string)
            .collect::<Vec<_>>()
            .join("\n");
        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
        let tool = &detail.turns[0].tool_calls[0];
        assert_eq!(detail.turns[0].tool_calls.len(), 1);
        assert_eq!(tool.name, "exec");
        assert_eq!(tool.status.as_deref(), Some("completed"));
        assert!(!tool.is_error);
        assert_eq!(
            serde_json::from_str::<Value>(tool.output.as_deref().unwrap()).unwrap(),
            records[1]["payload"]["output"]
        );
        assert_eq!(detail.turns[0].token_events[0].total_tokens, 102659);
    }

    #[test]
    fn preserves_dynamic_and_poll_batches_without_adopting_a_child_process() {
        for input in [
            "await Promise.allSettled(commands.map(async cmd=>text(await tools.exec_command({cmd}))));",
            "text(await tools.write_stdin({session_id:42,chars:\"\"})); text(await tools.write_stdin({session_id:43,chars:\"\"}));",
        ] {
            let output = serde_json::json!([
                {"type":"input_text","text":"Script completed\nWall time 0.2 seconds\nOutput:\n"},
                {"type":"input_text","text":r#"{"session_id":42,"output":"still running"}"#},
                {"type":"input_text","text":r#"{"session_id":43,"output":"also running"}"#},
            ]);
            let raw = [
                response_item("2026-10-09T00:00:01.000Z", serde_json::json!({
                    "type":"custom_tool_call","call_id":"batch","name":"exec","input":input,
                })),
                response_item("2026-10-09T00:00:02.000Z", serde_json::json!({
                    "type":"custom_tool_call_output","call_id":"batch","output":output,
                })),
                response_item("2026-10-09T00:00:03.000Z", serde_json::json!({
                    "type":"custom_tool_call","call_id":"poll","name":"exec",
                    "input":"text(await tools.write_stdin({session_id:42,chars:\"\"}));",
                })),
            ].join("\n");
            let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
            assert_eq!(detail.turns[0].tool_calls.len(), 2);
            let tool = &detail.turns[0].tool_calls[0];
            assert_eq!(tool.status.as_deref(), Some("completed"));
            assert_eq!(serde_json::from_str::<Value>(tool.output.as_deref().unwrap()).unwrap(), output);
        }
    }

    #[test]
    fn does_not_attach_an_unknown_call_id_to_a_pending_call_of_the_same_name() {
        let raw = [
            response_item("2026-10-09T00:00:01.000Z", serde_json::json!({
                "type":"function_call","call_id":"known","name":"exec_command","arguments":"{\"cmd\":\"first\"}",
            })),
            response_item("2026-10-09T00:00:02.000Z", serde_json::json!({
                "type":"function_call_output","call_id":"unknown","name":"exec_command","output":"other result",
            })),
        ].join("\n");
        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
        assert_eq!(detail.turns[0].tool_calls.len(), 2);
        assert!(detail.turns[0].tool_calls[0].output.is_none());
        assert_eq!(
            detail.turns[0].tool_calls[1].call_id.as_deref(),
            Some("unknown")
        );
    }

    #[test]
    fn preserves_batched_exec_results_without_failing_the_parent_tool() {
        let output = serde_json::json!([
            {"type": "input_text", "text": "Script completed\nWall time 0.4 seconds\nOutput:\n"},
            {"type": "input_text", "text": r#"{"status":"fulfilled","value":{"chunk_id":"first","exit_code":0,"output":"first line\nsecond line"}}
        {"status":"fulfilled","value":{"chunk_id":"second","exit_code":1,"output":"third line"}}"#}
        ]);
        let raw = [
            turn_context("2026-09-06T00:00:00.000Z", "turn-1", "gpt-6-astra", "/repo/app"),
            response_item("2026-09-06T00:00:01.000Z", serde_json::json!({
                "type": "custom_tool_call", "call_id": "call-exec", "name": "exec",
                "input": "text(await tools.exec_command({cmd:\"first\"})); text(await tools.exec_command({cmd:\"second\"}));"
            })),
            response_item("2026-09-06T00:00:02.000Z", serde_json::json!({
                "type": "custom_tool_call_output", "call_id": "call-exec",
                "output": output
            })),
        ].join("\n");
        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw.clone());
        let tool = &detail.turns[0].tool_calls[0];
        assert_eq!(tool.status.as_deref(), Some("completed"));
        assert!(tool
            .output
            .as_deref()
            .unwrap()
            .contains(r#"\"exit_code\":1"#));
        assert!(!tool.is_error);
        assert_eq!(detail.raw_jsonl, raw);
    }

    #[test]
    fn preserves_incomplete_and_mixed_orchestration_responses() {
        for input in [
            "text(await tools.exec_command({cmd:\"first\"})); text(await tools.exec_command({cmd:\"second\"}));",
            "text(await tools.exec_command({cmd:\"first\"})); text(await tools.apply_patch(\"patch\"));",
        ] {
            let output = serde_json::json!([
                {"type":"input_text","text":"Script completed\nWall time 0.2 seconds\nOutput:\n"},
                {"type":"input_text","text":r#"{"i":0,"status":"fulfilled","value":{"session_id":42,"output":"first response"}}"#},
                {"type":"input_text","text":r#"Warning: truncated output
{"i":1,"status":"fulfilled","value":{"output":"retained fragment"#},
            ]);
            let raw = [
                turn_context("2026-10-09T00:00:00.000Z", "turn-1", "gpt-6-astra", "/repo/app"),
                response_item("2026-10-09T00:00:01.000Z", serde_json::json!({
                    "type":"custom_tool_call","call_id":"batch","name":"exec","input":input,
                })),
                response_item("2026-10-09T00:00:02.000Z", serde_json::json!({
                    "type":"custom_tool_call_output","call_id":"batch","output":output,
                })),
                response_item("2026-10-09T00:00:03.000Z", serde_json::json!({
                    "type":"custom_tool_call","call_id":"poll","name":"exec",
                    "input":"text(await tools.write_stdin({session_id:42,chars:\"\"}));",
                })),
                response_item("2026-10-09T00:00:04.000Z", serde_json::json!({
                    "type":"custom_tool_call_output","call_id":"poll",
                    "output":[{"type":"input_text","text":r#"{"exit_code":0,"output":"finished"}"#}],
                })),
            ].join("\n");
            let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
            let tool = &detail.turns[0].tool_calls[0];
            assert_eq!(detail.turns[0].tool_calls.len(), 2);
            assert_eq!(serde_json::from_str::<Value>(tool.output.as_deref().unwrap()).unwrap(), output);
        }
    }

    #[test]
    fn does_not_merge_mixed_orchestration_into_a_polled_command() {
        assert!(extract_process_continuation("exec", "text(await tools.write_stdin({session_id:42})); text(await tools.exec_command({cmd:\"next\"}));").is_none());
        assert!(extract_process_continuation("exec", "text(await tools.write_stdin({session_id:42})); text(await tools.write_stdin({session_id:43}));").is_none());
        assert!(extract_process_continuation("exec", "// tools.exec_command({})\ntext(await tools.write_stdin({session_id:42,chars:\"tools.exec_command({})\"}));").is_some());
        assert!(extract_process_continuation(
            "exec",
            "text(await tools.write_stdin(options)); text({session_id:42});"
        )
        .is_none());
        assert!(extract_process_continuation("exec", "const note=\"tools.write_stdin({session_id:42})\"; text(await tools.exec_command({cmd:\"test\"}));").is_none());
        assert!(!is_exec_command_call(
            "exec",
            Some(
                "text(await tools.write_stdin({session_id:42,chars:\"tools.exec_command({})\"}));"
            )
        ));
        assert_eq!(
            extract_process_continuation(
                "exec",
                "text(await tools.write_stdin({chars:\"session_id:42\",session_id:43}));"
            )
            .unwrap()
            .session_id,
            "43"
        );
    }

    #[test]
    fn decodes_settled_exec_results_and_preserves_other_text() {
        let output = concat!(
            "Script completed\nWall time 0.2 seconds\nOutput:\n",
            "Warning: truncated output\n",
            "{\"status\":\"fulfilled\",\"value\":{\"exit_code\":0,\"output\":\"passed\"}}\n",
            "{\"status\":\"fulfilled\",\"value\":{\"exit_code\":2,\"output\":\"failed\",\"stderr\":\"error details\"}}\n",
            "{\"status\":\"rejected\",\"reason\":\"unavailable\"}"
        );
        let state = parse_process_output(output, None);
        let text = state.output.unwrap();
        assert!(text.contains("Warning: truncated output\npassed\nfailed\nerror details"));
        assert!(text.contains(r#"{"status":"rejected","reason":"unavailable"}"#));
        assert!(text.contains("Process exited with code 2"));
        assert!(!text.contains("fulfilled"));
        assert!(state.is_error);
    }

    #[test]
    fn preserves_plain_and_truncated_process_output() {
        for output in [
            "first line\n\nlast line",
            r#"{"status":"fulfilled","value":{"output":"truncated"#,
            r#"{"custom":"result"}"#,
        ] {
            assert_eq!(extract_process_chunk(output).as_deref(), Some(output));
        }
        assert_eq!(
            extract_process_chunk(
                r#"{"status":"fulfilled","value":{"exit_code":0,"output":"single result"}}"#
            )
            .as_deref(),
            Some("single result")
        );
    }

    #[test]
    fn trusts_command_execution_exit_code_over_incidental_stdout_text() {
        let raw = [
            turn_context("2026-09-08T00:00:00.000Z", "turn-1", "gpt-5.6", "/repo/app"),
            response_item("2026-09-08T00:00:01.000Z", serde_json::json!({
                "type": "custom_tool_call", "call_id": "call-exec", "name": "exec",
                "input": "const r = await tools.exec_command({cmd:\"rtk sed -n '1,20p' src/example.test.ts\"}); text(r.output);"
            })),
            event_msg("2026-09-08T00:00:02.000Z", serde_json::json!({
                "type": "item_completed",
                "item": {
                    "type": "CommandExecution",
                    "status": "completed",
                    "exit_code": 0
                }
            })),
            response_item("2026-09-08T00:00:03.000Z", serde_json::json!({
                "type": "custom_tool_call_output", "call_id": "call-exec",
                "output": [{
                    "type": "input_text",
                    "text": "Script completed\nWall time 0.2 seconds\nOutput:\nconst fixture = 'Command failed with exit code 7.';\nnormalized.contains(\"script failed\")"
                }]
            })),
        ].join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
        let tool = &detail.turns[0].tool_calls[0];
        assert_eq!(tool.status.as_deref(), Some("completed"));
        assert!(!tool.is_error);
        assert!(tool
            .output
            .as_deref()
            .is_some_and(|output| output.ends_with("Process exited with code 0")));
    }

    #[test]
    fn authoritative_exit_codes_ignore_signal_names_in_stdout() {
        for code in [0, 2] {
            let state = parse_process_output(
                "Script completed\nOutput:\nconst signals = ['SIGINT', 'SIGTERM'];",
                Some(code),
            );
            assert!(!state.is_stopped);
            assert_eq!(state.is_error, code != 0);
        }
    }

    #[test]
    fn ignores_failure_and_signal_mentions_in_plain_output() {
        let state = parse_process_output(
            "Script completed\nOutput:\nnormalized.contains(\"script failed\");\nconst signals = ['SIGINT', 'SIGTERM'];\nSearch result: command failed with exit code 7.\n{\"exit_code\":0,\"output\":\"Command failed with exit code 9.\"}",
            None,
        );
        assert!(!state.is_error);
        assert!(!state.is_stopped);
        assert!(state.has_process_exit);
        assert!(parse_process_output("Script failed\nError: boom", None).is_error);
    }

    #[test]
    fn parses_multiple_turns_and_preserves_raw_jsonl() {
        let raw = [
            session_meta("2026-06-01T00:00:00.000Z", "/repo/app"),
            turn_context("2026-06-01T00:00:01.000Z", "turn-1", "gpt-5.5", "/repo/app"),
            event_msg(
                "2026-06-01T00:00:02.000Z",
                serde_json::json!({"type":"user_message","turn_id":"turn-1","text":"Hello"}),
            ),
            event_msg(
                "2026-06-01T00:00:03.000Z",
                serde_json::json!({"type":"assistant_message","turn_id":"turn-1","text":"Hi"}),
            ),
            event_msg(
                "2026-06-01T00:00:04.000Z",
                token_payload("turn-1", "gpt-5.5", 100, 25, 50, 150, 100, 25, 50, 150),
            ),
            turn_context("2026-06-01T00:01:00.000Z", "turn-2", "gpt-5.5", "/repo/app"),
            event_msg(
                "2026-06-01T00:01:01.000Z",
                serde_json::json!({"type":"user_message","turn_id":"turn-2","text":"Run tests"}),
            ),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw.clone());

        assert_eq!(detail.raw_jsonl, raw);
        assert_eq!(detail.summary.turn_count, 2);
        assert_eq!(detail.summary.message_count, 3);
        assert_eq!(detail.turns[0].turn_id, "turn-1");
        assert_eq!(detail.turns[1].turn_id, "turn-2");
        assert_eq!(detail.turns[0].token_events[0].total_tokens, 150);
        assert_eq!(detail.summary.time_to_first_token_ms, Some(4000));
    }

    #[test]
    fn attaches_base_instructions_to_each_turn() {
        let raw = [
            session_meta_with_base_instructions(
                "2026-06-01T00:00:00.000Z",
                "/repo/app",
                "Use the repository instructions.",
            ),
            turn_context("2026-06-01T00:00:01.000Z", "turn-1", "gpt-5", "/repo/app"),
            turn_context("2026-06-01T00:01:00.000Z", "turn-2", "gpt-5", "/repo/app"),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);

        assert_eq!(detail.turns.len(), 2);
        assert_eq!(
            detail.turns[0].system_messages[0].text,
            "Use the repository instructions."
        );
        assert_eq!(detail.turns[1].system_messages[0].kind, "base_instructions");
    }

    #[test]
    fn parses_response_item_user_message_content() {
        let raw = [
            session_meta("2026-06-01T00:00:00.000Z", "/repo/app"),
            response_item(
                "2026-06-01T00:00:01.000Z",
                serde_json::json!({
                    "type": "message",
                    "role": "user",
                    "content": [
                        {
                            "type": "input_text",
                            "text": "# AGENTS.md instructions for /repo/app\n\n<INSTRUCTIONS>\nUse the repository instructions.\n</INSTRUCTIONS>"
                        },
                        {
                            "type": "input_text",
                            "text": "<environment_context>\n  <cwd>/repo/app</cwd>\n</environment_context>"
                        }
                    ]
                }),
            ),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);

        assert_eq!(detail.turns.len(), 1);
        assert_eq!(detail.turns[0].turn_id, UNGROUPED_TURN_ID);
        assert_eq!(detail.turns[0].user_messages.len(), 1);
        assert!(detail.turns[0].user_messages[0]
            .text
            .contains("AGENTS.md instructions"));
        assert!(detail.turns[0].user_messages[0]
            .text
            .contains("environment_context"));
    }

    #[test]
    fn deduplicates_messages_written_as_response_item_and_event_msg() {
        let raw = [
            turn_context("2026-06-01T00:00:00.000Z", "turn-1", "gpt-5", "/repo/app"),
            response_item(
                "2026-06-01T00:00:01.000Z",
                serde_json::json!({
                    "type": "message",
                    "role": "user",
                    "content": [{ "type": "input_text", "text": "Create a modal" }]
                }),
            ),
            event_msg(
                "2026-06-01T00:00:01.000Z",
                serde_json::json!({
                    "type": "user_message",
                    "message": "Create a modal"
                }),
            ),
            event_msg(
                "2026-06-01T00:00:02.000Z",
                serde_json::json!({
                    "type": "agent_message",
                    "message": "I will inspect the code first."
                }),
            ),
            response_item(
                "2026-06-01T00:00:02.000Z",
                serde_json::json!({
                    "type": "message",
                    "role": "assistant",
                    "content": [{ "type": "output_text", "text": "I will inspect the code first." }]
                }),
            ),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);

        assert_eq!(detail.turns[0].user_messages.len(), 1);
        assert_eq!(detail.turns[0].assistant_messages.len(), 1);
        assert_eq!(detail.summary.message_count, 2);
        assert!(matches!(
            detail.turns[0].items[0],
            SessionReplayItem::Message { ref raw_jsonl_line_numbers, .. }
                if raw_jsonl_line_numbers == &[2, 3]
        ));
        assert!(matches!(
            detail.turns[0].items[1],
            SessionReplayItem::Message { ref raw_jsonl_line_numbers, .. }
                if raw_jsonl_line_numbers == &[4, 5]
        ));
    }

    #[test]
    fn preserves_rollout_order_and_current_response_tool_calls() {
        let raw = [
            event_msg(
                "2026-06-01T00:00:00.000Z",
                serde_json::json!({"type":"task_started","turn_id":"turn-1"}),
            ),
            response_item(
                "2026-06-01T00:00:01.000Z",
                serde_json::json!({
                    "type": "message",
                    "role": "developer",
                    "content": [{"type":"input_text","text":"Follow AGENTS.md"}]
                }),
            ),
            response_item(
                "2026-06-01T00:00:02.000Z",
                serde_json::json!({
                    "type": "message",
                    "role": "user",
                    "content": [{"type":"input_text","text":"Run the tests"}]
                }),
            ),
            response_item(
                "2026-06-01T00:00:03.000Z",
                serde_json::json!({
                    "type":"reasoning",
                    "summary":[{"type":"summary_text","text":"I should inspect first."}]
                }),
            ),
            response_item(
                "2026-06-01T00:00:04.000Z",
                serde_json::json!({
                    "type":"function_call",
                    "name":"exec_command",
                    "call_id":"call-1",
                    "arguments":"{\"cmd\":\"pnpm test\"}"
                }),
            ),
            response_item(
                "2026-06-01T00:00:05.000Z",
                serde_json::json!({
                    "type":"function_call_output",
                    "call_id":"call-1",
                    "output":"all tests passed"
                }),
            ),
            response_item(
                "2026-06-01T00:00:06.000Z",
                serde_json::json!({
                    "type": "message",
                    "role": "assistant",
                    "content": [{"type":"output_text","text":"Done"}]
                }),
            ),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
        let turn = &detail.turns[0];

        assert_eq!(turn.system_messages[0].text, "Follow AGENTS.md");
        assert_eq!(turn.reasoning_summaries[0].text, "I should inspect first.");
        assert_eq!(turn.tool_calls[0].name, "exec_command");
        assert_eq!(turn.tool_calls[0].status.as_deref(), Some("completed"));
        assert_eq!(
            turn.tool_calls[0].output.as_deref(),
            Some("all tests passed")
        );
        assert!(
            matches!(turn.items[0], SessionReplayItem::Message { ref role, .. } if role == "developer")
        );
        assert!(
            matches!(turn.items[1], SessionReplayItem::Message { ref role, .. } if role == "user")
        );
        assert!(matches!(turn.items[2], SessionReplayItem::Reasoning { .. }));
        assert!(matches!(
            turn.items[3],
            SessionReplayItem::ToolCall { ref raw_jsonl_line_numbers, .. }
                if raw_jsonl_line_numbers == &[5, 6]
        ));
        assert!(
            matches!(turn.items[4], SessionReplayItem::Message { ref role, .. } if role == "assistant")
        );
    }

    #[test]
    fn preserves_legitimately_repeated_messages() {
        let raw = [
            response_item(
                "2026-06-01T00:00:01.000Z",
                serde_json::json!({"type":"message","role":"user","content":[{"type":"input_text","text":"Retry"}]}),
            ),
            response_item(
                "2026-06-01T00:00:02.000Z",
                serde_json::json!({"type":"message","role":"user","content":[{"type":"input_text","text":"Retry"}]}),
            ),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);

        assert_eq!(detail.turns[0].user_messages.len(), 2);
        assert_eq!(detail.turns[0].items.len(), 2);
    }

    #[test]
    fn rejects_unindexed_session_path() {
        let temp_dir = tempfile_dir();
        let db = open_database(&temp_dir.join("usage.sqlite")).unwrap();
        let error = fetch_session_detail(&db, "/tmp/not-indexed.jsonl").unwrap_err();
        assert_eq!(error, "Session file is not indexed");
    }

    #[test]
    fn uses_cached_prompt_title_in_session_detail() {
        let mut record = record("/tmp/session.jsonl");
        record.prompt_title = Some("First real request".to_string());

        let detail = parse_session_detail(record, String::new());

        assert_eq!(detail.thread_name.as_deref(), Some("First real request"));
    }

    #[test]
    fn calculates_token_deltas_from_running_totals() {
        let raw = [
            turn_context("2026-06-01T00:00:01.000Z", "turn-1", "gpt-5", "/repo/app"),
            event_msg(
                "2026-06-01T00:00:02.000Z",
                token_payload_without_last("turn-1", "gpt-5", 100, 20, 50, 150),
            ),
            event_msg(
                "2026-06-01T00:00:03.000Z",
                token_payload_without_last("turn-1", "gpt-5", 180, 40, 90, 270),
            ),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);

        assert_eq!(detail.turns[0].token_events[0].total_tokens, 150);
        assert_eq!(detail.turns[0].token_events[1].input_tokens, 80);
        assert_eq!(detail.turns[0].token_events[1].cached_input_tokens, 20);
        assert_eq!(detail.turns[0].token_events[1].output_tokens, 40);
        assert_eq!(detail.turns[0].token_events[1].total_tokens, 120);
    }

    #[test]
    fn maps_tool_output_and_patch_errors_by_call_id() {
        let raw = [
            turn_context("2026-06-01T00:00:01.000Z", "turn-1", "gpt-5", "/repo/app"),
            event_msg("2026-06-01T00:00:02.000Z", serde_json::json!({"type":"exec_command_begin","turn_id":"turn-1","call_id":"call-1","name":"exec","arguments":{"cmd":"pnpm test"}})),
            event_msg("2026-06-01T00:00:03.000Z", serde_json::json!({"type":"exec_command_end","turn_id":"turn-1","call_id":"call-1","status":"failed","output":"boom","stderr":"failed"})),
            event_msg("2026-06-01T00:00:04.000Z", serde_json::json!({"type":"patch_apply_end","turn_id":"turn-1","call_id":"patch-1","success":false,"output":"rejected"})),
        ].join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);

        assert_eq!(detail.turns[0].tool_calls.len(), 1);
        assert_eq!(
            detail.turns[0].tool_calls[0].output.as_deref(),
            Some("boom")
        );
        assert!(detail.turns[0].tool_calls[0].is_error);
        assert_eq!(
            detail.turns[0].patch_results[0].call_id.as_deref(),
            Some("patch-1")
        );
        assert!(detail.turns[0].patch_results[0].is_error);
        assert_eq!(detail.summary.error_count, 2);
    }

    #[test]
    fn merges_process_continuations_by_session_id_without_summing_poll_durations() {
        let raw = [
            turn_context("2026-08-19T13:30:58.000Z", "turn-1", "gpt-5", "/repo/app"),
            response_item(
                "2026-08-19T13:30:59.255Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-exec",
                    "name": "exec",
                    "input": "const r = await tools.exec_command({\"cmd\":\"pnpm test src/App.test.tsx && pnpm typecheck\",\"yield_time_ms\":30000}); text(r.output);"
                }),
            ),
            response_item(
                "2026-08-19T13:31:10.275Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-exec",
                    "output": [
                        {"type":"input_text","text":"Script completed\nWall time 11.0 seconds\nOutput:\n"},
                        {"type":"input_text","text":"partial test output"},
                        {"type":"input_text","text":"SESSION_ID=4"}
                    ]
                }),
            ),
            event_msg(
                "2026-08-19T13:31:10.276Z",
                token_payload(
                    "turn-1", "gpt-5", 50_000, 400, 384, 50_784, 50_000, 400, 384,
                    50_784,
                ),
            ),
            response_item(
                "2026-08-19T13:31:10.500Z",
                serde_json::json!({
                    "type": "message",
                    "role": "assistant",
                    "content": [{"type":"output_text","text":"Still waiting."}]
                }),
            ),
            response_item(
                "2026-08-19T13:31:11.300Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-write-poll",
                    "name": "exec",
                    "input": "const r = await tools.write_stdin({\"session_id\":4,\"chars\":\"\",\"yield_time_ms\":3000}); text(r);"
                }),
            ),
            response_item(
                "2026-08-19T13:31:14.300Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-write-poll",
                    "output": "Script completed\nWall time 3.0 seconds\nOutput:\n{\"session_id\":4,\"wall_time_seconds\":3.0,\"output\":\"more test output\"}"
                }),
            ),
            event_msg(
                "2026-08-19T13:31:14.301Z",
                token_payload(
                    "turn-1", "gpt-5", 55_000, 500, 1_500, 56_500, 55_000, 500, 1_500,
                    56_500,
                ),
            ),
            response_item(
                "2026-08-19T13:31:15.000Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-write-input",
                    "name": "exec",
                    "input": "const r = await tools.write_stdin({\"session_id\":4,\"chars\":\"y\\n\",\"yield_time_ms\":1000}); text(r);"
                }),
            ),
            response_item(
                "2026-08-19T13:31:16.000Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-write-input",
                    "output": "Script completed\nWall time 1.0 seconds\nOutput:\n{\"session_id\":4,\"wall_time_seconds\":1.0,\"output\":\"accepted input\"}"
                }),
            ),
            response_item(
                "2026-08-19T13:31:17.000Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-wait",
                    "name": "exec",
                    "input": "const r = await tools.wait({\"cell_id\":\"4\",\"yield_time_ms\":30000}); text(r);"
                }),
            ),
            response_item(
                "2026-08-19T13:31:28.055Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-wait",
                    "output": "Script completed\nWall time 11.0 seconds\nOutput:\n{\"exit_code\":0,\"output\":\"all tests passed\"}"
                }),
            ),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
        let turn = &detail.turns[0];

        assert_eq!(turn.tool_calls.len(), 1);
        assert_eq!(turn.items.len(), 3);
        assert_eq!(detail.summary.tool_call_count, 1);
        assert_eq!(turn.tool_calls[0].call_id.as_deref(), Some("call-exec"));
        assert_eq!(turn.tool_calls[0].status.as_deref(), Some("completed"));
        assert_eq!(turn.tool_calls[0].duration_ms, Some(28_800));
        assert!(turn.tool_calls[0]
            .output
            .as_deref()
            .unwrap()
            .contains("partial test output"));
        assert!(turn.tool_calls[0]
            .output
            .as_deref()
            .unwrap()
            .contains("more test output"));
        assert!(turn.tool_calls[0]
            .output
            .as_deref()
            .unwrap()
            .contains("› Sent: y"));
        assert!(turn.tool_calls[0]
            .output
            .as_deref()
            .unwrap()
            .contains("all tests passed"));
        assert!(!turn.tool_calls[0]
            .output
            .as_deref()
            .unwrap()
            .contains("SESSION_ID="));
        assert!(matches!(
            turn.items.get(1),
            Some(SessionReplayItem::TokenUsage { usage, .. }) if usage.total_tokens == 56_500
        ));
        assert!(matches!(
            turn.items.get(2),
            Some(SessionReplayItem::Message { text, .. }) if text == "Still waiting."
        ));
    }

    #[test]
    fn keeps_write_stdin_poll_running_without_a_process_exit() {
        let raw = [
            turn_context("2026-08-19T13:30:58.000Z", "turn-1", "gpt-5", "/repo/app"),
            response_item(
                "2026-08-19T13:30:59.000Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-exec",
                    "name": "exec",
                    "input": "const r = await tools.exec_command({\"cmd\":\"pnpm tauri dev\"}); text(r.output);"
                }),
            ),
            response_item(
                "2026-08-19T13:31:09.000Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-exec",
                    "output": "Script running with cell ID 44519\nWall time 10.0 seconds\nOutput:\nstarted"
                }),
            ),
            response_item(
                "2026-08-19T13:31:10.000Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-poll",
                    "name": "exec",
                    "input": "const r = await tools.write_stdin({session_id:44519,chars:\"\",yield_time_ms:5000}); text(r.output);"
                }),
            ),
            response_item(
                "2026-08-19T13:31:15.000Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-poll",
                    "output": [
                        {"type":"input_text","text":"Script completed\nWall time 5.0 seconds\nOutput:\n"},
                        {"type":"input_text","text":"still running"}
                    ]
                }),
            ),
        ].join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
        let tool = &detail.turns[0].tool_calls[0];

        assert_eq!(detail.turns[0].tool_calls.len(), 1);
        assert_eq!(detail.turns[0].items.len(), 1);
        assert_eq!(tool.status.as_deref(), Some("running"));
        assert_eq!(tool.completed_at, None);
        assert_eq!(tool.duration_ms, Some(16_000));
        assert!(tool.output.as_deref().unwrap().contains("still running"));
    }

    #[test]
    fn marks_write_stdin_command_failure_as_failed_and_attaches_token_usage() {
        let raw = [
            turn_context("2026-09-07T11:09:30.000Z", "turn-1", "gpt-5.5", "/repo/app"),
            response_item(
                "2026-09-07T11:09:31.000Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-start",
                    "name": "exec",
                    "input": "const r = await tools.exec_command({\"cmd\":\"pnpm tauri dev\"}); text(r.output);"
                }),
            ),
            response_item(
                "2026-09-07T11:09:41.000Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-start",
                    "output": "Script running with cell ID 4581\nWall time 10.0 seconds\nOutput:\nstarting"
                }),
            ),
            response_item(
                "2026-09-07T11:09:51.782Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-poll",
                    "name": "exec",
                    "input": "const r = await tools.write_stdin({\"session_id\":4581,\"chars\":\"\",\"yield_time_ms\":3000,\"max_output_tokens\":20000});\ntext(r.output);\n"
                }),
            ),
            event_msg(
                "2026-09-07T11:09:56.792Z",
                serde_json::json!({
                    "type": "item_completed",
                    "item": { "type": "CommandExecution", "status": "failed", "exit_code": 1 }
                }),
            ),
            response_item(
                "2026-09-07T11:09:56.793Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-poll",
                    "output": [
                        {"type":"input_text","text":"Script completed\nWall time 5.0 seconds\nOutput:\n"},
                        {"type":"input_text","text":"Error: Port 5273 is already in use"}
                    ]
                }),
            ),
            event_msg(
                "2026-09-07T11:09:56.797Z",
                serde_json::json!({
                    "type": "token_count",
                    "info": {
                        "total_token_usage": {
                            "input_tokens": 2259363,
                            "cached_input_tokens": 2177920,
                            "output_tokens": 18520,
                            "reasoning_output_tokens": 8056,
                            "total_tokens": 2277883
                        },
                        "last_token_usage": {
                            "input_tokens": 86948,
                            "cached_input_tokens": 86400,
                            "output_tokens": 53,
                            "reasoning_output_tokens": 6,
                            "total_tokens": 87001
                        }
                    }
                }),
            ),
        ]
        .join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
        let turn = &detail.turns[0];
        let tool = &turn.tool_calls[0];

        assert_eq!(turn.tool_calls.len(), 1);
        assert_eq!(tool.status.as_deref(), Some("failed"));
        assert!(tool.is_error);
        assert!(tool.completed_at.is_some());
        assert!(tool
            .output
            .as_deref()
            .unwrap()
            .contains("Error: Port 5273 is already in use"));
        assert!(tool
            .output
            .as_deref()
            .unwrap()
            .contains("Process exited with code 1"));
        assert_eq!(tool.call_id.as_deref(), Some("call-start"));
        assert!(matches!(
            turn.items.get(1),
            Some(SessionReplayItem::TokenUsage { usage, .. })
                if usage.input_tokens == 86_948
                    && usage.cached_input_tokens == 86_400
                    && usage.output_tokens == 53
                    && usage.reasoning_output_tokens == 6
                    && usage.total_tokens == 87_001
        ));
    }

    #[test]
    fn marks_a_signaled_process_as_stopped_and_records_ctrl_c_input() {
        let raw = [
            turn_context("2026-08-19T13:30:58.000Z", "turn-1", "gpt-5", "/repo/app"),
            response_item(
                "2026-08-19T13:30:59.000Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-exec",
                    "name": "exec",
                    "input": "const r = await tools.exec_command({\"cmd\":\"pnpm tauri dev\"}); text(r.output);"
                }),
            ),
            response_item(
                "2026-08-19T13:31:09.000Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-exec",
                    "output": "Script running with cell ID 44519\nWall time 10.0 seconds\nOutput:\nstarted"
                }),
            ),
            response_item(
                "2026-08-19T13:31:10.000Z",
                serde_json::json!({
                    "type": "custom_tool_call",
                    "call_id": "call-stop",
                    "name": "exec",
                    "input": "const r = await tools.write_stdin({session_id:44519,chars:\"\\u0003\"}); text(r);"
                }),
            ),
            response_item(
                "2026-08-19T13:31:11.000Z",
                serde_json::json!({
                    "type": "custom_tool_call_output",
                    "call_id": "call-stop",
                    "output": "Script completed\nWall time 1.0 seconds\nOutput:\n{\"signal\":\"SIGTERM\",\"output\":\"shutting down\"}"
                }),
            ),
        ].join("\n");

        let detail = parse_session_detail(record("/tmp/session.jsonl"), raw);
        let tool = &detail.turns[0].tool_calls[0];

        assert_eq!(detail.turns[0].tool_calls.len(), 1);
        assert_eq!(tool.status.as_deref(), Some("stopped"));
        assert_eq!(tool.duration_ms, Some(12_000));
        assert!(!tool.is_error);
        assert!(tool.output.as_deref().unwrap().contains("› Sent Ctrl+C"));
        assert!(tool.output.as_deref().unwrap().contains("SIGTERM"));
    }

    #[test]
    fn recognizes_nonzero_process_exit_codes_as_failures() {
        let output = parse_process_output(
            "Script completed\nWall time 14.2 seconds\nOutput:\n{\"exit_code\":2}",
            None,
        );

        assert_eq!(output.duration_ms, Some(14_200));
        assert!(output.is_error);
        assert!(!output.is_running);
    }

    #[test]
    fn live_replay_keeps_unchanged_turns_and_restarts_on_stale_revision_or_rewrite() {
        let home = tempfile_dir();
        let mut db = open_database(&home.join("usage.sqlite")).unwrap();
        let sessions = home.join("sessions");
        fs::create_dir(&sessions).unwrap();
        let path = sessions.join("live.jsonl");
        let path = path.to_str().unwrap();
        let at = "2026-06-01T00:00:01.000Z";
        let raw = ["one", "two"]
            .map(|id| {
                let context = turn_context(at, id, "gpt-5", "/repo/app");
                let message =
                    event_msg(at, serde_json::json!({"type":"user_message", "message":id}));
                format!("{context}\n{message}\n")
            })
            .concat();
        fs::write(path, &raw).unwrap();
        crate::scanner::scan_codex_usage(
            &mut db,
            &crate::pricing::PricingSource::embedded(),
            Some(home),
            None,
        )
        .unwrap();
        let mut cache = LiveReplay::default();
        let first = cache.fetch(&db, path, None).unwrap();
        assert_eq!(first.detail.turns.len(), 2);
        assert!(serde_json::to_value(&first)
            .unwrap()
            .get("rawJsonl")
            .is_none());
        let lines = raw.lines().collect::<Vec<_>>();
        let compressed = format!("{path}.zst");
        fs::write(&compressed, zstd::encode_all(raw.as_bytes(), 1).unwrap()).unwrap();
        for source in [path, compressed.as_str()] {
            let selected =
                crate::session_file::read_session_lines(Path::new(source), &[4, 2, 2, 0, 8], None)
                    .unwrap();
            assert_eq!(selected, [lines[3], lines[1], lines[1]].join("\n"));
        }

        let reply = event_msg(
            at,
            serde_json::json!({"type":"agent_message","message":"answer"}),
        );
        writeln!(
            fs::OpenOptions::new().append(true).open(path).unwrap(),
            "{reply}"
        )
        .unwrap();
        let delta = cache.fetch(&db, path, Some(first.revision)).unwrap();
        let offsets = cache.line_offsets(path, &[5, 1]).unwrap();
        assert_eq!(offsets, [raw.len() as u64, 0]);
        assert_eq!(
            crate::session_file::read_session_lines(Path::new(path), &[5, 1], Some(offsets))
                .unwrap(),
            format!("{reply}\n{}", lines[0]),
        );
        let prefixes = delta.prefixes.unwrap();
        assert_eq!(prefixes[0], true);
        assert_eq!(prefixes[1]["userMessages"], 1);
        assert_eq!(delta.detail.raw_jsonl, format!("{reply}\n"));
        assert_eq!(delta.detail.turns.len(), 1);
        assert_eq!(delta.detail.summary.message_count, 3);
        let full = cache.fetch(&db, path, Some(first.revision)).unwrap();
        assert!(full.prefixes.is_none());
        assert_eq!(
            full.detail.turns[1].assistant_messages,
            delta.detail.turns[0].assistant_messages
        );

        fs::write(
            path,
            format!("{}\n{reply}\n{reply}\n", raw.replace("one", "replacement")),
        )
        .unwrap();
        let replaced = cache.fetch(&db, path, Some(full.revision)).unwrap();
        assert!(replaced.prefixes.is_none());
        assert_eq!(replaced.detail.turns[0].turn_id, "replacement");

        cache.release();
        assert!(cache.cursor.is_none());
        let resumed = cache.fetch(&db, path, Some(replaced.revision)).unwrap();
        assert!(resumed.prefixes.is_none());
        assert!(resumed.revision > replaced.revision);
        assert_eq!(resumed.detail.raw_jsonl, replaced.detail.raw_jsonl);
    }

    #[test]
    fn validates_indexed_path_before_reading_file() {
        let temp_dir = tempfile_dir();
        let db_path = temp_dir.join("usage.sqlite");
        let mut db = open_database(&db_path).unwrap();
        let session_path = temp_dir.join("session.jsonl");
        let raw = turn_context("2026-06-01T00:00:01.000Z", "turn-1", "gpt-5", "/repo/app");
        let mut file = fs::File::create(&session_path).unwrap();
        write!(file, "{raw}").unwrap();
        drop(file);
        upsert_session_file_rollups(
            &mut db,
            &[SessionFileRollup {
                path: session_path.to_string_lossy().to_string(),
                modified_at_ms: 123,
                size_bytes: raw.len() as i64,
                rows: vec![],
                prompt_title: Some("Replay this session".to_string()),
                turn_count: 0,
                quota_usage: None,
            }],
            "2026-06-01T00:00:00.000Z",
        )
        .unwrap();

        let detail = fetch_session_detail(&db, &session_path.to_string_lossy()).unwrap();
        assert_eq!(detail.path, session_path.to_string_lossy());
        assert_eq!(detail.raw_jsonl, raw);
    }

    #[test]
    fn builds_agent_hierarchy_from_each_sessions_first_metadata_entry() {
        let temp_dir = tempfile_dir();
        let mut db = open_database(&temp_dir.join("usage.sqlite")).unwrap();
        let root_path = temp_dir.join("root.jsonl");
        let child_path = temp_dir.join("child.jsonl");
        let grandchild_path = temp_dir.join("grandchild.jsonl");
        let root_meta = serde_json::json!({
            "type": "session_meta",
            "payload": { "id": "root-id", "thread_source": "user", "source": "cli" }
        })
        .to_string();
        let child_meta = serde_json::json!({
            "type": "session_meta",
            "payload": {
                "id": "child-id",
                "thread_source": "subagent",
                "source": { "subagent": { "thread_spawn": {
                    "parent_thread_id": "root-id", "depth": 1,
                    "agent_path": "/root", "agent_nickname": "Curie"
                } } }
            }
        })
        .to_string();
        let grandchild_meta = serde_json::json!({
            "type": "session_meta",
            "payload": {
                "id": "grandchild-id",
                "source": { "subagent": { "thread_spawn": {
                    "parent_thread_id": "child-id", "depth": 2,
                    "agent_path": "/root"
                } } }
            }
        })
        .to_string();
        fs::write(&root_path, &root_meta).unwrap();
        fs::write(&child_path, format!("{child_meta}\n{root_meta}")).unwrap();
        fs::write(
            &grandchild_path,
            format!("{grandchild_meta}\n{child_meta}\n{root_meta}"),
        )
        .unwrap();

        let usage = |cost_usd| DailyUsageRow {
            date: "2026-06-01".to_string(),
            input_tokens: 100,
            cached_input_tokens: 20,
            output_tokens: 40,
            reasoning_output_tokens: 0,
            total_tokens: 140,
            cost_usd,
            models: BTreeMap::new(),
            projects: BTreeMap::new(),
            updated_at: "2026-06-01T00:00:00.000Z".to_string(),
        };
        let rollup =
            |path: &Path, modified_at_ms, prompt_title: &str, cost_usd| SessionFileRollup {
                path: path.to_string_lossy().to_string(),
                modified_at_ms,
                size_bytes: fs::metadata(path).unwrap().len() as i64,
                rows: vec![usage(cost_usd)],
                prompt_title: Some(prompt_title.to_string()),
                turn_count: 0,
                quota_usage: None,
            };
        upsert_session_file_rollups(
            &mut db,
            &[
                rollup(&child_path, 2, "Research task", 0.02),
                rollup(&root_path, 1, "Main task", 0.01),
                rollup(&grandchild_path, 3, "Test task", 0.03),
            ],
            "2026-06-01T00:00:00.000Z",
        )
        .unwrap();

        let detail = fetch_session_detail(&db, &child_path.to_string_lossy()).unwrap();
        assert_eq!(detail.agents.len(), 3);
        assert_eq!(detail.agents[0].session_id, "root-id");
        assert_eq!(detail.agents[0].agent_path, "/root");
        assert_eq!(detail.agents[1].session_id, "child-id");
        assert_eq!(
            detail.agents[1].parent_session_id.as_deref(),
            Some("root-id")
        );
        assert_eq!(detail.agents[1].nickname.as_deref(), Some("Curie"));
        assert_eq!(detail.agents[2].depth, 2);
        let total_cost = detail
            .agents
            .iter()
            .map(|agent| agent.cost_usd)
            .sum::<f64>();
        assert_eq!(
            detail
                .agents
                .iter()
                .map(|agent| agent.input_tokens)
                .sum::<i64>(),
            300
        );
        assert_eq!(
            detail
                .agents
                .iter()
                .map(|agent| agent.cached_input_tokens)
                .sum::<i64>(),
            60
        );
        assert_eq!(
            detail
                .agents
                .iter()
                .map(|agent| agent.output_tokens)
                .sum::<i64>(),
            120
        );
        assert!((total_cost - 0.06).abs() < 1e-9);
        crate::project_sessions::sync_index(&db, &temp_dir, "UTC").unwrap();
        // Related sessions remain available without opening their logs.
        fs::remove_file(&root_path).unwrap();
        fs::remove_file(&grandchild_path).unwrap();
        let cached = fetch_session_detail(&db, &child_path.to_string_lossy()).unwrap();
        assert_eq!(cached.agents.len(), 3);
        assert_eq!(cached.agents[0].session_id, "root-id");
        assert_eq!(cached.agents[1].nickname.as_deref(), Some("Curie"));
        assert_eq!(cached.agents[2].depth, 2);
        assert_eq!(
            cached.agents.iter().map(|agent| agent.cost_usd).sum::<f64>(),
            total_cost
        );
        // A changed rollup must still read fresh metadata until its index is synced.
        fs::write(&child_path, child_meta.replace("Curie", "Updated agent")).unwrap();
        upsert_session_file_rollups(
            &db,
            &[rollup(&child_path, 4, "Updated task", 0.04)],
            "2026-06-02T00:00:00.000Z",
        )
        .unwrap();
        let updated = fetch_session_detail(&db, &child_path.to_string_lossy()).unwrap();
        assert_eq!(updated.agents.len(), 3);
        assert_eq!(updated.agents[1].nickname.as_deref(), Some("Updated agent"));
        assert_eq!(updated.agents[1].cost_usd, 0.04);
    }

    fn tempfile_dir() -> std::path::PathBuf {
        let counter = TEMP_DIR_COUNTER.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "codex-usage-desktop-session-replay-{}-{}",
            Utc::now().timestamp_nanos_opt().unwrap(),
            counter
        ));
        fs::create_dir_all(&path).unwrap();
        path
    }

    fn record(path: &str) -> SessionRollupRecord {
        SessionRollupRecord {
            path: path.to_string(),
            modified_at_ms: 100,
            size_bytes: 200,
            rows: vec![],
            prompt_title: None,
        }
    }

    fn session_meta(timestamp: &str, cwd: &str) -> String {
        serde_json::json!({
            "timestamp": timestamp,
            "type": "session_meta",
            "payload": { "cwd": cwd, "cli_version": "1.2.3", "git": { "branch": "main" } }
        })
        .to_string()
    }

    fn session_meta_with_base_instructions(timestamp: &str, cwd: &str, text: &str) -> String {
        serde_json::json!({
            "timestamp": timestamp,
            "type": "session_meta",
            "payload": {
                "cwd": cwd,
                "cli_version": "1.2.3",
                "base_instructions": { "text": text }
            }
        })
        .to_string()
    }

    fn turn_context(timestamp: &str, turn_id: &str, model: &str, cwd: &str) -> String {
        serde_json::json!({
            "timestamp": timestamp,
            "type": "turn_context",
            "payload": { "turn_id": turn_id, "model": model, "cwd": cwd }
        })
        .to_string()
    }

    fn event_msg(timestamp: &str, payload: Value) -> String {
        serde_json::json!({
            "timestamp": timestamp,
            "type": "event_msg",
            "payload": payload
        })
        .to_string()
    }

    fn response_item(timestamp: &str, payload: Value) -> String {
        serde_json::json!({
            "timestamp": timestamp,
            "type": "response_item",
            "payload": payload
        })
        .to_string()
    }

    #[allow(clippy::too_many_arguments)]
    fn token_payload(
        turn_id: &str,
        model: &str,
        total_input: i64,
        total_cached_input: i64,
        total_output: i64,
        total_tokens: i64,
        last_input: i64,
        last_cached_input: i64,
        last_output: i64,
        last_tokens: i64,
    ) -> Value {
        serde_json::json!({
            "type": "token_count",
            "turn_id": turn_id,
            "info": {
                "model": model,
                "total_token_usage": {
                    "input_tokens": total_input,
                    "cached_input_tokens": total_cached_input,
                    "output_tokens": total_output,
                    "reasoning_output_tokens": 0,
                    "total_tokens": total_tokens
                },
                "last_token_usage": {
                    "input_tokens": last_input,
                    "cached_input_tokens": last_cached_input,
                    "output_tokens": last_output,
                    "reasoning_output_tokens": 0,
                    "total_tokens": last_tokens
                }
            }
        })
    }

    fn token_payload_without_last(
        turn_id: &str,
        model: &str,
        total_input: i64,
        total_cached_input: i64,
        total_output: i64,
        total_tokens: i64,
    ) -> Value {
        serde_json::json!({
            "type": "token_count",
            "turn_id": turn_id,
            "info": {
                "model": model,
                "total_token_usage": {
                    "input_tokens": total_input,
                    "cached_input_tokens": total_cached_input,
                    "output_tokens": total_output,
                    "reasoning_output_tokens": 0,
                    "total_tokens": total_tokens
                }
            }
        })
    }
}
