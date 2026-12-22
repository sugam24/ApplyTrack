//! Email templates, the log of emails the person says they sent, and links
//! saved for later. ApplyTrack never reads or sends mail: an email is only
//! written here after the person answers "Yes, I sent it".
use crate::academic;
use crate::organizer;
use crate::storage::Result;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Category {
    pub id: String,
    /// "professional" or "academic".
    pub track: String,
    pub name: String,
    #[serde(default)]
    pub position: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Template {
    pub id: String,
    pub category: String,
    pub name: String,
    pub subject: String,
    pub body: String,
    /// Days until a follow-up, or none.
    #[serde(default)]
    pub follow_up: Option<i64>,
    #[serde(default)]
    pub position: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Email {
    #[serde(default)]
    pub id: String,
    pub target: String,
    pub sent: String,
    pub recipient: String,
    /// "Category › Template" as it was called when sent, or "Written by hand".
    pub template: String,
    pub subject: String,
    pub body: String,
    /// Checksum of the CV file that went with the email, or empty.
    #[serde(default)]
    pub cv: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct SavedLink {
    #[serde(default)]
    pub id: String,
    pub kind: String,
    pub url: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub apply_by: String,
    #[serde(default)]
    pub added: String,
    #[serde(default)]
    pub record: String,
}

#[derive(Serialize, Debug, PartialEq, Default)]
pub struct Outreach {
    pub categories: Vec<Category>,
    pub templates: Vec<Template>,
    pub emails: Vec<Email>,
    pub links: Vec<SavedLink>,
}

/// What to change on the record once the person confirms the email went out.
#[derive(Deserialize, Debug)]
pub struct Sent {
    pub email: Email,
    /// New status, or empty to keep the current one.
    #[serde(default)]
    pub status: String,
    /// Follow-up date (YYYY-MM-DD), or empty.
    #[serde(default)]
    pub follow_up: String,
}

/// Storage format 12 and later.
pub fn present(db: &Connection) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='templates')",
        [],
        |r| r.get(0),
    )?)
}

