//! Letters for one academic record (statement of purpose, motivation letter,
//! research proposal…) with every version kept. A version is a file, text
//! written in ApplyTrack, or both. The version marked as submitted is the one
//! that went with the application and is never changed afterwards: editing
//! it makes a new version. Nothing here deletes a file.
use crate::organizer;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::storage::Result;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Letter {
    #[serde(default)]
    pub id: String,
    pub record: String,
    pub kind: String,
    /// "draft" or "final". Submitted is shown from the versions.
    #[serde(default = "draft")]
    pub status: String,
    /// Words allowed, 0 for no limit.
    #[serde(default)]
    pub word_limit: i64,
    #[serde(default)]
    pub added: String,
    #[serde(default)]
    pub position: i64,
    /// Newest first: the first one is the current version.
    #[serde(default)]
    pub versions: Vec<Version>,
}

fn draft() -> String {
    "draft".into()
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Version {
    pub id: String,
    /// Checksum of the file in documents, or empty.
    pub file: String,
    pub text: String,
    /// When it became a version (YYYY-MM-DD HH:MM:SS, UTC).
    pub added: String,
    /// The day it went with the application (YYYY-MM-DD), or empty.
    pub submitted: String,
    pub note: String,
}

/// Storage format 15 and later.
pub fn present(db: &Connection) -> Result<bool> {
    Ok(db.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='letters')", [], |r| r.get(0))?)
}

fn require(db: &Connection) -> Result<()> {
    if present(db)? {
        Ok(())
    } else {
        Err("Update ApplyTrack to keep letters here.".into())
    }
}

const NOW: &str = "strftime('%Y-%m-%d %H:%M:%f','now')";

pub fn list(db: &Connection) -> Result<Vec<Letter>> {
    if !present(db)? {
        return Ok(vec![]);
    }
    let mut letters = db
        .prepare("SELECT id,record,kind,status,word_limit,added,position FROM letters ORDER BY position,rowid")?
        .query_map([], |r| {
            Ok(Letter {
                id: r.get(0)?,
                record: r.get(1)?,
                kind: r.get(2)?,
                status: r.get(3)?,
                word_limit: r.get(4)?,
                added: r.get(5)?,
                position: r.get(6)?,
                versions: vec![],
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut versions = db.prepare("SELECT id,file,text,added,submitted,note FROM letter_versions WHERE letter=? ORDER BY added DESC,rowid DESC")?;
    for l in &mut letters {
        l.versions = versions
            .query_map([&l.id], |r| {
                Ok(Version { id: r.get(0)?, file: r.get(1)?, text: r.get(2)?, added: r.get(3)?, submitted: r.get(4)?, note: r.get(5)? })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
    }
    Ok(letters)
}

/// The folder a letter's file goes to in Documents.
fn category(kind: &str) -> &'static str {
    match kind.to_lowercase().as_str() {
        "statement of purpose" | "sop" => "Statement of purpose",
        "research proposal" | "proposal" => "Proposal",
        "cover letter" => "Cover letter",
        _ => "Letter",
    }
}

fn current(tx: &Connection, letter: &str) -> Result<Option<Version>> {
    Ok(tx
        .query_row(
            "SELECT id,file,text,added,submitted,note FROM letter_versions WHERE letter=? ORDER BY added DESC,rowid DESC LIMIT 1",
            [letter],
            |r| Ok(Version { id: r.get(0)?, file: r.get(1)?, text: r.get(2)?, added: r.get(3)?, submitted: r.get(4)?, note: r.get(5)? }),
        )
        .optional()?)
}

fn add_version(tx: &Connection, letter: &str, record: &str, file: &str, text: &str, note: &str) -> Result<String> {
    let id = uuid::Uuid::new_v4().to_string();
    tx.execute(
        // Later than every other version, even one made in the same millisecond.
        &format!(
            "INSERT INTO letter_versions(id,letter,file,text,added,note) VALUES(?1,?2,?3,?4,(SELECT max({NOW},coalesce(strftime('%Y-%m-%d %H:%M:%f',max(added),'+0.002 seconds'),'')) FROM letter_versions WHERE letter=?2),?5)"
        ),
        params![id, letter, file, text, note],
    )?;
    if !file.is_empty() {
        tx.execute(
            "INSERT OR IGNORE INTO document_links SELECT ?,? WHERE EXISTS(SELECT 1 FROM documents WHERE digest=?)",
            params![file, record, file],
        )?;
    }
    Ok(id)
}

/// Adds or changes a letter. New text or a new file makes a new version,
/// except that text typed into a draft that was never submitted updates it.
pub fn save(tx: &Connection, mut l: Letter, text: Option<String>, upload: Option<(String, String)>) -> Result<String> {
    require(tx)?;
    l.kind = l.kind.trim().to_owned();
    if l.kind.is_empty() || l.kind.chars().count() > 80 {
        return Err("Choose what kind of letter it is (at most 80 characters).".into());
    }
    if !matches!(l.status.as_str(), "draft" | "final") {
        return Err("Choose Draft or Final.".into());
    }
    if !(0..=100_000).contains(&l.word_limit) {
        return Err("Write a word limit between 0 and 100000.".into());
    }
    if text.as_ref().is_some_and(|t| t.len() > 200_000) {
        return Err("Letter text is longer than 200000 characters.".into());
    }
    let known: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM academics WHERE id=?)", [&l.record], |r| r.get(0))?;
    if !known {
        return Err("Missing record. Reload and try again.".into());
    }
    let twin: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM letters WHERE record=? AND lower(kind)=lower(?) AND id<>?)",
        params![l.record, l.kind, l.id],
        |r| r.get(0),
    )?;
    if twin {
        return Err(format!("This record already has a {}. Open it to add a new version.", l.kind).into());
    }
    if l.id.is_empty() {
        l.id = uuid::Uuid::new_v4().to_string();
        let next: i64 = tx.query_row("SELECT coalesce(max(position),-1)+1 FROM letters", [], |r| r.get(0))?;
        tx.execute(
            &format!("INSERT INTO letters VALUES(?,?,?,?,?,{NOW},?)"),
            params![l.id, l.record, l.kind, l.status, l.word_limit, next],
        )?;
    } else if tx.execute(
        "UPDATE letters SET kind=?,status=?,word_limit=? WHERE id=? AND record=?",
        params![l.kind, l.status, l.word_limit, l.id, l.record],
    )? != 1
    {
        return Err("Letter not found. Reload and try again.".into());
    }
    let now = current(tx, &l.id)?;
    let file = match upload {
        Some((name, encoded)) => Some(organizer::store(tx, name, category(&l.kind).into(), encoded)?),
        None => None,
    };
    if text.is_none() && file.is_none() {
        return Ok(l.id);
    }
    let text = text.unwrap_or_else(|| now.as_ref().map(|v| v.text.clone()).unwrap_or_default());
    match now {
        Some(v) if file.is_none() && v.text == text => {}
        // Typing again on the day of the current version updates it; on a later day the
        // earlier text is kept as its own version.
        Some(v) if file.is_none() && v.submitted.is_empty() && same_day(tx, &v.added)? => {
            tx.execute(&format!("UPDATE letter_versions SET text=?, added={NOW} WHERE id=?"), params![text, v.id])?;
        }
        Some(v) if file.as_deref() == Some(v.file.as_str()) && v.text == text => {
            return Err("This is the same file as the current version.".into());
        }
        v => {
            let file = file.or(v.as_ref().map(|v| v.file.clone())).unwrap_or_default();
            if !(file.is_empty() && text.trim().is_empty()) {
                add_version(tx, &l.id, &l.record, &file, &text, "")?;
            }
        }
    }
    Ok(l.id)
}

/// Whether a stored (UTC) time falls on today, on the person's own calendar.
fn same_day(tx: &Connection, added: &str) -> Result<bool> {
    Ok(tx.query_row("SELECT date(?,'localtime')=date('now','localtime')", [added], |r| r.get(0))?)
}

/// Marks a version as the one sent with the application on `date`, or clears it.
pub fn submit(tx: &Connection, version: &str, date: &str) -> Result<()> {
    require(tx)?;
    if !date.is_empty() {
        chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").map_err(|_| "Choose the day it was submitted.")?;
    }
    if tx.execute("UPDATE letter_versions SET submitted=? WHERE id=?", params![date, version])? != 1 {
        return Err("Version not found. Reload and try again.".into());
    }
    Ok(())
}

/// Makes an earlier version the current one again.
pub fn make_current(tx: &Connection, version: &str) -> Result<()> {
    require(tx)?;
    // Always later than every other version, even within the same millisecond.
    if tx.execute(
        &format!(
            "UPDATE letter_versions SET added=(SELECT max({NOW},strftime('%Y-%m-%d %H:%M:%f',max(added),'+0.002 seconds')) FROM letter_versions WHERE letter=(SELECT letter FROM letter_versions WHERE id=?1)) WHERE id=?1"
        ),
        [version],
    )? != 1
    {
        return Err("Version not found. Reload and try again.".into());
    }
    Ok(())
}

/// A new letter for `record` that starts as a copy of another letter's current version.
pub fn start_from(tx: &Connection, from: &str, record: &str, kind: &str) -> Result<String> {
    require(tx)?;
    let (from_kind, limit, from_record): (String, i64, String) = tx
        .query_row("SELECT kind,word_limit,record FROM letters WHERE id=?", [from], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .optional()?
        .ok_or("Letter not found. Reload and try again.")?;
    let Some(v) = current(tx, from)? else {
        return Err("That letter has no text or file yet.".into());
    };
    let name: String = tx.query_row("SELECT name FROM academics WHERE id=?", [&from_record], |r| r.get(0)).unwrap_or_default();
    let kind = if kind.trim().is_empty() { from_kind.clone() } else { kind.trim().to_owned() };
    let id = save(tx, Letter { record: record.into(), kind, status: "draft".into(), word_limit: limit, ..Default::default() }, None, None)?;
    let note: String = format!("Started from the {from_kind} for {name}").chars().take(500).collect();
    add_version(tx, &id, record, &v.file, &v.text, &note)?;
    Ok(id)
}

/// Removes a letter and its versions after the page's undo time. Files stay in Documents.
pub fn delete(tx: &Connection, id: &str) -> Result<bool> {
    if !present(tx)? {
        return Ok(false);
    }
    Ok(tx.execute("DELETE FROM letters WHERE id=?", [id])? == 1)
}
