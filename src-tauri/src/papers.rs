//! Papers the person reads and reviews by hand, linked to professors (or
//! any academic record). Nothing is looked up online. A paper's PDF is an
//! ordinary document; removing a paper never deletes the file.
use crate::organizer;
use crate::storage::Result;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Paper {
    #[serde(default)]
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub authors: String,
    #[serde(default)]
    pub year: String,
    #[serde(default)]
    pub venue: String,
    #[serde(default)]
    pub link: String,
    /// Checksum of the attached file, or empty.
    #[serde(default)]
    pub file: String,
    /// "to_read", "reading" or "done".
    #[serde(default = "to_read")]
    pub status: String,
    /// 0 (none) to 5.
    #[serde(default)]
    pub rating: i64,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub ideas: String,
    #[serde(default)]
    pub strengths: String,
    #[serde(default)]
    pub weaknesses: String,
    #[serde(default)]
    pub relevance: String,
    #[serde(default)]
    pub questions: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub added: String,
    #[serde(default)]
    pub updated: String,
    /// Academic records (usually professors) the paper belongs to.
    #[serde(default)]
    pub records: Vec<String>,
}

fn to_read() -> String {
    "to_read".into()
}

pub fn present(db: &Connection) -> Result<bool> {
    Ok(db.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='papers')", [], |r| r.get(0))?)
}

pub fn list(db: &Connection) -> Result<Vec<Paper>> {
    if !present(db)? {
        return Ok(vec![]);
    }
    let mut papers: Vec<Paper> = db
        .prepare("SELECT id,title,authors,year,venue,link,file,status,rating,summary,ideas,strengths,weaknesses,relevance,questions,notes,added,updated FROM papers ORDER BY updated DESC,rowid DESC")?
        .query_map([], |r| {
            Ok(Paper {
                id: r.get(0)?,
                title: r.get(1)?,
                authors: r.get(2)?,
                year: r.get(3)?,
                venue: r.get(4)?,
                link: r.get(5)?,
                file: r.get(6)?,
                status: r.get(7)?,
                rating: r.get(8)?,
                summary: r.get(9)?,
                ideas: r.get(10)?,
                strengths: r.get(11)?,
                weaknesses: r.get(12)?,
                relevance: r.get(13)?,
                questions: r.get(14)?,
                notes: r.get(15)?,
                added: r.get(16)?,
                updated: r.get(17)?,
                records: vec![],
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut links = db.prepare("SELECT record FROM paper_links WHERE paper=? ORDER BY rowid")?;
    for p in &mut papers {
        p.records = links.query_map([&p.id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
    }
    Ok(papers)
}

/// Adds or updates a paper, with an optional new file. Returns its id.
pub fn save(tx: &Connection, mut p: Paper, file: Option<(String, String)>) -> Result<String> {
    if !present(tx)? {
        return Err("Update ApplyTrack to keep paper reviews.".into());
    }
    p.title = p.title.trim().to_owned();
    if p.title.is_empty() || p.title.chars().count() > 500 {
        return Err("Give the paper a title of at most 500 characters.".into());
    }
    if !["to_read", "reading", "done"].contains(&p.status.as_str()) || !(0..=5).contains(&p.rating) {
        return Err("Choose a reading status and a rating from 0 to 5.".into());
    }
    let year = p.year.trim();
    if !year.is_empty() && !(year.len() == 4 && year.chars().all(|c| c.is_ascii_digit())) {
        return Err("Write the year with four digits, like 2025.".into());
    }
    for text in [&p.authors, &p.venue, &p.link] {
        if text.chars().count() > 2000 {
            return Err("Authors, venue and link: at most 2000 characters each.".into());
        }
    }
    for text in [&p.summary, &p.ideas, &p.strengths, &p.weaknesses, &p.relevance, &p.questions, &p.notes] {
        if text.chars().count() > 50_000 {
            return Err("Each review note can hold at most 50,000 characters.".into());
        }
    }
    for r in &p.records {
        let known: bool = tx.query_row("SELECT EXISTS(SELECT 1 FROM academics WHERE id=?)", [r], |row| row.get(0))?;
        if !known {
            return Err("Missing record. Reload and try again.".into());
        }
    }
    if let Some((filename, encoded)) = file {
        p.file = organizer::store(tx, filename, "Paper".into(), encoded)?;
    }
    let exists: bool = !p.id.is_empty() && tx.query_row("SELECT EXISTS(SELECT 1 FROM papers WHERE id=?)", [&p.id], |r| r.get(0))?;
    if !exists {
        p.id = uuid::Uuid::new_v4().to_string();
    }
    tx.execute(
        "INSERT INTO papers VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,strftime('%Y-%m-%d %H:%M','now','localtime'),strftime('%Y-%m-%d %H:%M:%f','now','localtime'))
         ON CONFLICT(id) DO UPDATE SET title=?2,authors=?3,year=?4,venue=?5,link=?6,file=?7,status=?8,rating=?9,summary=?10,ideas=?11,strengths=?12,weaknesses=?13,relevance=?14,questions=?15,notes=?16,updated=strftime('%Y-%m-%d %H:%M:%f','now','localtime')",
        params![
            p.id, p.title, p.authors.trim(), year, p.venue.trim(), p.link.trim(), p.file, p.status, p.rating,
            p.summary, p.ideas, p.strengths, p.weaknesses, p.relevance, p.questions, p.notes
        ],
    )?;
    tx.execute("DELETE FROM paper_links WHERE paper=?", [&p.id])?;
    for r in &p.records {
        tx.execute("INSERT OR IGNORE INTO paper_links VALUES(?,?)", params![p.id, r])?;
        // The file shows under the professor in Documents too.
        if !p.file.is_empty() {
            tx.execute("INSERT OR IGNORE INTO document_links SELECT ?,? WHERE EXISTS(SELECT 1 FROM documents WHERE digest=?)", params![p.file, r, p.file])?;
        }
    }
    Ok(p.id)
}

/// Removes a review after the page's undo time. Its file stays in Documents.
pub fn delete(tx: &Connection, id: &str) -> Result<bool> {
    Ok(present(tx)? && tx.execute("DELETE FROM papers WHERE id=?", [id])? == 1)
}
