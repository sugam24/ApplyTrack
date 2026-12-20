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

#[derive(Debug, PartialEq, Serialize, Deserialize)]
pub struct Record {
    pub id: String,
    pub kind: String,
    pub name: String,
    pub status: String,
    pub archived: bool,
    pub links: Vec<String>,
    pub body: Body,
}
#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Body {
    pub fields: BTreeMap<String, String>,
    pub checklist: Vec<Item>,
    pub contacts: Vec<Contact>,
    pub recommenders: Vec<Recommender>,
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

fn date(value: &str) -> Result<()> {
    if !value.is_empty() {
        chrono::NaiveDate::parse_from_str(value, "%Y-%m-%d")?;
    }
    Ok(())
}

fn validate(record: &Record, kinds: &BTreeMap<String, String>) -> Result<()> {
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
    if universities > 1 || (record.kind == "PhD" && universities != 1) {
        return Err("Select one university".into());
    }
    let b = &record.body;
    for (key, value) in &b.fields {
        if !spec.fields.contains(key) || value.len() > 100000 {
            return Err("Invalid field".into());
        }
        if value.is_empty() {
            continue;
        }
        if key.ends_with("URL") || key == "Website" {
            let url = tauri::Url::parse(value)?;
            if !matches!(url.scheme(), "http" | "https")
                || url.password().is_some()
                || !url.username().is_empty()
            {
                return Err("Invalid URL".into());
            }
        }
        if key.ends_with("deadline")
            || matches!(
                key.as_str(),
                "Next follow-up" | "Opening date" | "Submitted on" | "Deadline" | "Expected result"
            )
        {
            date(value)?
        }
    }
    if b.checklist.iter().any(|i| i.text.trim().is_empty()) {
        return Err("Empty checklist item".into());
    }
    for row in &b.contacts {
        if record.kind != "Professor"
            || row.date.is_empty()
            || !matches!(
                row.direction.as_str(),
                "Sent" | "Reply" | "Meeting" | "Bounce" | "Vacation reply"
            )
        {
            return Err("Invalid contact".into());
        }
        date(&row.date)?;
    }
    for row in &b.recommenders {
        if record.kind != "PhD" || row.name.trim().is_empty() {
            return Err("Invalid recommender".into());
        }
        for d in [&row.invited, &row.submitted, &row.received, &row.reminder] {
            date(d)?
        }
    }
    Ok(())
}

pub fn list(db: &Connection) -> Result<Vec<Record>> {
    let mut stmt =
        db.prepare("SELECT id,kind,name,status,body,archived FROM academics ORDER BY rowid DESC")?;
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
            links: targets,
        });
    }
    let kinds = entries
        .iter()
        .map(|a| (a.id.clone(), a.kind.clone()))
        .collect();
    for entry in &entries {
        validate(entry, &kinds)?;
    }
    Ok(entries)
}

pub fn save(tx: &Connection, record: Record) -> Result<()> {
    let mut stmt = tx.prepare("SELECT id,kind FROM academics")?;
    let kinds = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<BTreeMap<String, String>>>()?;
    validate(&record, &kinds)?;
    if kinds.get(&record.id).is_some_and(|k| *k != record.kind) {
        return Err("Cannot change record type".into());
    }
    tx.execute("INSERT INTO academics VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,status=excluded.status,body=excluded.body,archived=excluded.archived",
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
