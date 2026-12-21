mod content;
mod oauth;
pub(crate) use oauth::desktop_opener;
pub mod review;
mod sync;
use crate::{privacy, storage::Storage};
use reqwest::blocking::Client;
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    sync::atomic::{AtomicBool, Ordering},
    time::Duration,
};
use sync::Api;
use tauri::Manager;
type Result<T> = std::result::Result<T, &'static str>;
const DB: &str = "ApplyTrack data is not open. Restart ApplyTrack and try again.";
const CHANGED: &str = "Sync stopped because your settings changed. Try again.";
#[derive(Default)]
pub struct Control {
    busy: AtomicBool,
    cancel: AtomicBool,
}
impl Control {
    pub fn stop(&self) {
        self.cancel.store(true, Ordering::SeqCst)
    }
    fn check(&self) -> Result<()> {
        if self.cancel.load(Ordering::SeqCst) {
            Err("Cancelled. Previous checkpoint preserved.")
        } else {
            Ok(())
        }
    }
}

#[derive(Clone, Serialize, Deserialize)]
struct Candidate {
    date: chrono::NaiveDate,
    review: bool,
    #[serde(default)]
    thread: String,
    #[serde(default)]
    seal: String,
    #[serde(default)]
    proposal: Option<review::Proposal>,
}
#[derive(Clone, Serialize, Deserialize)]
pub struct Session {
    key: String,
    email: String,
    checkpoint: Option<String>,
    // Full-scan progress is valid only for a stable history watermark and local date.
    #[serde(default)]
    partial: Option<(String, chrono::NaiveDate)>,
    last: Option<String>,
    items: BTreeMap<String, Candidate>,
    excluded: usize,
    schedule: String,
    revision: u64,
}
impl Session {
    fn new(email: String) -> Self {
        Self {
            email,
            key: uuid::Uuid::new_v4().to_string(),
            checkpoint: None,
            partial: None,
            last: None,
            items: BTreeMap::new(),
            excluded: 0,
            schedule: "Manual".into(),
            revision: 0,
        }
    }
    fn save(&self, db: &Connection) -> Result<()> {
        db.execute(
            "INSERT OR REPLACE INTO gmail_session VALUES(1,?)",
            [serde_json::to_string(self).map_err(|_| DB)?],
        )
        .map_err(|_| DB)?;
        Ok(())
    }
    pub fn forget(&self) {
        let _ = oauth::remove(&self.key);
    }
}
pub fn session(db: &Connection) -> Result<Option<Session>> {
    let value: Option<String> = db
        .query_row("SELECT state FROM gmail_session", [], |r| r.get(0))
        .optional()
        .map_err(|_| DB)?;
    value
        .map(|s| serde_json::from_str(&s).map_err(|_| DB))
        .transpose()
}
pub fn invalidate(db: &Connection) -> Result<()> {
    if let Some(mut s) = session(db)? {
        s.items.clear();
        s.checkpoint = None;
        s.partial = None;
        s.last = None;
        s.excluded = 0;
        s.revision += 1;
        s.save(db)?;
    }
    Ok(())
}

#[derive(Serialize, Default)]
pub struct Summary {
    entries: Vec<review::Entry>,
    imported: Vec<review::Imported>,
    sender: Option<String>,
    partial: bool,
    connected: bool,
    last: Option<String>,
    allowed: usize,
    review: usize,
    excluded: usize,
    schedule: String,
}
fn summary(db: &Connection) -> Result<Summary> {
    let imported = review::imported(db).map_err(|_| DB)?;
    let Some(s) = session(db)? else {
        return Ok(Summary {
            imported,
            ..Summary::default()
        });
    };
    let entries = review::entries(db, &s).map_err(|_| DB)?;
    let review = entries.iter().filter(|i| i.review).count();
    Ok(Summary {
        allowed: entries.len() - review,
        entries,
        imported,
        sender: None,
        partial: s.partial.is_some(),
        connected: true,
        last: s.last,

        review,
        excluded: s.excluded,
        schedule: s.schedule,
    })
}

