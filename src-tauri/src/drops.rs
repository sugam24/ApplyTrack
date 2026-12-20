//! CV drops: open applications left with companies that have no matching
//! opening. Each drop keeps the CV that was sent, so the person can see what
//! they dropped before and drop an updated CV again.
use crate::organizer;
use crate::storage::{Result, Upload};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

pub const STATUSES: [&str; 7] = [
    "Dropped",
    "Acknowledged",
    "In touch",
    "Interview",
    "Offer",
    "Not now",
    "No response",
];

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct CvDrop {
    /// Empty for a new drop.
    #[serde(default)]
    pub id: String,
    pub company: String,
    pub dropped: String,
    pub status: String,
    /// "doc:<digest>" for a stored file, or empty.
    #[serde(default)]
    pub cv: String,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub website: String,
    /// Roles or teams the CV was meant for.
    #[serde(default)]
    pub interest: String,
    #[serde(default)]
    pub contact: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub deleted: bool,
    #[serde(default)]
    pub serial: i64,
}

/// Whether this database has the drops table (storage format 10 and later).
pub fn present(db: &Connection) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='cv_drops')",
        [],
        |r| r.get(0),
    )?)
}

pub fn list(db: &Connection) -> Result<Vec<CvDrop>> {
    if !present(db)? {
        return Ok(vec![]);
    }
    let mut stmt = db.prepare(
        "SELECT id,company,dropped,status,cv,url,website,interest,contact,notes,deleted,coalesce(n,0)
         FROM cv_drops LEFT JOIN serials ON target=id ORDER BY dropped DESC, cv_drops.rowid DESC",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(CvDrop {
            id: r.get(0)?,
            company: r.get(1)?,
            dropped: r.get(2)?,
            status: r.get(3)?,
            cv: r.get(4)?,
            url: r.get(5)?,
            website: r.get(6)?,
            interest: r.get(7)?,
            contact: r.get(8)?,
            notes: r.get(9)?,
            deleted: r.get(10)?,
            serial: r.get(11)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Where a CV was left: a web page, an email address or a place. Only a link with
/// another scheme (javascript:, file: …) is refused.
fn place(value: &str) -> Result<()> {
    if value.chars().any(char::is_whitespace) {
        return Ok(());
    }
    match tauri::Url::parse(value) {
        Ok(u) if !matches!(u.scheme(), "http" | "https" | "mailto") => Err("Invalid link".into()),
        _ => Ok(()),
    }
}

fn web(value: &str) -> Result<()> {
    if !value.is_empty() && !matches!(tauri::Url::parse(value)?.scheme(), "http" | "https") {
        return Err("Invalid link".into());
    }
    Ok(())
}

/// Adds or updates one drop. A newly attached CV is stored as a document and
/// linked to the drop; a CV that is replaced stops being linked to it.
pub fn save(tx: &Connection, mut drop: CvDrop, uploads: Vec<Upload>) -> Result<String> {
    for upload in uploads {
        if upload.field != "cv" {
            return Err("Invalid attachment".into());
        }
        let digest = organizer::store(tx, upload.filename, "CV".into(), upload.encoded)?;
        drop.cv = format!("doc:{digest}");
    }
    let company = drop.company.trim().to_owned();
    if company.is_empty() {
        return Err("Choose a company".into());
    }
    if !STATUSES.contains(&drop.status.as_str()) {
        return Err("Invalid status".into());
    }
    chrono::NaiveDate::parse_from_str(&drop.dropped, "%Y-%m-%d")?;
    let url = drop.url.trim().to_owned();
    let website = drop.website.trim().to_owned();
    place(&url)?;
    web(&website)?;
    let id = if drop.id.is_empty() {
        let id = uuid::Uuid::new_v4().to_string();
        tx.execute(
            "INSERT INTO cv_drops(id,company,dropped,status,cv,url,website,interest,contact,notes) VALUES(?,?,?,?,?,?,?,?,?,?)",
            params![id, company, drop.dropped, drop.status, drop.cv, url, website, drop.interest.trim(), drop.contact.trim(), drop.notes.trim()],
        )?;
        id
    } else {
        let old: String = tx.query_row(
            "SELECT cv FROM cv_drops WHERE id=? AND deleted=0",
            [&drop.id],
            |r| r.get(0),
        )?;
        if let Some(digest) = old.strip_prefix("doc:") {
            if old != drop.cv {
                tx.execute(
                    "DELETE FROM document_links WHERE digest=? AND target=?",
                    params![digest, drop.id],
                )?;
            }
        }
        tx.execute(
            "UPDATE cv_drops SET company=?,dropped=?,status=?,cv=?,url=?,website=?,interest=?,contact=?,notes=? WHERE id=?",
            params![company, drop.dropped, drop.status, drop.cv, url, website, drop.interest.trim(), drop.contact.trim(), drop.notes.trim(), drop.id],
        )?;
        drop.id
    };
    if let Some(digest) = drop.cv.strip_prefix("doc:") {
        organizer::link(tx, digest.to_owned(), vec![id.clone()], false)?;
    }
    Ok(id)
}

pub fn status(tx: &Connection, id: &str, status: &str) -> Result<()> {
    if !STATUSES.contains(&status) {
        return Err("Invalid status".into());
    }
    if tx.execute(
        "UPDATE cv_drops SET status=? WHERE id=? AND deleted=0",
        params![status, id],
    )? != 1
    {
        return Err("Missing drop".into());
    }
    Ok(())
}

pub fn trash(tx: &Connection, id: &str, deleted: bool) -> Result<()> {
    if tx.execute(
        "UPDATE cv_drops SET deleted=? WHERE id=? AND deleted<>?",
        params![deleted, id, deleted],
    )? != 1
    {
        return Err("Missing drop".into());
    }
    Ok(())
}
