use super::storage::Result;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::OnceLock};

#[derive(Deserialize)]
struct Schema {
    stages: Vec<String>,
    links: Vec<String>,
    fields: Vec<String>,
}
fn schema() -> &'static BTreeMap<String, Schema> {
    static CONFIG: OnceLock<BTreeMap<String, Schema>> = OnceLock::new();
    CONFIG.get_or_init(|| {
        serde_json::from_str(include_str!("../../src/features/academics.json"))
            .expect("Invalid academic configuration")
    })
}

/// The statuses a record type may have, or None for an unknown type.
pub fn stages(kind: &str) -> Option<&'static Vec<String>> {
    schema().get(kind).map(|s| &s.stages)
}

#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Record {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub status: String,
    pub archived: bool,
    pub links: Vec<String>,
    pub body: Body,
    /// The permanent number shown as A1, A2… Set by the database, never sent back.
    #[serde(default)]
    pub serial: i64,
}
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Body {
    pub fields: BTreeMap<String, String>,
    pub checklist: Vec<Item>,
    pub contacts: Vec<Contact>,
    pub recommenders: Vec<Recommender>,
    /// Papers, links, notes and statements of purpose, in the order added.
    #[serde(default)]
    pub resources: Vec<Resource>,
}
#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Resource {
    pub kind: String,
    pub title: String,
    pub value: String,
}
#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub text: String,
    pub done: bool,
}
#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Contact {
    pub date: String,
    pub direction: String,
    pub notes: String,
}
#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Recommender {
    name: String,
    invited: String,
    submitted: String,
    received: String,
    reminder: String,
}

/// Whether this computer knows an IANA time zone, such as "Europe/Berlin".
pub fn zone_known(z: &str) -> bool {
    zone_shaped(z) && std::path::Path::new("/usr/share/zoneinfo").join(z).is_file()
}
fn zone_shaped(z: &str) -> bool {
    !z.is_empty() && !z.contains("..") && !z.starts_with('/') && z.chars().all(|c| c.is_ascii_alphanumeric() || "/_-+".contains(c))
}

/// A deadline: a date, or a date with a time and the IANA time zone it was
/// given in, written "2026-12-15 23:59 America/New_York".
pub fn when(value: &str) -> Result<()> {
    if let Some(z) = when_shape(value)? {
        if !zone_known(&z) {
            return Err("Unknown time zone".into());
        }
    }
    Ok(())
}
/// The same without asking whether this computer knows the zone: records already
/// saved must open on any computer, whatever time zone data it has.
fn when_shape(value: &str) -> Result<Option<String>> {
    let mut parts = value.split(' ');
    let (Some(day), time, zone, None) = (parts.next(), parts.next(), parts.next(), parts.next()) else {
        return Err("Use valid dates, like 20 Dec 2026.".into());
    };
    chrono::NaiveDate::parse_from_str(day, "%Y-%m-%d").map_err(|_| "Use valid dates, like 20 Dec 2026.")?;
    match (time, zone) {
        (None, None) => Ok(None),
        (Some(t), Some(z)) => {
            chrono::NaiveTime::parse_from_str(t, "%H:%M").map_err(|_| "Use valid times, like 14:30.")?;
            if !zone_shaped(z) {
                return Err("Unknown time zone".into());
            }
            Ok(Some(z.to_owned()))
        }
        _ => Err("Use valid deadlines: a date, or a date with a time and a time zone.".into()),
    }
}

fn date(value: &str) -> Result<()> {
    if !value.is_empty() {
        chrono::NaiveDate::parse_from_str(value, "%Y-%m-%d").map_err(|_| "Use valid dates, like 20 Dec 2026.")?;
    }
    Ok(())
}