pub fn list(db: &Connection) -> Result<Outreach> {
    if !present(db)? {
        return Ok(Outreach::default());
    }
    let categories = db
        .prepare("SELECT id,track,name,position FROM template_categories ORDER BY position,rowid")?
        .query_map([], |r| {
            Ok(Category {
                id: r.get(0)?,
                track: r.get(1)?,
                name: r.get(2)?,
                position: r.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let templates = db
        .prepare("SELECT id,category,name,subject,body,follow_up,position FROM templates ORDER BY position,rowid")?
        .query_map([], |r| {
            Ok(Template {
                id: r.get(0)?,
                category: r.get(1)?,
                name: r.get(2)?,
                subject: r.get(3)?,
                body: r.get(4)?,
                follow_up: r.get(5)?,
                position: r.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let emails = db
        .prepare(if crate::cvs::present(db)? {
            "SELECT id,target,sent,recipient,template,subject,body,cv FROM emails ORDER BY sent DESC,rowid DESC"
        } else {
            "SELECT id,target,sent,recipient,template,subject,body,'' FROM emails ORDER BY sent DESC,rowid DESC"
        })?
        .query_map([], |r| {
            Ok(Email {
                id: r.get(0)?,
                target: r.get(1)?,
                sent: r.get(2)?,
                recipient: r.get(3)?,
                template: r.get(4)?,
                subject: r.get(5)?,
                body: r.get(6)?,
                cv: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let links = db
        .prepare("SELECT id,kind,url,note,apply_by,added,record FROM saved_links ORDER BY added DESC,rowid DESC")?
        .query_map([], |r| {
            Ok(SavedLink {
                id: r.get(0)?,
                kind: r.get(1)?,
                url: r.get(2)?,
                note: r.get(3)?,
                apply_by: r.get(4)?,
                added: r.get(5)?,
                record: r.get(6)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Outreach {
        categories,
        templates,
        emails,
        links,
    })
}

fn require(db: &Connection) -> Result<()> {
    if present(db)? {
        Ok(())
    } else {
        Err("Templates need storage format 12".into())
    }
}

fn date(value: &str) -> Result<()> {
    chrono::NaiveDate::parse_from_str(value, "%Y-%m-%d")?;
    Ok(())
}

fn new_id(id: &str) -> Result<String> {
    if id.is_empty() {
        Ok(uuid::Uuid::new_v4().to_string())
    } else {
        uuid::Uuid::parse_str(id)?;
        Ok(id.to_owned())
    }
}

pub fn save_category(tx: &Connection, c: Category) -> Result<String> {
    require(tx)?;
    let id = new_id(&c.id)?;
    let name = c.name.trim();
    if !matches!(c.track.as_str(), "professional" | "academic") || name.is_empty() || name.len() > 120 {
        return Err("Give the category a name".into());
    }
    let clash: Option<String> = tx
        .query_row(
            "SELECT id FROM template_categories WHERE track=? AND lower(name)=lower(?) AND id<>?",
            params![c.track, name, id],
            |r| r.get(0),
        )
        .optional()?;
    if clash.is_some() {
        return Err("Choose a category name that is not used yet".into());
    }
    let position: i64 = if c.position > 0 {
        c.position
    } else {
        tx.query_row(
            "SELECT coalesce(max(position),0)+1 FROM template_categories",
            [],
            |r| r.get(0),
        )?
    };
    tx.execute(
        "INSERT INTO template_categories VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name",
        params![id, c.track, name, position],
    )?;
    Ok(id)
}

pub fn save_template(tx: &Connection, t: Template) -> Result<String> {
    require(tx)?;
    let id = new_id(&t.id)?;
    let exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM template_categories WHERE id=?)",
        [&t.category],
        |r| r.get(0),
    )?;
    if !exists {
        return Err("Choose a category for the template".into());
    }
    if t.name.trim().is_empty() || t.name.len() > 200 || t.subject.len() > 1000 || t.body.len() > 50000 {
        return Err("Give the template a name".into());
    }
    if t.follow_up.is_some_and(|d| !(1..=365).contains(&d)) {
        return Err("Follow-up days must be between 1 and 365".into());
    }
    let position: i64 = if t.position > 0 {
        t.position
    } else {
        tx.query_row("SELECT coalesce(max(position),0)+1 FROM templates", [], |r| r.get(0))?
    };
    tx.execute(
        "INSERT INTO templates VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET category=excluded.category,name=excluded.name,subject=excluded.subject,body=excluded.body,follow_up=excluded.follow_up",
        params![id, t.category, t.name.trim(), t.subject, t.body, t.follow_up, position],
    )?;
    Ok(id)
}

/// Deletes one template or a whole category with its templates. The page asks
/// first and waits a few seconds for Undo before calling this.
pub fn delete(tx: &Connection, id: &str) -> Result<()> {
    require(tx)?;
    let mut removed = tx.execute("DELETE FROM templates WHERE id=?", [id])?;
    if removed == 0 {
        tx.execute("DELETE FROM templates WHERE category=?", [id])?;
        removed = tx.execute("DELETE FROM template_categories WHERE id=?", [id])?;
    }
    if removed == 0 {
        return Err("Template not found. Reload and try again.".into());
    }
    Ok(())
}

const JOB_STAGES: [&str; 15] = [
    "Saved", "Preparing", "Applied", "Under review", "Screening", "Assessment", "Interview",
    "Final interview", "Offer", "Accepted", "Declined", "Rejected", "Withdrawn", "No response", "Expired",
];

fn status_ok(kind: &str, status: &str) -> bool {
    status.is_empty()
        || (kind == "job" && JOB_STAGES.contains(&status))
        || (kind != "job" && academic::stages(kind).is_some_and(|s| s.iter().any(|x| x == status)))
}

/// Logs an email the person sent and moves the record on: status, follow-up
/// date, and for professors a "Sent" row in their contact log.
pub fn sent(tx: &Connection, s: Sent) -> Result<()> {
    require(tx)?;
    let Sent {
        mut email,
        status,
        follow_up,
    } = s;
    date(&email.sent)?;
    if !follow_up.is_empty() {
        date(&follow_up)?;
    }
    if email.recipient.len() > 1000 || email.subject.len() > 1000 || email.body.len() > 50000 || email.template.len() > 400 {
        return Err("Email is too long to log".into());
    }
    email.id = uuid::Uuid::new_v4().to_string();
    let subject = if email.subject.trim().is_empty() {
        "(no subject)".to_owned()
    } else {
        email.subject.trim().chars().take(200).collect()
    };
    if !email.cv.is_empty() {
        let known: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM documents WHERE digest=?)", [&email.cv], |r| r.get(0))?;
        if !known {
            return Err("That CV file is no longer in ApplyTrack. Choose another.".into());
        }
    }
    let job: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM jobs WHERE id=? AND deleted=0)",
        [&email.target],
        |r| r.get(0),
    )?;
    if job {
        if !status_ok("job", &status) {
            return Err("Unknown status".into());
        }
        if !status.is_empty() {
            tx.execute(
                "UPDATE jobs SET status=?, applied=CASE WHEN applied='' AND ?='Applied' THEN ? ELSE applied END WHERE id=?",
                params![status, status, email.sent, email.target],
            )?;
        }
        if !follow_up.is_empty() {
            tx.execute(
                "INSERT INTO job_details VALUES(?,'followUp',?) ON CONFLICT(job,field) DO UPDATE SET value=excluded.value",
                params![email.target, follow_up],
            )?;
        }
        if !email.cv.is_empty() {
            // The job keeps the exact CV file sent unless one was already chosen.
            tx.execute(
                "INSERT INTO job_details VALUES(?,'cv',?) ON CONFLICT(job,field) DO NOTHING",
                params![email.target, format!("doc:{}", email.cv)],
            )?;
        }
        tx.execute(
            "INSERT INTO history(job,event) VALUES(?,?)",
            params![
                email.target,
                format!(
                    "Email sent · {subject}{}",
                    if status.is_empty() { String::new() } else { format!(" · {status}") }
                )
            ],
        )?;
    } else {
        let mut record = academic::list(tx)?
            .into_iter()
            .find(|a| a.id == email.target && !a.archived)
            .ok_or("Missing record")?;
        if !status_ok(&record.kind, &status) {
            return Err("Unknown status".into());
        }
        if !status.is_empty() {
            record.status = status.clone();
            // The day it went out, as when the status is changed anywhere else.
            if status == "Submitted" && matches!(record.kind.as_str(), "PhD" | "Scholarship") {
                let on = record.body.fields.entry("Submitted on".into()).or_default();
                if on.is_empty() {
                    *on = email.sent.clone();
                }
            }
        }
        if record.kind == "Professor" {
            record.body.contacts.push(academic::Contact {
                date: email.sent.clone(),
                direction: "Sent".into(),
                notes: format!("Email · {subject}"),
            });
            if !follow_up.is_empty() {
                record.body.fields.insert("Next follow-up".into(), follow_up.clone());
            }
        } else if !follow_up.is_empty() {
            let mut plan = organizer::plan(tx)?;
            plan.put(organizer::Task {
                id: uuid::Uuid::new_v4().to_string(),
                title: format!("Follow up · {}", record.name),
                due: follow_up.clone(),
                zone: String::new(),
                kind: "Task".into(),
                target: record.id.clone(),
                notes: format!("After the email “{subject}”"),
                place: String::new(),
                minutes: 0,
            });
            plan.save(tx)?;
        }
        academic::save(tx, record)?;
    }
    tx.execute(
        "INSERT INTO emails(id,target,sent,recipient,template,subject,body,cv) VALUES(?,?,?,?,?,?,?,?)",
        params![
            email.id,
            email.target,
            email.sent,
            email.recipient.trim(),
            email.template,
            email.subject,
            email.body,
            email.cv
        ],
    )?;
    if !email.cv.is_empty() {
        tx.execute("INSERT OR IGNORE INTO document_links VALUES(?,?)", params![email.cv, email.target])?;
    }
    Ok(())
}

fn web(url: &str) -> Result<()> {
    let parsed = tauri::Url::parse(url).map_err(|_| "Save a link that starts with https://")?;
    if !matches!(parsed.scheme(), "http" | "https")
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("Save a link that starts with https://".into());
    }
    Ok(())
}

pub fn save_link(tx: &Connection, mut l: SavedLink) -> Result<String> {
    require(tx)?;
    l.url = l.url.trim().to_owned();
    web(&l.url)?;
    if !matches!(l.kind.as_str(), "job" | "program") || l.note.len() > 5000 || l.url.len() > 2000 {
        return Err("Invalid saved link".into());
    }
    if !l.apply_by.is_empty() {
        date(&l.apply_by)?;
    }
    let id = new_id(&l.id)?;
    if l.added.is_empty() {
        l.added = chrono::Local::now().date_naive().to_string();
    }
    date(&l.added)?;
    tx.execute(
        "INSERT INTO saved_links VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,url=excluded.url,note=excluded.note,apply_by=excluded.apply_by,record=excluded.record",
        params![id, l.kind, l.url, l.note.trim(), l.apply_by, l.added, l.record],
    )?;
    Ok(id)
}

pub fn delete_link(tx: &Connection, id: &str) -> Result<()> {
    require(tx)?;
    if tx.execute("DELETE FROM saved_links WHERE id=?", [id])? != 1 {
        return Err("Saved link not found. Reload and try again.".into());
    }
    Ok(())
}

/// Removes the logged emails of a record that is being deleted for good.
pub fn forget(tx: &Connection, target: &str) -> Result<()> {
    if present(tx)? {
        tx.execute("DELETE FROM emails WHERE target=?", [target])?;
        tx.execute("UPDATE saved_links SET record='' WHERE record=?", [target])?;
    }
    Ok(())
}

/* ---------- plain text export and import ---------- */

const HEADER: &str = "ApplyTrack templates 1";
const START: &str = "=== Template";

/// Every template as one readable text file. Lines in a body that start with
/// "=" get one extra "=" so they cannot end the template early.
pub fn to_text(o: &Outreach) -> String {
    let mut out = format!("{HEADER}\n# Edit freely. Each template starts with \"{START}\"; its body follows the \"---\" line.\n");
    let names: BTreeMap<&str, &Category> = o.categories.iter().map(|c| (c.id.as_str(), c)).collect();
    for c in &o.categories {
        let inside: Vec<&Template> = o.templates.iter().filter(|t| t.category == c.id).collect();
        if inside.is_empty() {
            out.push_str(&format!("\n{START}\nTrack: {}\nCategory: {}\n(no templates yet)\n", track_label(&c.track), c.name));
        }
        for t in inside {
            let Some(cat) = names.get(t.category.as_str()) else { continue };
            out.push_str(&format!(
                "\n{START}\nTrack: {}\nCategory: {}\nName: {}\nFollow-up days: {}\nSubject: {}\n---\n",
                track_label(&cat.track),
                cat.name,
                t.name,
                t.follow_up.map(|d| d.to_string()).unwrap_or_default(),
                t.subject.replace('\n', " ")
            ));
            for line in t.body.lines() {
                if line.starts_with('=') {
                    out.push('=');
                }
                out.push_str(line);
                out.push('\n');
            }
        }
    }
    out
}

fn track_label(track: &str) -> &'static str {
    if track == "academic" {
        "Academic"
    } else {
        "Professional"
    }
}

#[derive(Debug, PartialEq)]
pub struct Parsed {
    pub track: String,
    pub category: String,
    pub template: Option<(String, String, String, Option<i64>)>,
}

pub fn from_text(text: &str) -> Result<Vec<Parsed>> {
    let mut lines = text.lines();
    if lines.next().map(str::trim) != Some(HEADER) {
        return Err("This is not an ApplyTrack templates file".into());
    }
    let mut found = Vec::new();
    let mut current: Option<(BTreeMap<String, String>, Option<String>)> = None;
    let finish = |entry: Option<(BTreeMap<String, String>, Option<String>)>, found: &mut Vec<Parsed>| -> Result<()> {
        let Some((head, body)) = entry else { return Ok(()) };
        let track = match head.get("Track").map(String::as_str) {
            Some("Academic") => "academic",
            Some("Professional") => "professional",
            _ => return Err("Each template needs Track: Professional or Academic".into()),
        };
        let category = head.get("Category").cloned().unwrap_or_default();
        if category.trim().is_empty() {
            return Err("Each template needs a Category".into());
        }
        let template = match (head.get("Name"), body) {
            (Some(name), Some(body)) if !name.trim().is_empty() => {
                let days = head.get("Follow-up days").map(|d| d.trim()).filter(|d| !d.is_empty());
                let follow = match days {
                    Some(d) => Some(d.parse::<i64>().map_err(|_| "Follow-up days must be a number")?),
                    None => None,
                };
                Some((
                    name.trim().to_owned(),
                    head.get("Subject").cloned().unwrap_or_default(),
                    body.trim_end_matches('\n').to_owned(),
                    follow,
                ))
            }
            _ => None,
        };
        found.push(Parsed {
            track: track.into(),
            category: category.trim().to_owned(),
            template,
        });
        Ok(())
    };
    for line in lines {
        if line == START {
            finish(current.take(), &mut found)?;
            current = Some((BTreeMap::new(), None));
            continue;
        }
        let Some((head, body)) = current.as_mut() else { continue };
        match body {
            Some(text) => {
                text.push_str(line.strip_prefix('=').filter(|_| line.starts_with("==")).unwrap_or(line));
                text.push('\n');
            }
            None if line == "---" => *body = Some(String::new()),
            None => {
                if let Some((k, v)) = line.split_once(": ") {
                    head.insert(k.trim().to_owned(), v.to_owned());
                }
            }
        }
    }
    finish(current.take(), &mut found)?;
    if found.len() > 2000 {
        return Err("Too many templates in one file".into());
    }
    Ok(found)
}

/// Adds templates from a text file. Categories are matched by name; a
/// template whose name is already used in its category is skipped, so
/// importing the same file twice changes nothing. Returns how many were added.
pub fn import(tx: &Connection, text: &str) -> Result<usize> {
    require(tx)?;
    let mut added = 0;
    for p in from_text(text)? {
        let existing: Option<String> = tx
            .query_row(
                "SELECT id FROM template_categories WHERE track=? AND lower(name)=lower(?)",
                params![p.track, p.category],
                |r| r.get(0),
            )
            .optional()?;
        let category = match existing {
            Some(id) => id,
            None => save_category(
                tx,
                Category {
                    id: String::new(),
                    track: p.track.clone(),
                    name: p.category.clone(),
                    position: 0,
                },
            )?,
        };
        if let Some((name, subject, body, follow_up)) = p.template {
            let taken: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM templates WHERE category=? AND lower(name)=lower(?))",
                params![category, name],
                |r| r.get(0),
            )?;
            if !taken {
                save_template(
                    tx,
                    Template {
                        id: String::new(),
                        category,
                        name,
                        subject,
                        body,
                        follow_up,
                        position: 0,
                    },
                )?;
                added += 1;
            }
        }
    }
    Ok(added)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> Outreach {
        Outreach {
            categories: vec![
                Category { id: "c1".into(), track: "professional".into(), name: "Data engineer".into(), position: 1 },
                Category { id: "c2".into(), track: "academic".into(), name: "PhD professors".into(), position: 2 },
                Category { id: "c3".into(), track: "academic".into(), name: "Empty group".into(), position: 3 },
            ],
            templates: vec![
                Template {
                    id: "t1".into(),
                    category: "c1".into(),
                    name: "Cold email".into(),
                    subject: "{role} at {company}".into(),
                    body: "Dear {first_name},\n\n=== not a header\nBest,\n{my_name}".into(),
                    follow_up: Some(7),
                    position: 1,
                },
                Template {
                    id: "t2".into(),
                    category: "c2".into(),
                    name: "First contact".into(),
                    subject: "Prospective PhD student: {research_area}".into(),
                    body: "Dear Prof. {last_name},".into(),
                    follow_up: None,
                    position: 2,
                },
            ],
            ..Default::default()
        }
    }

    #[test]
    fn text_round_trip_keeps_every_template() -> Result<()> {
        let text = to_text(&sample());
        let parsed = from_text(&text)?;
        assert_eq!(parsed.len(), 3);
        assert_eq!(parsed[0].category, "Data engineer");
        let (name, subject, body, days) = parsed[0].template.clone().unwrap();
        assert_eq!(name, "Cold email");
        assert_eq!(subject, "{role} at {company}");
        assert_eq!(body, "Dear {first_name},\n\n=== not a header\nBest,\n{my_name}");
        assert_eq!(days, Some(7));
        assert_eq!(parsed[1].template.as_ref().unwrap().3, None);
        assert_eq!(parsed[2].template, None);
        assert!(from_text("hello").is_err());
        Ok(())
    }
}
