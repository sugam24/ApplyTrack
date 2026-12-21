use super::{session, Session};
use crate::{academic, organizer, privacy::Metadata, storage::Result};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;

pub(super) fn fingerprint(s: &Session, id: &str) -> String {
    format!(
        "{:x}",
        Sha256::digest(format!("{}\0{id}", s.email.to_lowercase()))
    )
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Proposal {
    pub event: String,
    pub target: String,
    pub reason: String,
    pub strong: bool,
}
#[derive(Serialize)]
pub struct Entry {
    key: String,
    date: String,
    pub(super) review: bool,
    proposal: Option<Proposal>,
}
#[derive(Serialize)]
pub struct Imported {
    key: String,
    pub target: String,
    pub event: String,
    pub date: String,
}
pub fn imported(db: &Connection) -> Result<Vec<Imported>> {
    let mut stmt=db.prepare("SELECT fingerprint,target,event,received FROM mail_events WHERE undone=0 AND target<>'' ORDER BY rowid DESC")?;
    let rows = stmt.query_map([], |r| {
        Ok(Imported {
            key: r.get(0)?,
            target: r.get(1)?,
            event: r.get(2)?,
            date: r.get(3)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}
pub(super) fn entries(db: &Connection, s: &Session) -> Result<Vec<Entry>> {
    let mut stmt = db.prepare("SELECT fingerprint FROM mail_events")?;
    let done = stmt
        .query_map([], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<BTreeSet<_>>>()?;
    let mut rows = Vec::new();
    for (id, c) in &s.items {
        let key = fingerprint(s, id);
        if !done.contains(&key) {
            rows.push(Entry {
                key,
                date: c.date.to_string(),
                review: c.review,
                proposal: c.proposal.clone(),
            });
        }
    }
    rows.sort_by(|a, b| b.date.cmp(&a.date));
    Ok(rows)
}
fn normalized(text: &str) -> String {
    format!(
        " {} ",
        text.to_lowercase()
            .split(|c: char| !c.is_alphanumeric())
            .filter(|w| !w.is_empty())
            .collect::<Vec<_>>()
            .join(" ")
    )
}
fn classify(text: &str, m: &Metadata) -> &'static str {
    if m.sent {
        return "Sent";
    }
    let has = |patterns: &[&str]| patterns.iter().any(|p| text.contains(&format!(" {p} ")));
    if has(&[
        "auto reply",
        "automatic reply",
        "out of office",
        "delivery failure",
        "undeliverable",
        "do not reply to this automated message",
    ]) {
        return "Uncertain";
    }
    let mut hits = vec![];
    for (event, patterns) in [
        (
            "Rejected",
            &[
                "we will not be proceeding",
                "we will not be moving forward",
                "your application was unsuccessful",
                "we regret to inform you that your application has been rejected",
                "your application has been rejected",
                "your application has not been successful",
                "you have not been successful",
                "decided not to move forward",
                "decided not to proceed with your application",
                "decided to move forward with other candidates",
                "decided to pursue other candidates",
                "you were not selected",
                "you have not been selected",
                "unable to offer you a place",
                "unable to offer you admission",
                "the position has been filled",
            ][..],
        ),
        (
            "Offer",
            &["offer of employment", "job offer", "offer you the position"],
        ),
        (
            "Admission",
            &[
                "admission offer",
                "you have been admitted",
                "offer of admission",
            ],
        ),
        (
            "Funding",
            &[
                "funding offer",
                "offer of funding",
                "funding decision",
                "awarded funding",
                "assistantship offer",
                "scholarship award",
                "awarded the scholarship",
                "fellowship award",
            ],
        ),
        (
            "Interview",
            &[
                "interview invitation",
                "invite you to interview",
                "schedule an interview",
                "schedule your interview",
                "invite you for an interview",
                "invitation to interview",
                "would like to interview you",
            ],
        ),
        (
            "Assessment",
            &[
                "assessment invitation",
                "complete the assessment",
                "complete your assessment",
                "online assessment",
                "coding assessment",
            ],
        ),
        (
            "Documents",
            &[
                "upload your documents",
                "additional documents",
                "submit the following documents",
            ],
        ),
        (
            "Confirmation",
            &[
                "application received",
                "we have received your application",
                "your application has been received",
                "application confirmation",
                "we received your application",
                "application has been submitted",
                "application was submitted successfully",
            ],
        ),
    ] {
        if has(patterns) {
            hits.push(event)
        }
    }
    // Courtesy openings also begin most rejections and invitations.
    // They only indicate a confirmation when no other event is present.
    let courtesy = has(&[
        "thank you for applying",
        "thanks for applying",
        "thank you for your application",
    ]);
    match hits.as_slice() {
        [event] => event,
        [] if courtesy => "Confirmation",
        [] if m.subject.to_lowercase().starts_with("re:")
            && !has(&["automated", "automatic", "no reply", "autoreply"])
            && !m.from.to_lowercase().contains("noreply") =>
        {
            "Reply"
        }
        _ => "Uncertain",
    }
}
pub(super) fn suggest(db: &Connection, s: &Session, m: &Metadata, body: &str) -> Result<Proposal> {
    let clean = body
        .lines()
        .take_while(|l| {
            let l = l.trim();
            !l.starts_with('>')
                && !(l.starts_with("On ") && l.ends_with("wrote:"))
                && !l.starts_with("-----Original Message")
                && !l.starts_with("From:")
        })
        .collect::<Vec<_>>()
        .join(" ");
    let text = normalized(&format!("{} {clean}", m.subject));
    let event = classify(&text, m).to_string();
    let contains = |v: &str| {
        let n = normalized(v);
        n.len() > 3 && text.contains(&n)
    };
    let mut matches = Vec::new();
    let thread = fingerprint(s, &m.thread);
    let mut q = db.prepare(
        "SELECT DISTINCT target FROM mail_events WHERE conversation=? AND undone=0 AND target<>''",
    )?;
    for id in q.query_map([thread], |r| r.get::<_, String>(0))? {
        matches.push((5, id?, "Linked conversation"))
    }
    let mut stmt=db.prepare("SELECT id,company,title,coalesce(value,'') FROM jobs LEFT JOIN job_details ON job=id AND field='jobId' WHERE deleted=0")?;
    for job in stmt.query_map([], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
        ))
    })? {
        let (id, company, title, reference) = job?;
        if contains(&company) && contains(&reference) {
            matches.push((3, id, "Company and job ID"))
        } else if contains(&company) && contains(&title) {
            matches.push((1, id, "Company and role"))
        }
    }
    for a in academic::list(db)?.into_iter().filter(|a| !a.archived) {
        let field = |k: &str| a.body.fields.get(k).map(String::as_str).unwrap_or("");
        let reference = field("Application reference");
        // Short references such as a year are not distinctive enough to link mail.
        if reference.chars().filter(|c| c.is_alphanumeric()).count() >= 5 && contains(reference) {
            matches.push((4, a.id, "Application reference"))
        } else if a.kind == "Professor"
            && field("Email addresses")
                .split(|c: char| c.is_whitespace() || c == ',' || c == ';')
                .any(|v| {
                    if m.sent {
                        m.to.iter().any(|addr| v.eq_ignore_ascii_case(addr))
                    } else {
                        v.eq_ignore_ascii_case(&m.from)
                    }
                })
        {
            matches.push((
                if contains(field("Intake")) { 2 } else { 1 },
                a.id,
                "Professor address",
            ))
        } else if contains(&a.name) && (contains(field("Intake")) || contains(field("Cycle"))) {
            matches.push((1, a.id, "Name and intake or cycle"))
        }
    }
    matches.sort_by_key(|v| std::cmp::Reverse(v.0));
    let (target, reason, strong) = match matches.first() {
        None => ("", "No match. Add a record or choose one.", false),
        Some((rank, _, _)) if matches.get(1).is_some_and(|x| x.0 == *rank) => {
            ("", "Multiple matches. Choose a record.", false)
        }
        Some((rank, id, why)) => (
            id.as_str(),
            *why,
            *rank >= 3 && matches.iter().all(|x| x.1 == *id),
        ),
    };
    Ok(Proposal {
        target: target.into(),
        event,
        reason: reason.into(),
        strong: strong
            && ![
                " if ",
                " unless ",
                " might ",
                " may ",
                " possibly ",
                " not yet ",
                " unfortunately not ",
            ]
            .iter()
            .any(|q| text.contains(q)),
    })
}

#[derive(Deserialize)]
pub struct Choice {
    pub key: String,
    pub event: String,
    pub target: String,
}
#[derive(Default, Serialize, Deserialize)]
struct Undo {
    status: Option<(String, String)>,
    date: Option<String>,
    contact: Option<usize>,
    task: Option<organizer::Task>,
    marker: String,
}
fn next_status(kind: &str, old: &str, event: &str) -> Option<String> {
    let next = match (kind, event, old) {
        ("Job", "Confirmation", "Saved" | "Preparing") => "Applied",
        ("PhD", "Confirmation", "Shortlisted" | "Preparing") => "Submitted",
        // Scholarship "Shortlisted" follows submission, so a confirmation must not regress it.
        (
            "Scholarship",
            "Confirmation",
            "Discovered" | "Checking eligibility" | "Eligible" | "Preparing",
        ) => "Submitted",
        (
            "Job",
            "Rejected",
            "Applied" | "Under review" | "Screening" | "Assessment" | "Interview"
            | "Final interview" | "No response",
        ) => "Rejected",
        (
            "PhD",
            "Rejected",
            "Submitted" | "Under review" | "Interview" | "Waitlisted" | "No response",
        ) => "Rejected",
        (
            "Scholarship",
            "Rejected",
            "Submitted" | "Under review" | "Shortlisted" | "No response",
        ) => "Rejected",
        (
            "Professor",
            "Reply",
            "Contacted" | "Awaiting response" | "Follow-up sent" | "No response",
        ) => "Responded",
        ("Professor", "Sent", "Ready" | "Shortlisted" | "Researching") => "Contacted",
        _ => return None,
    };
    Some(next.into())
}
pub fn apply(db: &Connection, c: Choice) -> Result<()> {
    let Choice { key, target, event } = c;
    if event == "Undo" {
        return undo(db, &key);
    }
    let mut s = session(db)?.ok_or("Disconnected")?;
    let id = s
        .items
        .keys()
        .find(|id| fingerprint(&s, id) == key)
        .ok_or("Unknown message")?
        .clone();
    let item = s.items.remove(&id).unwrap();
    let date = item.date.to_string();
    let thread = fingerprint(&s, &item.thread);
    if event == "Ignore" {
        db.execute(
            "INSERT INTO mail_events VALUES(?,?,'','Ignore',?,'',0)",
            params![key, thread, date],
        )?;
    } else {
        if item.proposal.is_none()
            || !matches!(
                event.as_str(),
                "Confirmation"
                    | "Reply"
                    | "Sent"
                    | "Rejected"
                    | "Interview"
                    | "Assessment"
                    | "Documents"
                    | "Offer"
                    | "Admission"
                    | "Funding"
                    | "Uncertain"
            )
        {
            return Err("Review required".into());
        }
        let mut u = Undo {
            marker: uuid::Uuid::new_v4().to_string(),
            ..Default::default()
        };
        let job: bool = db.query_row(
            "SELECT EXISTS(SELECT 1 FROM jobs WHERE id=? AND deleted=0)",
            [&target],
            |r| r.get(0),
        )?;
        if job {
            let (old, applied): (String, String) = db.query_row(
                "SELECT status,applied FROM jobs WHERE id=?",
                [&target],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )?;
            if let Some(next) = next_status("Job", &old, &event) {
                db.execute("UPDATE jobs SET status=? WHERE id=?", params![next, target])?;
                u.status = Some((old, next));
                if applied.is_empty() && event == "Confirmation" {
                    db.execute(
                        "UPDATE jobs SET applied=? WHERE id=?",
                        params![date, target],
                    )?;
                    u.date = Some(date.clone());
                }
            }
            db.execute(
                "INSERT INTO history(job,event) VALUES(?,?)",
                params![target, format!("Gmail · {event} · {date}")],
            )?;
        } else {
            let mut a = academic::list(db)?
                .into_iter()
                .find(|a| a.id == target && !a.archived)
                .ok_or("Missing record")?;
            if let Some(next) = next_status(&a.kind, &a.status, &event) {
                u.status = Some((a.status, next.clone()));
                a.status = next;
                if matches!(a.kind.as_str(), "PhD" | "Scholarship")
                    && event == "Confirmation"
                    && a.body
                        .fields
                        .get("Submitted on")
                        .is_none_or(String::is_empty)
                {
                    a.body.fields.insert("Submitted on".into(), date.clone());
                    u.date = Some(date.clone());
                }
            }
            if a.kind == "Professor" && matches!(event.as_str(), "Reply" | "Sent") {
                u.contact = Some(a.body.contacts.len());
                a.body.contacts.push(academic::Contact {
                    date: date.clone(),
                    direction: event.clone(),
                    notes: format!("Gmail · {}", &u.marker[..8]),
                });
            }
            academic::save(db, a)?;
        }
        if matches!(event.as_str(), "Interview" | "Assessment" | "Documents") {
            let mut plan = organizer::plan(db)?;
            let task = organizer::Task {
                id: u.marker.clone(),
                target: target.clone(),
                title: format!("Review Gmail · {event}"),
                kind: "Task".into(),
                zone: String::new(),
                due: chrono::Local::now().date_naive().to_string(),
                notes: String::new(),
                place: String::new(),
                minutes: 0,
            };
            plan.tasks.push(task);
            plan.save(db)?;
            u.task = plan.tasks.pop();
        }
        db.execute(
            "INSERT INTO mail_events VALUES(?,?,?,?,?,?,0)",
            params![key, thread, target, event, date, serde_json::to_string(&u)?],
        )?;
    }
    s.revision += 1;
    s.save(db)?;
    Ok(())
}
fn undo(db: &Connection, key: &str) -> Result<()> {
    let (target,event,date,json):(String,String,String,String)=db.query_row("SELECT target,event,received,undo FROM mail_events WHERE fingerprint=? AND undone=0 AND target<>''",[key],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?)))?;
    let u: Undo = serde_json::from_str(&json)?;
    if let Some(task) = u.task {
        let mut plan = organizer::plan(db)?;
        if !plan.marks.contains_key(&task.id) {
            plan.tasks.retain(|t| t != &task);
            plan.save(db)?;
        }
    }
    let job: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM jobs WHERE id=?)",
        [&target],
        |r| r.get(0),
    )?;
    if job {
        if let Some((old, next)) = u.status {
            // Keep the submission date if a later stage now relies on it.
            db.execute(
                "UPDATE jobs SET status=?, applied=CASE WHEN applied=? THEN '' ELSE applied END WHERE id=? AND status=?",
                params![old, u.date, target, next],
            )?;
        }
        db.execute(
            "INSERT INTO history(job,event) VALUES(?,?)",
            params![target, format!("Undid Gmail · {event} · {date}")],
        )?;
    } else {
        let mut a = academic::list(db)?
            .into_iter()
            .find(|a| a.id == target)
            .ok_or("Missing record")?;
        if let Some((old, next)) = u.status {
            if a.status == next {
                a.status = old;
                if u.date.is_some() && a.body.fields.get("Submitted on") == u.date.as_ref() {
                    a.body.fields.remove("Submitted on");
                }
            }
        }
        if u.contact.is_some() {
            let marker = format!("Gmail · {}", u.marker.get(..8).ok_or("Missing marker")?);
            if let Some(i) = a
                .body
                .contacts
                .iter()
                .position(|c| c.notes == marker && c.direction == event && c.date == date)
            {
                a.body.contacts.remove(i);
            }
        }
        academic::save(db, a)?;
    }
    db.execute("UPDATE mail_events SET undone=1 WHERE fingerprint=?", [key])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gmail::Candidate;
    fn database() -> Connection {
        initialize(Connection::open_in_memory().unwrap())
    }
    fn initialize(db: Connection) -> Connection {
        for sql in [
            include_str!("../../migrations/001.sql"),
            include_str!("../../migrations/002.sql"),
            include_str!("../../migrations/003.sql"),
            include_str!("../../migrations/004.sql"),
            include_str!("../../migrations/005.sql"),
            include_str!("../../migrations/006.sql"),
            include_str!("../../migrations/007.sql"),
        ] {
            db.execute_batch(sql).unwrap()
        }
        db.execute_batch("INSERT INTO jobs VALUES('test','Example Ltd','Engineer','Applied','2026-01-01',0); INSERT INTO job_details VALUES('test','jobId','AB-123')").unwrap();
        db
    }
    fn message() -> Metadata {
        Metadata {
            id: "a".into(),
            thread: "t".into(),
            subject: "Your application".into(),
            from: "jobs@portal.test".into(),
            to: vec!["me@example.test".into()],
            cc: vec![],
            bcc: vec![],
            sent: false,
            complete: true,
            labels: vec![],
            date: "2026-01-03".into(),
        }
    }
    fn queue(db: &Connection, s: &mut Session, m: &Metadata, event: &str) -> Result<Choice> {
        let key = fingerprint(s, &m.id);
        s.items.insert(
            m.id.clone(),
            Candidate {
                date: m.date.parse()?,
                thread: m.thread.clone(),
                seal: super::super::seal(m),
                review: false,
                proposal: Some(Proposal {
                    event: event.into(),
                    target: "test".into(),
                    reason: "test".into(),
                    strong: true,
                }),
            },
        );
        s.save(db)?;
        Ok(Choice {
            key,
            target: "test".into(),
            event: event.into(),
        })
    }
    #[test]
    fn undo_after_encrypted_restart_preserves_later_interview_date() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("test.db");
        let open = || -> Result<Connection> {
            let db = Connection::open(&path)?;
            db.pragma_update(None, "key", "synthetic-test-only")?;
            Ok(db)
        };
        let db = initialize(open()?);
        db.execute("UPDATE jobs SET status='Saved', applied=''", [])?;
        let mut s = Session::new("me@example.test".into());
        let m = message();
        let c = queue(&db, &mut s, &m, "Confirmation")?;
        let key = c.key.clone();
        let tx = db.unchecked_transaction()?;
        apply(&tx, c)?;
        tx.commit()?;
        drop(db);
        let db = open()?;
        assert_eq!(imported(&db)?.len(), 1);
        assert_eq!(
            db.query_row("SELECT applied FROM jobs WHERE status='Applied'", [], |r| r
                .get::<_, String>(0))?,
            m.date
        );
        db.execute("UPDATE jobs SET status='Interview'", [])?;
        undo(&db, &key)?;
        drop(db);
        let db = open()?;
        assert!(imported(&db)?.is_empty());
        assert_eq!(
            db.query_row(
                "SELECT applied FROM jobs WHERE status='Interview'",
                [],
                |r| r.get::<_, String>(0)
            )?,
            m.date
        );
        assert!(entries(&db, &s)?.is_empty());
        Ok(())
    }
    #[test]
    fn ambiguity_quoted_history_and_contradiction() -> Result<()> {
        let db = database();
        let s = Session::new("me@example.test".into());
        let m = message();
        let p = suggest(
            &db,
            &s,
            &m,
            "Example Ltd AB-123. Your application was unsuccessful.\n> Application received",
        )?;
        assert_eq!(p.event, "Rejected");
        assert_eq!(p.target, "test");
        assert!(p.strong);
        let p = suggest(
            &db,
            &s,
            &m,
            "Application received. Your application was unsuccessful.",
        )?;
        assert_eq!(p.event, "Uncertain");
        db.execute_batch(
            "INSERT INTO jobs VALUES('other','Example Ltd','Engineer','Applied','2026-02-01',0)",
        )?;
        assert_eq!(suggest(&db, &s, &m, "Example Ltd Engineer")?.target, "");
        Ok(())
    }
    #[test]
    fn synthetic_corpus_classification() {
        let m = message();
        let cases = [
            ("Application received", "Thank you for applying to Example Ltd.", "Confirmation"),
            ("Your application", "Thank you for your application. We received your application for AB-123.", "Confirmation"),
            ("Update", "Thank you for applying. After review we have decided not to move forward.", "Rejected"),
            ("Update", "Thank you for your interest. We decided to move forward with other candidates.", "Rejected"),
            ("Update", "Thanks for applying. Unfortunately you were not selected for this role.", "Rejected"),
            ("Admission decision", "We are unable to offer you admission this year.", "Rejected"),
            ("Next steps", "Thank you for applying! We would like to interview you next week.", "Interview"),
            ("Next steps", "Please complete the online assessment within five days.", "Assessment"),
            ("PhD application received", "We have received your application. Information on funding is online.", "Confirmation"),
            ("Funding decision", "We are pleased to share your funding offer.", "Funding"),
            ("Update", "Application received. Your application was unsuccessful.", "Uncertain"),
            ("Update", "Out of office. Thank you for applying.", "Uncertain"),
            ("Update", "Thank you for your interest in our team.", "Uncertain"),
            ("Re: Research question", "Happy to talk next week.", "Reply"),
        ];
        for (subject, body, expected) in cases {
            let text = normalized(&format!("{subject} {body}"));
            let mut msg = m.clone();
            msg.subject = subject.into();
            assert_eq!(classify(&text, &msg), expected, "{subject}: {body}");
        }
        let mut sent = m.clone();
        sent.sent = true;
        assert_eq!(classify(" thank you for applying ", &sent), "Sent");
    }
    #[test]
    fn short_academic_reference_is_not_a_strong_match() -> Result<()> {
        const UNI: &str = "00000000-0000-4000-8000-000000000001";
        const PHD: &str = "00000000-0000-4000-8000-000000000002";
        let db = database();
        let s = Session::new("me@example.test".into());
        let record = |id: &str, kind: &str, status: &str, links: Vec<String>, reference: &str| {
            let mut r = academic::Record {
                id: id.into(),
                kind: kind.into(),
                name: "Synthetic".into(),
                status: status.into(),
                archived: false,
                links,
                body: Default::default(),
                serial: 0,
            };
            if !reference.is_empty() {
                r.body.fields.insert("Application reference".into(), reference.into());
            }
            r
        };
        academic::save(&db, record(UNI, "University", "Applying", vec![], ""))?;
        academic::save(&db, record(PHD, "PhD", "Submitted", vec![UNI.into()], "2026"))?;
        let m = message();
        let p = suggest(&db, &s, &m, "Your 2026 application has been received.")?;
        assert_eq!(p.target, "");
        academic::save(
            &db,
            record(PHD, "PhD", "Submitted", vec![UNI.into()], "GRAD-2026-0042"),
        )?;
        let p = suggest(&db, &s, &m, "Reference GRAD-2026-0042 has been received.")?;
        assert_eq!((p.target.as_str(), p.strong), (PHD, true));
        Ok(())
    }
    #[test]
    fn academic_transitions_never_regress() {
        assert_eq!(next_status("Scholarship", "Shortlisted", "Confirmation"), None);
        assert_eq!(next_status("Scholarship", "Checking eligibility", "Confirmation").as_deref(), Some("Submitted"));
        assert_eq!(next_status("Scholarship", "Shortlisted", "Rejected").as_deref(), Some("Rejected"));
        assert_eq!(next_status("PhD", "Admitted", "Rejected"), None);
        assert_eq!(next_status("PhD", "Rejected", "Confirmation"), None);
        assert_eq!(next_status("Job", "Rejected", "Confirmation"), None);
        assert_eq!(next_status("Job", "Offer", "Rejected"), None);
        assert_eq!(next_status("Job", "No response", "Rejected").as_deref(), Some("Rejected"));
        assert_eq!(next_status("PhD", "No response", "Rejected").as_deref(), Some("Rejected"));
        assert_eq!(next_status("Professor", "Not interested", "Reply"), None);
    }
    #[test]
    fn replay_five_times_late_confirmation_manual_edit_and_undo() -> Result<()> {
        let db = database();
        let mut s = Session::new("me@example.test".into());
        let mut m = message();
        let status = || {
            db.query_row("SELECT status FROM jobs", [], |r| r.get::<_, String>(0))
                .unwrap()
        };
        let c = queue(&db, &mut s, &m, "Rejected")?;
        let key = c.key.clone();
        apply(&db, c)?;
        for _ in 0..5 {
            let c = queue(&db, &mut s, &m, "Rejected")?;
            assert!(entries(&db, &s)?.is_empty());
            let tx = db.unchecked_transaction()?;
            assert!(apply(&tx, c).is_err());
            tx.rollback()?;
        }
        assert_eq!(imported(&db)?.len(), 1);
        m.id = "b".into();
        let c = queue(&db, &mut s, &m, "Confirmation")?;
        apply(&db, c)?;
        assert_eq!(status(), "Rejected");
        db.execute("UPDATE jobs SET status='Offer'", [])?;
        undo(&db, &key)?;
        assert_eq!(status(), "Offer");
        m.id = "c".into();
        let c = queue(&db, &mut s, &m, "Interview")?;
        let key = c.key.clone();
        apply(&db, c)?;
        assert_eq!(organizer::plan(&db)?.tasks.len(), 1);
        undo(&db, &key)?;
        assert!(organizer::plan(&db)?.tasks.is_empty());
        assert!(!serde_json::to_string(&imported(&db)?)?.contains("portal.test"));
        Ok(())
    }
}