/// Checks a record. Saving is strict; `saving: false` is for records already stored,
/// where one missing link or an unknown zone must never keep the rest from opening.
fn validate(record: &Record, kinds: &BTreeMap<String, String>, saving: bool) -> Result<()> {
    const WEB: &str = "Use a web address that starts with http:// or https://";
    let spec = schema()
        .get(&record.kind)
        .ok_or("Unknown academic record")?;
    uuid::Uuid::parse_str(&record.id)?;
    if !spec.stages.contains(&record.status) || record.name.trim().is_empty() {
        return Err("Invalid record".into());
    }
    let mut universities = 0;
    for link in &record.links {
        let kind = kinds.get(link).ok_or("Missing link")?;
        if !spec.links.contains(kind) {
            return Err("Invalid relationship".into());
        }
        if kind == "University" {
            universities += 1;
        }
    }
    if universities > 1 || (saving && record.kind == "PhD" && universities != 1) {
        return Err("Choose one university for this record.".into());
    }
    let b = &record.body;
    for (key, value) in &b.fields {
        if (saving && !spec.fields.contains(key)) || value.len() > 100000 {
            return Err("Invalid field".into());
        }
        if value.is_empty() {
            continue;
        }
        if key.ends_with("URL") || key == "Website" {
            let url = tauri::Url::parse(value).map_err(|_| WEB)?;
            if !matches!(url.scheme(), "http" | "https")
                || url.password().is_some()
                || !url.username().is_empty()
            {
                return Err(WEB.into());
            }
        }
        if key.ends_with("deadline") || matches!(key.as_str(), "Deadline" | "Apply by" | "Contact by") {
            if saving {
                when(value)?
            } else {
                when_shape(value)?;
            }
        } else if key == "Time zone" {
            if saving && !zone_known(value) {
                return Err("Unknown time zone".into());
            }
        } else if matches!(
            key.as_str(),
            "Next follow-up" | "Opening date" | "Submitted on" | "Expected result"
        ) {
            date(value)?
        }
    }
    if b.resources.len() > 500 {
        return Err("Too many notes and links: 500 at most.".into());
    }
    for r in &b.resources {
        if r.title.trim().is_empty() || r.title.len() > 250 || r.value.len() > 200000 {
            return Err("Each note or link needs a title of at most 250 characters.".into());
        }
        match r.kind.as_str() {
            "Link" => {
                let url = tauri::Url::parse(r.value.trim()).map_err(|_| WEB)?;
                if !matches!(url.scheme(), "http" | "https")
                    || url.password().is_some()
                    || !url.username().is_empty()
                {
                    return Err(WEB.into());
                }
            }
            "Note" | "SOP" => {}
            _ => return Err("Invalid note".into()),
        }
    }
    if b.checklist.iter().any(|i| i.text.trim().is_empty()) {
        return Err("Give every checklist item a text, or remove it.".into());
    }
    for row in &b.contacts {
        if record.kind != "Professor"
            || !matches!(
                row.direction.as_str(),
                "Sent" | "Reply" | "Meeting" | "Bounce" | "Vacation reply"
            )
        {
            return Err("Invalid contact".into());
        }
        if row.date.is_empty() {
            return Err("Choose a date for every email or meeting.".into());
        }
        date(&row.date)?;
    }
    for row in &b.recommenders {
        if record.kind != "PhD" || row.name.trim().is_empty() {
            return Err("Give every recommender a name.".into());
        }
        for d in [&row.invited, &row.submitted, &row.received, &row.reminder] {
            date(d)?
        }
    }
    Ok(())
}

pub fn list(db: &Connection) -> Result<Vec<Record>> {
    // Older copies being checked before an upgrade have no numbers yet.
    let numbered: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='serials')",
        [],
        |r| r.get(0),
    )?;
    let mut stmt = db.prepare(if numbered {
        "SELECT a.id,a.kind,a.name,a.status,a.body,a.archived,coalesce(s.n,0) FROM academics a LEFT JOIN serials s ON s.target=a.id ORDER BY a.rowid DESC"
    } else {
        "SELECT id,kind,name,status,body,archived,0 FROM academics ORDER BY rowid DESC"
    })?;
    let mut links =
        db.prepare("SELECT target FROM academic_links WHERE source=? ORDER BY rowid")?;
    let mut rows = stmt.query([])?;
    let mut entries = Vec::new();
    while let Some(r) = rows.next()? {
        let id: String = r.get(0)?;
        let targets = links
            .query_map([&id], |l| l.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        entries.push(Record {
            id,
            kind: r.get(1)?,
            name: r.get(2)?,
            status: r.get(3)?,
            body: serde_json::from_str(&r.get::<_, String>(4)?)?,
            archived: r.get(5)?,
            serial: r.get(6)?,
            links: targets,
        });
    }
    let kinds = entries
        .iter()
        .map(|a| (a.id.clone(), a.kind.clone()))
        .collect();
    for entry in &entries {
        validate(entry, &kinds, false)?;
    }
    Ok(entries)
}

pub fn save(tx: &Connection, record: Record) -> Result<()> {
    let mut stmt = tx.prepare("SELECT id,kind FROM academics")?;
    let kinds = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<BTreeMap<String, String>>>()?;
    validate(&record, &kinds, true)?;
    if kinds.get(&record.id).is_some_and(|k| *k != record.kind) {
        return Err("Cannot change record type".into());
    }
    tx.execute("INSERT INTO academics(id,kind,name,status,body,archived) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,status=excluded.status,body=excluded.body,archived=excluded.archived",
        params![record.id,record.kind,record.name.trim(),record.status,serde_json::to_string(&record.body)?,record.archived])?;
    tx.execute("DELETE FROM academic_links WHERE source=?", [&record.id])?;
    for target in record.links {
        tx.execute(
            "INSERT INTO academic_links VALUES(?,?)",
            params![record.id, target],
        )?;
    }
    Ok(())
}
