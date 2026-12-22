//! Named general CVs ("Data engineering", "AI/ML", "Research"…) and every
//! version uploaded for each. Files live in `documents` like any other
//! document; this only remembers which file is which CV and when it came.
//! Nothing here deletes a file: removing a CV keeps its files in Documents.
use crate::organizer;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

use crate::storage::Result;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Cv {
    #[serde(default)]
    pub id: String,
    pub name: String,
    /// "professional", "academic" or "both".
    pub track: String,
    #[serde(default)]
    pub position: i64,
    /// Newest first: the first one is the current version.
    #[serde(default)]
    pub versions: Vec<Version>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Version {
    pub digest: String,
    /// When it became a version of this CV (YYYY-MM-DD HH:MM:SS, UTC).
    pub added: String,
}

#[derive(Serialize, Debug, PartialEq, Default)]
pub struct Library {
    pub cvs: Vec<Cv>,
    /// Template category id → CV id.
    pub defaults: std::collections::BTreeMap<String, String>,
}

/// Storage format 13 and later.
pub fn present(db: &Connection) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='cvs')",
        [],
        |r| r.get(0),
    )?)
}

fn require(db: &Connection) -> Result<()> {
    if present(db)? {
        Ok(())
    } else {
        Err("Update ApplyTrack to keep CVs here.".into())
    }
}

pub fn list(db: &Connection) -> Result<Library> {
    if !present(db)? {
        return Ok(Library::default());
    }
    let mut cvs = db
        .prepare("SELECT id,name,track,position FROM cvs ORDER BY position,rowid")?
        .query_map([], |r| {
            Ok(Cv { id: r.get(0)?, name: r.get(1)?, track: r.get(2)?, position: r.get(3)?, versions: vec![] })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut versions = db.prepare("SELECT digest,added FROM cv_versions WHERE cv=? ORDER BY added DESC,rowid DESC")?;
    for cv in &mut cvs {
        cv.versions = versions
            .query_map([&cv.id], |r| Ok(Version { digest: r.get(0)?, added: r.get(1)? }))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
    }
    let defaults = db
        .prepare("SELECT category,cv FROM category_cvs")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    Ok(Library { cvs, defaults })
}

/// Adds or renames a CV. Names are unique, ignoring case.
pub fn save(tx: &Connection, mut cv: Cv) -> Result<String> {
    require(tx)?;
    cv.name = cv.name.trim().to_owned();
    if cv.name.is_empty() || cv.name.chars().count() > 120 {
        return Err("Give the CV a name of at most 120 characters.".into());
    }
    if !matches!(cv.track.as_str(), "professional" | "academic" | "both") {
        return Err("Unknown CV use".into());
    }
    let twin: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM cvs WHERE lower(name)=lower(?) AND id<>?)",
        params![cv.name, cv.id],
        |r| r.get(0),
    )?;
    if twin {
        return Err(format!("A CV called “{}” already exists.", cv.name).into());
    }
    if cv.id.is_empty() {
        cv.id = uuid::Uuid::new_v4().to_string();
        let next: i64 = tx.query_row("SELECT coalesce(max(position),-1)+1 FROM cvs", [], |r| r.get(0))?;
        tx.execute("INSERT INTO cvs VALUES(?,?,?,?)", params![cv.id, cv.name, cv.track, next])?;
    } else if tx.execute("UPDATE cvs SET name=?, track=? WHERE id=?", params![cv.name, cv.track, cv.id])? != 1 {
        return Err("CV not found. Reload and try again.".into());
    }
    Ok(cv.id)
}

/// Stores a new file as the current version of a CV. Earlier versions stay.
pub fn replace(tx: &Connection, id: &str, filename: String, encoded: String) -> Result<String> {
    require(tx)?;
    let known: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM cvs WHERE id=?)", [id], |r| r.get(0))?;
    if !known {
        return Err("CV not found. Reload and try again.".into());
    }
    let digest = organizer::store(tx, filename, "CV".into(), encoded)?;
    let current: Option<String> = tx
        .query_row("SELECT digest FROM cv_versions WHERE cv=? ORDER BY added DESC,rowid DESC LIMIT 1", [id], |r| r.get(0))
        .ok();
    if current.as_deref() == Some(digest.as_str()) {
        return Err("This is the same file as the current version.".into());
    }
    // A file uploaded again (an older version) becomes current once more.
    tx.execute(
        // Later than every other version, even one saved in the same millisecond.
        "INSERT INTO cv_versions VALUES(?1,?2,(SELECT max(strftime('%Y-%m-%d %H:%M:%f','now'),coalesce(strftime('%Y-%m-%d %H:%M:%f',max(added),'+0.002 seconds'),'')) FROM cv_versions WHERE cv=?1)) ON CONFLICT(cv,digest) DO UPDATE SET added=excluded.added",
        params![id, digest],
    )?;
    Ok(digest)
}

/// Makes an existing version the current one again.
pub fn restore(tx: &Connection, id: &str, digest: &str) -> Result<()> {
    require(tx)?;
    if tx.execute(
        "UPDATE cv_versions SET added=(SELECT max(strftime('%Y-%m-%d %H:%M:%f','now'),coalesce(strftime('%Y-%m-%d %H:%M:%f',max(added),'+0.002 seconds'),'')) FROM cv_versions WHERE cv=?1) WHERE cv=?1 AND digest=?2",
        params![id, digest],
    )? != 1
    {
        return Err("Version not found. Reload and try again.".into());
    }
    Ok(())
}

/// Removes a CV from the list. Its files stay in Documents.
pub fn delete(tx: &Connection, id: &str) -> Result<bool> {
    if !present(tx)? {
        return Ok(false);
    }
    Ok(tx.execute("DELETE FROM cvs WHERE id=?", [id])? == 1)
}

/// The CV a template category usually sends, or none.
pub fn default_for(tx: &Connection, category: &str, cv: &str) -> Result<()> {
    require(tx)?;
    if cv.is_empty() {
        tx.execute("DELETE FROM category_cvs WHERE category=?", [category])?;
    } else {
        tx.execute(
            "INSERT INTO category_cvs VALUES(?,?) ON CONFLICT(category) DO UPDATE SET cv=excluded.cv",
            params![category, cv],
        )?;
    }
    Ok(())
}