struct Google<'a> {
    client: &'a Client,
    access: String,
    control: &'a Control,
}
// An empty partial response to messages.list can have no JSON at all.
// Other endpoints require data, particularly historyId for checkpoint advancement.
fn empty_page(path: &str) -> Result<Option<serde_json::Value>> {
    if path == "messages" {
        Ok(Some(serde_json::json!({"messages":[]})))
    } else {
        Err(sync::INVALID)
    }
}
impl Api for Google<'_> {
    fn get(&self, path: &str, params: sync::Params) -> Result<Option<serde_json::Value>> {
        let url = format!("https://gmail.googleapis.com/gmail/v1/users/me/{path}");
        for attempt in 0..3 {
            self.control.check()?;
            let response = self
                .client
                .get(&url)
                .query(&params)
                .bearer_auth(&self.access)
                .send();
            if let Ok(r) = response {
                match r.status().as_u16() {
                    200 => return r.json().map(Some).map_err(|_| sync::INVALID),
                    404 => return Ok(None),
                    401 => return Err("Authorization failed. Reconnect your test account."),
                    403 => return Err("Gmail denied the request. Check API access and quota."),
                    429 | 500..=599 => (),
                    204 => return empty_page(path),
                    400 => {
                        return Err(match path {
                            "messages" => "Gmail could not process the message search (HTTP 400).",
                            "labels" => "Gmail could not process the label request (HTTP 400).",
                            "history" => "Gmail could not process the history request (HTTP 400).",
                            "profile" => "Gmail could not process the profile request (HTTP 400).",
                            _ => {
                                "Gmail could not process the individual message request (HTTP 400)."
                            }
                        })
                    }
                    _ => return Err("Unexpected Gmail response. Retry the operation."),
                }
            }
            if attempt < 2 {
                std::thread::sleep(Duration::from_millis(500 << attempt));
            }
        }
        Err(oauth::OFFLINE)
    }
}

fn with_db<T>(store: &Storage, f: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
    let guard = store.0.lock().map_err(|_| DB)?;
    f(&guard.as_ref().ok_or(DB)?.db)
}

