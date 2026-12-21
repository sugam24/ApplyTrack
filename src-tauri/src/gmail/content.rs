use super::*;
use base64::prelude::*;
use privacy::{Decision, Metadata};
use serde_json::Value;
const STALE: &str = "Message unavailable or privacy rules changed. Sync again.";
fn plain(part: &Value) -> Option<String> {
    if part["filename"].as_str().is_some_and(|n| !n.is_empty())
        || part["body"].get("attachmentId").is_some()
    {
        return None;
    }
    match part["mimeType"].as_str()? {
        "text/plain" => {
            let data = part["body"]["data"].as_str()?;
            if data.len() > 512 * 1024 {
                return None;
            }
            let bytes = BASE64_URL_SAFE_NO_PAD
                .decode(data.trim_end_matches('='))
                .ok()?;
            String::from_utf8(bytes).ok()
        }
        "multipart/mixed" | "multipart/alternative" | "multipart/related" => {
            part["parts"].as_array()?.iter().find_map(plain)
        }
        _ => None,
    }
}
fn read(api: &impl Api, m: &Metadata, policy: &privacy::Policy, once: bool) -> Result<String> {
    match privacy::decide(policy, m, chrono::Local::now().date_naive()).0 {
        Decision::Allowed => (),
        Decision::Review if once => (),
        _ => return Err(STALE),
    }
    let part = "mimeType,filename,body(data,attachmentId)";
    let fields = format!("id,threadId,payload({part},parts({part},parts({part},parts({part}))))");
    let v = api
        .get(
            &format!("messages/{}", m.id),
            vec![("format", "full".into()), ("fields", fields)],
        )?
        .ok_or(STALE)?;
    if v["id"] != m.id || v["threadId"] != m.thread {
        return Err(STALE);
    }
    Ok(plain(&v["payload"]).unwrap_or_default())
}
// Open the message in the connected account, not whichever account the browser lists first.
fn gmail_link(email: &str, id: &str) -> String {
    let mut url = tauri::Url::parse("https://mail.google.com/mail/").unwrap();
    url.query_pairs_mut().append_pair("authuser", email);
    url.set_fragment(Some(&format!("all/{id}")));
    url.into()
}
pub(super) fn handle(
    store: &Storage,
    client: &Client,
    control: &Control,
    s: Session,
    action: &str,
) -> Result<Summary> {
    process(store, control, &s, action, || {
        let access = oauth::Credentials::load(&s.key)?.access(client, &s.key)?;
        Ok(Google {
            client,
            access,
            control,
        })
    })
}

