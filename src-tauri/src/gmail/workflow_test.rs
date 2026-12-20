// Replace only the provider transport. No OAuth, login keyring or network.
use super::*;
use crate::storage::{synthetic_workspace, Result as TestResult};
use serde_json::json;
use std::cell::Cell;

#[derive(Default)]
struct Inbox {
    offline: Cell<bool>,
    protected: Cell<bool>,
    reads: Cell<usize>,
}

impl Api for &Inbox {
    fn get(&self, path: &str, params: sync::Params) -> Result<Option<Value>> {
        if self.offline.get() {
            return Err(oauth::OFFLINE);
        }
        let list = json!([{"id":"confirmation"},{"id":"bank"},{"id":"otp"}]);
        let response = match path {
            "profile" => json!({"emailAddress":"applicant@example.test","historyId":"10"}),
            "labels" => {
                json!({"labels":[{"id":"INBOX","name":"Inbox"},{"id":"secret","name":"Private"}]})
            }
            "history" => json!({"historyId":"12","history":[{"messages":list}]}),
            "messages" => json!({"messages":list}),
            "messages/confirmation" | "messages/bank" | "messages/otp" => {
                let id = path.strip_prefix("messages/").unwrap();
                if params.contains(&("format", "full".into())) {
                    assert_eq!(id, "confirmation");
                    assert!(!self.protected.get());
                    self.reads.set(self.reads.get() + 1);
                    let body="Thank you for applying for the Software Engineer position at TechNova Solutions. Job ID: TN-2026-001. We have received your application.";
                    json!({"id":id,"threadId":"thread","payload":{"mimeType":"multipart/alternative","parts":[{"mimeType":"text/plain","body":{"data":BASE64_URL_SAFE_NO_PAD.encode(body)}}]}})
                } else {
                    assert!(params.contains(&("format", "metadata".into())));
                    let from = if id == "bank" {
                        "alerts@bank.test"
                    } else {
                        "hiring@portal.test"
                    };
                    let subject = if id == "otp" {
                        "Application received OTP 123456"
                    } else {
                        "Application received - Software Engineer at TechNova Solutions"
                    };
                    json!({"id":id,"threadId":"thread","internalDate":chrono::Utc::now().timestamp_millis().to_string(),
                        "labelIds":[if self.protected.get(){"secret"}else{"INBOX"}],
                        "payload":{"headers":[{"name":"From","value":from},{"name":"To","value":"applicant@example.test"},{"name":"Subject","value":subject}]}})
                }
            }
            _ => panic!("Unexpected provider request"),
        };
        Ok(Some(response))
    }
}

fn current(store: &Storage) -> Result<Session> {
    with_db(store, |db| session(db)?.ok_or(DB))
}
fn poll(store: &Storage, inbox: &Inbox) -> Result<Summary> {
    let policy = with_db(store, |db| privacy::load(db).map_err(|_| DB))?;
    let next = sync::scan(
        &inbox,
        &current(store)?,
        &policy,
        &Control::default(),
        |s| with_db(store, |db| s.save(db)),
    )?;
    with_db(store, |db| {
        next.save(db)?;
        summary(db)
    })
}
fn decide(store: &Storage, key: &str, event: &str) -> TestResult<()> {
    let guard = store.0.lock().unwrap();
    let tx = guard.as_ref().unwrap().db.unchecked_transaction()?;
    review::apply(
        &tx,
        review::Choice {
            key: key.into(),
            event: event.into(),
            target: "role".into(),
        },
    )?;
    tx.commit()?;
    Ok(())
}
fn stage(store: &Storage) -> Result<String> {
    with_db(store, |db| {
        db.query_row("SELECT status FROM jobs WHERE id='role'", [], |r| r.get(0))
            .map_err(|_| DB)
    })
}

#[test]
fn technova_confirmation_from_sync_to_undo() -> TestResult<()> {
    let root = tempfile::tempdir()?;
    let store = synthetic_workspace(root.path())?;
    let inbox = Inbox::default();
    let s = Session::new("applicant@example.test".into());
    let key = review::fingerprint(&s, "confirmation");
    with_db(&store, |db| {
        db.execute_batch(
            "INSERT INTO jobs VALUES('role','TechNova Solutions','Software Engineer','Saved','',0);
        INSERT INTO job_details VALUES('role','jobId','TN-2026-001');",
        )
        .map_err(|_| DB)?;
        s.save(db)
    })?;
    let first = poll(&store, &inbox)?;
    assert_eq!((first.allowed, first.review, first.excluded), (0, 1, 2));
    let action = |op: &str| {
        process(
            &store,
            &Control::default(),
            &current(&store)?,
            &format!("{op}:{key}"),
            || Ok(&inbox),
        )
    };
    assert_eq!(
        action("Inspect")?.sender.as_deref(),
        Some("hiring@portal.test")
    );
    assert!(action("Analyze").is_err());
    assert!(action("Auto").is_err());
    inbox.protected.set(true);
    assert!(action("Read").is_err());
    assert_eq!(inbox.reads.get(), 0);
    inbox.protected.set(false);
    let preview = serde_json::to_value(action("Read")?)?;
    let proposal = &preview["entries"][0]["proposal"];
    assert_eq!(proposal["event"], "Confirmation");
    assert_eq!(proposal["target"], "role");
    assert_eq!(proposal["reason"], "Company and job ID");
    assert_eq!(stage(&store)?, "Saved");
    assert!(!serde_json::to_string(&current(&store)?)?.contains("Thank you for applying"));
    decide(&store, &key, "Confirmation")?;
    assert_eq!(stage(&store)?, "Applied");
    drop(store);
    let store = synthetic_workspace(root.path())?;
    assert_eq!(stage(&store)?, "Applied");
    inbox.offline.set(true);
    assert!(poll(&store, &inbox).is_err());
    assert_eq!(current(&store)?.checkpoint.as_deref(), Some("10"));
    inbox.offline.set(false);
    for _ in 0..5 {
        let result = poll(&store, &inbox)?;
        assert!(result.entries.is_empty());
        assert_eq!(result.imported.len(), 1);
    }
    assert_eq!(current(&store)?.checkpoint.as_deref(), Some("12"));
    decide(&store, &key, "Undo")?;
    assert_eq!(stage(&store)?, "Saved");
    let after = poll(&store, &inbox)?;
    assert!(after.imported.is_empty() && after.entries.is_empty());
    assert_eq!(inbox.reads.get(), 1);
    Ok(())
}