fn seal(m: &privacy::Metadata) -> String {
    use sha2::{Digest, Sha256};
    format!(
        "{:x}",
        Sha256::digest(format!("{}\0{}\0{}\0{}", m.id, m.thread, m.from, m.subject))
    )
}
fn work(app: &tauri::AppHandle, action: &str) -> Result<Summary> {
    let control = app.state::<Control>();
    let store = app.state::<Storage>();
    if action == "Status" {
        return with_db(&store, summary);
    }
    if action == "Cancel" {
        control.cancel.store(true, Ordering::SeqCst);
        return with_db(&store, summary);
    }
    if control.busy.swap(true, Ordering::SeqCst) {
        return Err("A Gmail operation is already running.");
    }
    struct Reset<'a>(&'a AtomicBool);
    impl Drop for Reset<'_> {
        fn drop(&mut self) {
            self.0.store(false, Ordering::SeqCst)
        }
    }
    let _reset = Reset(&control.busy);
    control.cancel.store(false, Ordering::SeqCst);
    let (current, policy) = with_db(&store, |db| {
        Ok((session(db)?, privacy::load(db).map_err(|_| DB)?))
    })?;
    let client = Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|_| oauth::OFFLINE)?;
    if action == "Connect" || action == "Reconnect" {
        // Reconnect renews an expired or revoked grant for the same account and keeps
        // the checkpoint, pending queue and imports. Connect starts a new session.
        let existing = match (action, current) {
            ("Connect", Some(_)) => return Err("Disconnect the current account first."),
            ("Reconnect", None) => return Err("Connect a Gmail test account first."),
            (_, current) => current,
        };
        let (credentials, access, expected) = oauth::connect(&client, &control)?;
        let api = Google {
            client: &client,
            access,
            control: &control,
        };
        let verified = sync::profile(&api);
        if !verified.as_ref().is_ok_and(|(email, _)| {
            email.eq_ignore_ascii_case(&expected)
                && existing
                    .as_ref()
                    .is_none_or(|s| email.eq_ignore_ascii_case(&s.email))
        }) {
            let _ = credentials.revoke(&client);
            return Err(if existing.is_some() {
                "Sign in with the same test account that is already connected."
            } else {
                "Could not verify the selected test account. Check Google permissions before retrying."
            });
        }
        if let Err(cancelled) = control.check() {
            // Do not leave an unused grant at Google after the user cancelled.
            let _ = credentials.revoke(&client);
            return Err(cancelled);
        }
        if let Some(session) = existing {
            let still = with_db(&store, |db| {
                Ok(self::session(db)?.is_some_and(|s| s.key == session.key))
            })?;
            if !still {
                let _ = credentials.revoke(&client);
                return Err(CHANGED);
            }
            credentials.save(&session.key)?;
        } else {
            let account = Session::new(expected);
            credentials.save(&account.key)?;
            let saved = with_db(&store, |db| account.save(db));
            if saved.is_err() {
                account.forget();
            }
            saved?;
        }
    } else {
        let mut s = current.ok_or("Connect a Gmail test account first.")?;
        match action {
            "Manual" | "Startup" | "Every15" => {
                s.schedule = action.to_string();
                with_db(&store, |db| {
                    let mut active = session(db)?.ok_or(CHANGED)?;
                    if active.key != s.key {
                        return Err(CHANGED);
                    }
                    active.schedule = s.schedule;
                    active.save(db)
                })?;
            }
            "Revoke" | "Disconnect" => {
                if action == "Revoke" {
                    oauth::Credentials::load(&s.key)?.revoke(&client)?;
                }
                oauth::remove(&s.key)?;
                with_db(&store, |db| {
                    db.execute("DELETE FROM gmail_session", []).map_err(|_| DB)
                })?;
            }
            "Sync" => {
                let access = oauth::Credentials::load(&s.key)?.access(&client, &s.key)?;
                let api = Google {
                    client: &client,
                    access,
                    control: &control,
                };
                let persist = |state: &Session| {
                    with_db(&store, |db| {
                        control.check()?;
                        let latest = session(db)?.ok_or(CHANGED)?;
                        if latest.key != s.key || latest.revision != s.revision {
                            return Err(CHANGED);
                        }
                        state.save(db)
                    })
                };
                let updated = sync::scan(&api, &s, &policy, &control, persist)?;
                persist(&updated)?;
            }
            _ if action.contains(':') => {
                return content::handle(&store, &client, &control, s, action)
            }
            _ => return Err("Unsupported Gmail action."),
        }
    }
    with_db(&store, summary)
}

#[tauri::command]
pub async fn gmail(app: tauri::AppHandle, action: String) -> Result<Summary> {
    if crate::smoke_test_enabled() {
        return Err("Gmail disabled during startup test.");
    }
    tauri::async_runtime::spawn_blocking(move || work(&app, &action))
        .await
        .map_err(|_| "Gmail operation interrupted.")?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn policy_change_purges_cached_decisions() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("../../migrations/001.sql"))
            .unwrap();
        db.execute_batch(include_str!("../../migrations/002.sql"))
            .unwrap();
        db.execute_batch(include_str!("../../migrations/007.sql"))
            .unwrap();
        db.execute_batch(include_str!("../../migrations/006.sql"))
            .unwrap();
        let mut state = Session::new("test@example.test".into());
        state.checkpoint = Some("1".into());
        state.items.insert(
            "synthetic".into(),
            Candidate {
                date: chrono::Local::now().date_naive(),
                review: false,
                thread: String::new(),
                seal: String::new(),
                proposal: None,
            },
        );
        state.save(&db).unwrap();
        invalidate(&db).unwrap();
        let fresh = session(&db).unwrap().unwrap();
        assert!(fresh.items.is_empty() && fresh.checkpoint.is_none());
        assert_ne!(state.revision, fresh.revision);
        let response = serde_json::to_string(&summary(&db).unwrap()).unwrap();
        assert!(!response.contains("example.test") && !response.contains(&state.key));
    }
}

/// The disconnected or connected status, for the UI test bridge.
#[cfg(test)]
pub(crate) fn status(store: &Storage) -> Result<Summary> {
    with_db(store, summary)
}
