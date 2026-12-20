use super::{Control, Result, Session};
use crate::privacy::{self, Decision, Metadata, Policy};
use chrono::{Local, NaiveDate};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};

pub const INVALID: &str = "Gmail returned incomplete data. Retry sync.";
pub type Params = Vec<(&'static str, String)>;
pub trait Api {
    // Only 404 maps to None. All other failures must stop checkpoint advancement.
    fn get(&self, path: &str, params: Params) -> Result<Option<Value>>;
}
pub fn profile(api: &impl Api) -> Result<(String, String)> {
    let v = api
        .get("profile", vec![("fields", "emailAddress,historyId".into())])?
        .ok_or(INVALID)?;
    Ok((string(&v, "emailAddress")?, string(&v, "historyId")?))
}
fn string(v: &Value, k: &str) -> Result<String> {
    v[k].as_str()
        .filter(|s| !s.is_empty())
        .map(String::from)
        .ok_or(INVALID)
}
fn array<'a>(v: &'a Value, k: &str) -> Result<&'a [Value]> {
    match v.get(k) {
        None => Ok(&[]),
        Some(Value::Array(a)) => Ok(a),
        _ => Err(INVALID),
    }
}
fn next(v: &Value, seen: &mut BTreeSet<String>) -> Result<Option<String>> {
    if !v.is_object() {
        return Err(INVALID);
    }
    if v.get("nextPageToken").is_none() {
        return Ok(None);
    }
    let token = string(v, "nextPageToken")?;
    if !seen.insert(token.clone()) {
        return Err(INVALID);
    }
    Ok(Some(token))
}
fn addresses(headers: &[Value], key: &str) -> Option<Vec<String>> {
    let mut out = Vec::new();
    for h in headers {
        if !h["name"].as_str()?.eq_ignore_ascii_case(key) {
            continue;
        }
        let list = mailparse::addrparse(h["value"].as_str()?).ok()?;
        if list.is_empty() {
            return None;
        }
        for a in list.iter() {
            let mailparse::MailAddr::Single(one) = a else {
                return None;
            };
            out.push(one.addr.clone());
        }
    }
    Some(out)
}

pub(super) fn metadata(v: &Value, labels: &BTreeMap<String, String>) -> Option<Metadata> {
    let h = v["payload"]["headers"].as_array()?;
    let mut from = addresses(h, "from")?;
    if from.len() != 1 {
        return None;
    }
    let mut subjects = h.iter().filter(|x| {
        x["name"]
            .as_str()
            .is_some_and(|n| n.eq_ignore_ascii_case("subject"))
    });
    let subject = subjects.next()?["value"].as_str()?.to_owned();
    if subjects.next().is_some() || subject.contains("=?") {
        return None;
    }
    let date = chrono::DateTime::from_timestamp_millis(v["internalDate"].as_str()?.parse().ok()?)?
        .with_timezone(&Local)
        .date_naive()
        .to_string();
    let mut names = Vec::new();
    let mut sent = false;
    for id in v["labelIds"].as_array()? {
        let id = id.as_str()?;
        if matches!(id, "SPAM" | "TRASH" | "DRAFT") {
            return None;
        }
        sent |= id == "SENT";
        names.push(id.to_string());
        names.push(labels.get(id)?.clone());
    }
    Some(Metadata {
        id: v["id"].as_str()?.into(),
        thread: v["threadId"].as_str()?.into(),
        from: from.pop()?,
        subject,
        date,
        labels: names,
        sent,
        complete: true,
        to: addresses(h, "to")?,
        cc: addresses(h, "cc")?,
        bcc: addresses(h, "bcc")?,
    })
}

fn query(policy: &Policy, today: NaiveDate) -> Result<String> {
    let (first, last) = policy.range(today)?;
    let mut terms=vec!["subject:(application OR interview OR recruitment OR scholarship OR doctoral OR fellowship OR PhD OR assessment OR recommendation OR offer OR admission OR funding OR assistant)".to_string()];
    for address in &policy.contacts {
        if policy
            .blocked
            .iter()
            .any(|a| a.eq_ignore_ascii_case(address))
            || policy.domains.iter().any(|d| {
                privacy::matches_domain(address.split_once('@').unwrap().1, d, policy.subdomains)
            })
        {
            continue;
        }
        terms.push(format!(
            "from:{address} to:{address} cc:{address} bcc:{address}"
        ));
    }
    for label in &policy.labels {
        if label.contains(['"', '\\']) {
            return Err("Remove quotes and backslashes from approved Gmail labels.");
        }
        terms.push(format!("label:\"{label}\""));
    }
    // Pad the preliminary date filter. The local rule engine enforces exact dates.
    let q = format!(
        "after:{} before:{} {{{}}}",
        first.and_hms_opt(0, 0, 0).unwrap().and_utc().timestamp() - 86400,
        last.min(today)
            .and_hms_opt(0, 0, 0)
            .unwrap()
            .and_utc()
            .timestamp()
            + 172800,
        terms.join(" ")
    );
    if q.len() > 5000 {
        return Err("Too many approved contacts or labels for a single Gmail search.");
    }
    Ok(q)
}