fn process<A: Api>(
    store: &Storage,
    control: &Control,
    s: &Session,
    action: &str,
    connect: impl FnOnce() -> Result<A>,
) -> Result<Summary> {
    let (op, key) = action.split_once(':').ok_or(STALE)?;
    let (id, item) = s
        .items
        .iter()
        .find(|(id, _)| review::fingerprint(s, id) == key)
        .ok_or(STALE)?;
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        return Err(STALE);
    }
    if op == "Open" {
        oauth::desktop_opener()
            .arg(gmail_link(&s.email, id))
            .spawn()
            .map_err(|_| "Could not open Gmail.")?;
        return with_db(store, summary);
    }
    let api = connect()?;
    if !sync::profile(&api)?.0.eq_ignore_ascii_case(&s.email) {
        return Err(STALE);
    }
    let labels = sync::label_map(&api)?;
    let v = sync::headers(&api, id)?.ok_or(STALE)?;
    let m = sync::metadata(&v, &labels).ok_or(STALE)?;
    if m.id != *id || seal(&m) != item.seal {
        return Err(STALE);
    }
    let check = |db: &Connection| -> Result<Session> {
        control.check()?;
        let latest = session(db)?.ok_or(CHANGED)?;
        if latest.key != s.key || latest.revision != s.revision {
            return Err(CHANGED);
        }
        Ok(latest)
    };
    let policy = with_db(store, |db| {
        check(db)?;
        privacy::load(db).map_err(|_| DB)
    })?;
    if !matches!(
        privacy::decide(&policy, &m, chrono::Local::now().date_naive()).0,
        Decision::Allowed | Decision::Review
    ) {
        return Err(STALE);
    }
    if op == "Inspect" {
        return with_db(store, |db| {
            check(db)?;
            let mut result = summary(db)?;
            result.sender = Some(m.from);
            Ok(result)
        });
    }
    if matches!(op, "Allow" | "Block" | "Domain") {
        if m.sent {
            return Err("For sent mail, edit recipient rules on the Privacy page.");
        }
        return with_db(store, |db| {
            check(db)?;
            let mut p = policy;
            match op {
                "Allow" => p.contacts.push(m.from),
                "Block" => p.blocked.push(m.from),
                _ => p
                    .domains
                    .push(m.from.split_once('@').ok_or(STALE)?.1.into()),
            }
            p.validate()?;
            let tx = db.unchecked_transaction().map_err(|_| DB)?;
            p.save(&tx).map_err(|_| DB)?;
            invalidate(&tx)?;
            tx.commit().map_err(|_| DB)?;
            summary(db)
        });
    }
    if !matches!(op, "Read" | "Analyze" | "Auto") {
        return Err(STALE);
    }
    let body = read(&api, &m, &policy, op == "Read")?;
    with_db(store, |db| {
        let mut latest = check(db)?;
        let mut proposal = review::suggest(db, s, &m, &body).map_err(|_| DB)?;
        if body.is_empty() {
            proposal.reason.push_str(" Subject only.");
            proposal.strong = false;
        }
        // A historical rejection predating the submission must never update a newer application.
        let active_job= db.query_row("SELECT EXISTS(SELECT 1 FROM jobs WHERE id=? AND deleted=0 AND applied<>'' AND applied<=? AND status IN ('Applied','Under review','Screening','Assessment','Interview','Final interview','No response'))",rusqlite::params![proposal.target,m.date],|r|r.get::<_,bool>(0)).map_err(|_|DB)?;
        let auto = op == "Auto"
            && (proposal.event != "Rejected" || active_job)
            && proposal.strong
            && !m.sent
            && matches!(
                proposal.event.as_str(),
                "Confirmation" | "Rejected" | "Reply"
            )
            && policy
                .contacts
                .iter()
                .any(|addr| addr.eq_ignore_ascii_case(&m.from));
        let choice = review::Choice {
            key: key.into(),
            event: proposal.event.clone(),
            target: proposal.target.clone(),
        };
        latest.items.get_mut(id).ok_or(STALE)?.proposal = Some(proposal);
        let tx = db.unchecked_transaction().map_err(|_| DB)?;
        latest.save(&tx)?;
        if auto {
            review::apply(&tx, choice)
                .map_err(|_| "Could not apply suggestion. Review it manually.")?;
        }
        tx.commit().map_err(|_| DB)?;
        summary(db)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::cell::Cell;
    struct Fixture(Cell<usize>);
    impl Api for Fixture {
        fn get(&self, path: &str, params: sync::Params) -> Result<Option<Value>> {
            assert_eq!(path, "messages/sample");
            assert!(params.contains(&("format", "full".into())));
            self.0.set(self.0.get() + 1);
            Ok(Some(
                json!({"id":"sample","threadId":"thread","payload":{"mimeType":"multipart/mixed","parts":[
 {"mimeType":"text/html","body":{"data":"aHRtbA"}},
 {"mimeType":"text/plain","filename":"secret.txt","body":{"data":"aGlkZGVu"}},
 {"mimeType":"text/plain","body":{"attachmentId":"abc","data":"aGlkZGVu"}},
 {"mimeType":"text/plain","body":{"data":"b2s"}}]}}),
            ))
        }
    }
    #[test]
    fn open_link_names_the_connected_account() {
        assert_eq!(
            gmail_link("test+jobs@example.test", "18c0ffee"),
            "https://mail.google.com/mail/?authuser=test%2Bjobs%40example.test#all/18c0ffee"
        );
    }
    #[test]
    fn unfamiliar_portal_requires_permission_and_protected_items_never_read() {
        let api = Fixture(Cell::new(0));
        let p = privacy::Policy::default();
        let mut m = Metadata {
            id: "sample".into(),
            thread: "thread".into(),
            from: "new@portal.test".into(),
            to: vec!["me@example.test".into()],
            cc: vec![],
            bcc: vec![],
            subject: "Application received".into(),
            labels: vec![],
            date: chrono::Local::now().date_naive().to_string(),
            complete: true,
            sent: false,
        };
        assert!(read(&api, &m, &p, false).is_err());
        assert_eq!(read(&api, &m, &p, true).unwrap(), "ok");
        m.bcc.push("secret@bank.test".into());
        assert!(read(&api, &m, &p, true).is_err());
        m.bcc.clear();
        m.labels.push("Private".into());
        assert!(read(&api, &m, &p, true).is_err());
        assert_eq!(api.0.get(), 1);
    }
}

#[cfg(test)]
#[path = "workflow_test.rs"]
mod workflow_test;