fn changes(api: &impl Api, start: &str, ids: &mut BTreeSet<String>) -> Result<Option<String>> {
    let mut seen = BTreeSet::new();
    let mut token = None;
    loop {
        let mut args = vec![
            ("startHistoryId", start.into()),
            (
                "fields",
                "nextPageToken,historyId,history(messages(id))".into(),
            ),
        ];
        if let Some(t) = token {
            args.push(("pageToken", t))
        }
        let Some(page) = api.get("history", args)? else {
            return Ok(None);
        };
        for item in array(&page, "history")? {
            for msg in array(item, "messages")? {
                ids.insert(string(msg, "id")?);
            }
        }
        token = next(&page, &mut seen)?;
        if token.is_none() {
            return Ok(Some(string(&page, "historyId")?));
        }
    }
}

fn full(api: &impl Api, q: String, ids: &mut BTreeSet<String>) -> Result<()> {
    let mut seen = BTreeSet::new();
    let mut token = None;
    loop {
        let mut params = vec![
            ("q", q.clone()),
            (
                "fields",
                "nextPageToken,resultSizeEstimate,messages(id)".into(),
            ),
            ("maxResults", "500".into()),
        ];
        if let Some(t) = token {
            params.push(("pageToken", t))
        }
        let page = api.get("messages", params)?.ok_or(INVALID)?;
        for msg in array(&page, "messages")? {
            ids.insert(string(msg, "id")?);
        }
        token = next(&page, &mut seen)?;
        if token.is_none() {
            return Ok(());
        }
    }
}

pub(super) fn label_map(api: &impl Api) -> Result<BTreeMap<String, String>> {
    let page = api
        .get("labels", vec![("fields", "labels(id,name)".into())])?
        .ok_or(INVALID)?;
    let mut labels = BTreeMap::new();
    for l in array(&page, "labels")? {
        labels.insert(string(l, "id")?, string(l, "name")?);
    }
    Ok(labels)
}
pub(super) fn headers(api: &impl Api, id: &str) -> Result<Option<Value>> {
    let mut params = vec![
        ("format", "metadata".into()),
        (
            "fields",
            "id,threadId,internalDate,labelIds,payload(headers(name,value))".into(),
        ),
    ];
    for key in ["From", "To", "Cc", "Bcc", "Subject"] {
        params.push(("metadataHeaders", key.into()))
    }
    api.get(&format!("messages/{id}"), params)
}
pub fn scan(
    api: &impl Api,
    old: &Session,
    policy: &Policy,
    control: &Control,
    mut persist: impl FnMut(&Session) -> Result<()>,
) -> Result<Session> {
    control.check()?;
    policy.validate()?;
    let today = Local::now().date_naive();
    let (account, baseline) = profile(api)?;
    if !account.eq_ignore_ascii_case(&old.email) {
        return Err("Gmail account mismatch. Disconnect and reconnect the test account.");
    }
    let labels = label_map(api)?;
    let mut ids = BTreeSet::new();
    let mut state = old.clone();
    let history = if let Some(start) = &old.checkpoint {
        changes(api, start, &mut ids)?
    } else {
        None
    };
    let full_scan = history.is_none();
    if let Some(cursor) = history {
        if !ids.is_empty() {
            let mut candidates = BTreeSet::new();
            full(api, query(policy, today)?, &mut candidates)?;
            for id in &ids {
                state.items.remove(id);
            }
            ids.retain(|id| candidates.contains(id));
        }
        state.checkpoint = Some(cursor)
    } else {
        ids.clear();
        full(api, query(policy, today)?, &mut ids)?;
        let watermark = (baseline.clone(), today);
        if old.partial.as_ref() == Some(&watermark) {
            state.items.retain(|id, _| ids.contains(id));
            ids.retain(|id| !state.items.contains_key(id));
        } else {
            state.items.clear();
        }
        state.partial = Some(watermark);
        // Keep the committed checkpoint unchanged until every candidate was checked.
        state.checkpoint = None;
    }
    let (first, last) = policy.range(today)?;
    state
        .items
        .retain(|_, item| item.date >= first && item.date <= last);
    state.excluded = 0;
    for id in ids {
        control.check()?;
        if !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
            return Err(INVALID);
        }
        state.items.remove(&id);
        let Some(v) = headers(api, &id)? else {
            continue;
        };
        let Some(m) = metadata(&v, &labels) else {
            state.excluded += 1;
            continue;
        };
        if m.id != id {
            return Err(INVALID);
        }
        match privacy::decide(policy, &m, today).0 {
            d @ (Decision::Allowed | Decision::Review) => {
                state.items.insert(
                    id,
                    super::Candidate {
                        date: m.date.parse().map_err(|_| INVALID)?,
                        review: d == Decision::Review,
                        thread: m.thread.clone(),
                        seal: super::seal(&m),
                        proposal: old
                            .items
                            .get(&m.id)
                            .filter(|c| c.seal == super::seal(&m))
                            .and_then(|c| c.proposal.clone()),
                    },
                );
                if full_scan && (state.items.len() == 1 || state.items.len() % 25 == 0) {
                    persist(&state)?
                }
            }
            _ => state.excluded += 1,
        }
    }
    control.check()?;
    if full_scan {
        state.checkpoint = Some(baseline);
    }
    state.partial = None;
    state.last = Some(chrono::Utc::now().to_rfc3339());
    Ok(state)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::cell::RefCell;
    struct Mock {
        history: bool,
        offline: bool,
        calls: RefCell<Vec<String>>,
    }
    impl Api for Mock {
        fn get(&self, path: &str, params: Params) -> Result<Option<Value>> {
            self.calls.borrow_mut().push(path.into());
            let page = params.iter().any(|(k, _)| *k == "pageToken");
            let v = match path {
                "profile" => json!({"emailAddress":"sample@example.test","historyId":"30"}),
                "labels" => {
                    json!({"labels":[{"id":"INBOX","name":"Inbox"},{"id":"hidden","name":"Private"}]})
                }
                "history" if !self.history => return Ok(None),
                "history" if !page => {
                    json!({"nextPageToken":"next","history":[{"messages":[{"id":"a"},{"id":"gone"},{"id":"other"}]}]})
                }
                "history" => {
                    json!({"historyId":"42","history":[{"messages":[{"id":"a"},{"id":"b"}]}]})
                }
                "messages" if !page => {
                    json!({"nextPageToken":"next","messages":[{"id":"a"},{"id":"b"}]})
                }
                "messages" if self.offline => return Err("offline"),
                "messages" => json!({"messages":[{"id":"a"},{"id":"c"},{"id":"d"}]}),
                "messages/a" | "messages/b" | "messages/c" | "messages/d" => {
                    assert!(params.contains(&("format", "metadata".into())));
                    assert_eq!(
                        params
                            .iter()
                            .filter(|(k, _)| *k == "metadataHeaders")
                            .count(),
                        5
                    );
                    assert!(params
                        .iter()
                        .all(|(_, s)| !s.contains("body") && !s.contains("snippet")));
                    let id = path.split('/').last().unwrap();
                    let subject = if id == "b" {
                        "OTP 123456"
                    } else {
                        "Interview invitation"
                    };
                    let sender = if id == "a" {
                        "Mentor <mentor@campus.test>"
                    } else {
                        "unknown@example.test"
                    };
                    json!({"id":id,"threadId":"thread","internalDate":chrono::Utc::now().timestamp_millis().to_string(),"labelIds":[if id=="d"{"hidden"}else{"INBOX"}],"payload":{"headers":[{"name":"From","value":sender},{"name":"To","value":"me@example.test"},{"name":"Subject","value":subject}]}})
                }
                _ => panic!("unexpected API path"),
            };
            Ok(Some(v))
        }
    }
    fn api(history: bool, offline: bool) -> Mock {
        Mock {
            history,
            offline,
            calls: RefCell::new(vec![]),
        }
    }
    fn run(api: &Mock, s: &Session) -> Result<Session> {
        scan(api, s, &Policy::default(), &Control::default(), |_| Ok(()))
    }
    #[test]
    fn empty_mailbox_can_commit_and_resume_without_fetching_any_message() {
        struct Empty;
        impl Api for Empty {
            fn get(&self, path: &str, params: Params) -> Result<Option<Value>> {
                match path {
                    "messages" => {
                        assert!(params
                            .iter()
                            .any(|(k, v)| *k == "fields" && v.contains("resultSizeEstimate")));
                        super::super::empty_page(path)
                    }
                    "history" => Ok(Some(json!({"historyId":"31"}))),
                    "profile" | "labels" => api(true, false).get(path, params),
                    _ => panic!("unexpected message request"),
                }
            }
        }
        let poll = |s: &Session| {
            scan(&Empty, s, &Policy::default(), &Control::default(), |_| {
                Ok(())
            })
            .unwrap()
        };
        let first = poll(&Session::new("sample@example.test".into()));
        assert!(first.last.is_some() && first.items.is_empty());
        assert_eq!(first.checkpoint.as_deref(), Some("30"));
        assert_eq!(poll(&first).checkpoint.as_deref(), Some("31"));
        for path in ["history", "profile", "labels", "messages/a"] {
            assert!(super::super::empty_page(path).is_err());
        }
    }
    #[test]
    fn pagination_exclusions_and_expired_checkpoint() {
        let mut s = Session::new("sample@example.test".into());
        s.checkpoint = Some("expired".into());
        let mock = api(false, false);
        let next = run(&mock, &s).unwrap();
        assert_eq!(next.items.len(), 2);
        assert!(!next.items["a"].review);
        assert!(next.items["c"].review);
        assert_eq!(next.excluded, 2);
        assert_eq!(next.checkpoint.as_deref(), Some("30"));
        assert_eq!(
            mock.calls
                .borrow()
                .iter()
                .filter(|s| s.as_str() == "messages/a")
                .count(),
            1
        );
        let serialized = serde_json::to_string(&next).unwrap();
        for value in [
            "mentor@",
            "unknown@",
            "OTP",
            "123456",
            "Interview invitation",
        ] {
            assert!(!serialized.contains(value))
        }
    }
    #[test]
    fn replay_is_idempotent_and_skips_unrelated_changes() {
        let mock = api(true, false);
        let mut s = run(&mock, &Session::new("sample@example.test".into())).unwrap();
        for _ in 0..5 {
            s = run(&mock, &s).unwrap();
        }
        assert_eq!(s.items.len(), 2);
        assert_eq!(s.checkpoint.as_deref(), Some("42"));
        assert!(!mock
            .calls
            .borrow()
            .iter()
            .any(|path| path == "messages/other"));
    }
    #[test]
    fn interrupted_scan_resumes_only_at_same_watermark() {
        let mut saved = String::new();
        let old = Session::new("sample@example.test".into());
        let result = scan(
            &api(false, false),
            &old,
            &Policy::default(),
            &Control::default(),
            |state| {
                saved = serde_json::to_string(state).unwrap();
                Err("interrupted")
            },
        );
        assert!(result.is_err());
        let mut partial: Session = serde_json::from_str(&saved).unwrap();
        assert!(partial.checkpoint.is_none());
        let provider = api(false, false);
        let resumed = run(&provider, &partial).unwrap();
        assert_eq!(resumed.items.len(), 2);
        assert!(resumed.partial.is_none());
        assert!(!provider.calls.borrow().contains(&"messages/a".to_string()));
        partial.partial.as_mut().unwrap().0 = "older".into();
        run(&provider, &partial).unwrap();
        assert!(provider.calls.borrow().contains(&"messages/a".to_string()));
    }
    #[test]
    fn errors_and_cancellation_preserve_state() {
        let s = run(
            &api(false, false),
            &Session::new("sample@example.test".into()),
        )
        .unwrap();
        assert!(run(&api(true, true), &s).is_err());
        let control = Control::default();
        control.stop();
        assert!(
            scan(&api(true, false), &s, &Policy::default(), &control, |_| Ok(
                ()
            ))
            .is_err()
        );
        assert_eq!(s.checkpoint.as_deref(), Some("30"));
        assert_eq!(s.items.len(), 2);
        assert!(run(
            &api(true, false),
            &Session::new("different@example.test".into())
        )
        .is_err());
    }
}
