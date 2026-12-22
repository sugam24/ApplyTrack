const EVENTS: &str = include_str!("../migrations/007.sql");
const FILES: &str = include_str!("../migrations/008.sql");
const SERIALS: &str = include_str!("../migrations/009.sql");
const DROPS: &str = include_str!("../migrations/010.sql");
const COUNTRY: &str = include_str!("../migrations/011.sql");
const OUTREACH: &str = include_str!("../migrations/012.sql");
const CVS: &str = include_str!("../migrations/013.sql");
const WATCH: &str = include_str!("../migrations/014.sql");
const LETTERS: &str = include_str!("../migrations/015.sql");
use crate::drops;
const GMAIL: &str = include_str!("../migrations/006.sql");
use crate::privacy;
const PRIVACY: &str = include_str!("../migrations/005.sql");
use crate::organizer;
const ORGANIZER: &str = include_str!("../migrations/004.sql");
use crate::academic;
use crate::outreach;
const ACADEMICS: &str = include_str!("../migrations/003.sql");
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::{
    fs::{self, File},
    os::unix::fs::{DirBuilderExt, PermissionsExt},
    path::{Path, PathBuf},
    sync::Mutex,
};
use uuid::Uuid;
const DETAILS: &str = include_str!("../migrations/002.sql");

#[derive(Deserialize, Clone)]
pub struct Draft {
    company: String,
    title: String,
    status: String,
    date: String,
    details: BTreeMap<String, String>,
}

/// A file attached from the job form, stored like any other document.
#[derive(Deserialize, Clone)]
pub struct Upload {
    pub(crate) field: String,
    pub(crate) filename: String,
    pub(crate) encoded: String,
}

fn save(tx: &Connection, id: Option<String>, draft: Draft) -> Result<String> {
    let Draft {
        company,
        title,
        status,
        date,
        mut details,
    } = draft;
    let (id, event) = if let Some(id) = id {
        if tx.execute(
            "UPDATE jobs SET company=?,title=?,status=?,applied=? WHERE id=? AND deleted=0",
            params![company.trim(), title.trim(), status, date, id],
        )? != 1
        {
            return Err("Missing job".into());
        }
        // A replaced CV or cover letter file stops being linked to this job.
        let mut old = tx.prepare(
            "SELECT substr(value,5) FROM job_details WHERE job=? AND field IN ('cv','cover') AND value LIKE 'doc:%'",
        )?;
        let previous = old
            .query_map([&id], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        drop(old);
        for digest in previous {
            if !details.values().any(|v| v.strip_prefix("doc:") == Some(&digest)) {
                tx.execute(
                    "DELETE FROM document_links WHERE digest=? AND target=?",
                    params![digest, id],
                )?;
            }
        }
        tx.execute("DELETE FROM job_details WHERE job=?", [&id])?;
        (id, format!("Edited · {status}"))
    } else {
        let id = Uuid::new_v4().to_string();
        tx.execute(
            "INSERT INTO jobs(id,company,title,status,applied) VALUES(?,?,?,?,?)",
            params![id, company.trim(), title.trim(), status, date],
        )?;
        (id, format!("Added · {status}"))
    };
    for (field, value) in std::mem::take(&mut details) {
        if value.trim().is_empty() {
            continue;
        }
        // A CV or cover letter can point at a stored document.
        if let Some(digest) = value.strip_prefix("doc:") {
            if !matches!(field.as_str(), "cv" | "cover") {
                return Err("Only CV and cover letter can hold a file".into());
            }
            organizer::link(tx, digest.to_owned(), vec![id.clone()], false)?;
        }
        if field == "followUp" {
            chrono::NaiveDate::parse_from_str(&value, "%Y-%m-%d")?;
        }
        if field == "deadline" {
            academic::when(&value)?;
        }
        if matches!(field.as_str(), "url" | "website")
            && !matches!(tauri::Url::parse(&value)?.scheme(), "http" | "https")
        {
            return Err("Invalid posting URL".into());
        }
        tx.execute(
            "INSERT INTO job_details VALUES(?,?,?)",
            params![id, field, value],
        )?;
    }
    tx.execute(
        "INSERT INTO history(job,event) VALUES(?,?)",
        params![id, event],
    )?;
    Ok(id)
}

/// Saves one job and stores any newly attached files, linked to that job.
fn save_with(
    tx: &Connection,
    id: Option<String>,
    mut draft: Draft,
    uploads: Vec<Upload>,
) -> Result<String> {
    for upload in uploads {
        let category = match upload.field.as_str() {
            "cv" => "CV",
            "cover" => "Cover letter",
            _ => return Err("Invalid attachment".into()),
        };
        let digest = organizer::store(tx, upload.filename, category.into(), upload.encoded)?;
        draft
            .details
            .insert(upload.field.clone(), format!("doc:{digest}"));
    }
    save(tx, id, draft)
}

pub(crate) type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
const SCHEMA: &str = include_str!("../migrations/001.sql");
/// The storage format this build writes.
const CURRENT: i64 = 15;
const KEY_ERROR:&str="Unlock Linux Secret Service and retry. If the original key is lost, restore a portable backup in a clean profile.";
const OPEN_ERROR:&str="Cannot open your records. Check that the ApplyTrack folder in Documents is available and not full. Your files are left untouched.";

#[derive(Deserialize)]
#[serde(tag = "kind")]
pub enum Action {
    Load,
    Mail {
        decision: crate::gmail::review::Choice,
    },
    Bulk {
        ids: Vec<String>,
        status: String,
        date: String,
    },
    Plan {
        plan: organizer::Plan,
    },
    Notify {
        ids: Vec<String>,
    },
    Task {
        task: organizer::Task,
    },
    Untask {
        id: String,
    },
    Mark {
        id: String,
        value: String,
    },
    Reminders {
        rules: std::collections::BTreeMap<String, Vec<u32>>,
        enabled: bool,
    },
    /// The person's own list of countries for country pickers.
    Countries {
        list: Vec<String>,
    },
    /// Home currency, default program checklist and placeholder values.
    Preferences {
        #[serde(default)]
        currency: Option<String>,
        #[serde(default)]
        checklist: Option<Vec<String>>,
        #[serde(default)]
        placeholders: Option<BTreeMap<String, String>>,
        #[serde(default)]
        weekly: Option<organizer::Weekly>,
    },
    Category {
        category: outreach::Category,
    },
    Template {
        template: outreach::Template,
    },
    /// Deletes a template, or a category with its templates, after the page's undo time.
    Unshelve {
        id: String,
    },
    /// Adds or renames one of the person's general CVs.
    Cv {
        cv: crate::cvs::Cv,
        /// The first file, when adding a CV together with it.
        #[serde(default)]
        filename: Option<String>,
        #[serde(default)]
        encoded: Option<String>,
    },
    /// A new file for a CV: it becomes the current version, older ones stay.
    CvFile {
        id: String,
        filename: String,
        encoded: String,
    },
    /// Makes an earlier version of a CV the current one again.
    CvCurrent {
        id: String,
        digest: String,
    },
    /// The CV a template category usually sends ("" for none).
    CvDefault {
        category: String,
        cv: String,
    },
    /// Removes a CV from the list after the page's undo time. Files stay.
    Uncv {
        id: String,
    },
    /// Adds or changes a watched company.
    Watch {
        watch: crate::watch::Watch,
    },
    /// Stops watching a company after the page's undo time.
    Unwatch {
        id: String,
    },
    /// Stores what one daily check found.
    Watched {
        id: String,
        outcome: crate::watch::Outcome,
    },
    /// New, saved, added or dismissed (hidden, never deleted).
    RoleState {
        watch: String,
        key: String,
        state: String,
    },
    ChangeState {
        id: String,
        state: String,
    },
    /// Adds or changes a paper review, with an optional new file.
    Paper {
        paper: crate::papers::Paper,
        #[serde(default)]
        filename: Option<String>,
        #[serde(default)]
        encoded: Option<String>,
    },
    /// Removes a paper review after the page's undo time. Its file stays.
    Unpaper {
        id: String,
    },
    /// Adds or changes a letter; new text or a file may make a new version.
    Letter {
        letter: crate::letters::Letter,
        #[serde(default)]
        text: Option<String>,
        #[serde(default)]
        filename: Option<String>,
        #[serde(default)]
        encoded: Option<String>,
    },
    /// Marks a letter version as sent with the application ("" clears it).
    LetterSubmitted {
        version: String,
        date: String,
    },
    LetterCurrent {
        version: String,
    },
    /// A new letter for a record, copied from another letter as a draft.
    LetterFrom {
        from: String,
        record: String,
        /// Another kind for the copy, such as a motivation letter made from an SOP.
        #[serde(default)]
        letter_kind: String,
    },
    /// Removes a letter and its versions after the page's undo time. Files stay.
    Unletter {
        id: String,
    },
    /// The weekly summary notification, once per week.
    Weekly {
        week: String,
        text: String,
    },
    TemplatesText {
        text: String,
    },
    /// The person confirmed they sent an email.
    Sent {
        sent: outreach::Sent,
    },
    Keep {
        link: outreach::SavedLink,
    },
    Unkeep {
        id: String,
    },
    Document {
        filename: String,
        category: String,
        encoded: String,
        targets: Vec<String>,
    },
    Link {
        digest: String,
        targets: Vec<String>,
    },
    View {
        digest: String,
    },
    Academic {
        record: academic::Record,
    },
    Save {
        id: Option<String>,
        draft: Draft,
        #[serde(default)]
        uploads: Vec<Upload>,
    },
    Unfile {
        digest: String,
    },
    Rename {
        ids: Vec<String>,
        name: String,
    },
    Batch {
        drafts: Vec<Draft>,
    },
    Status {
        id: String,
        status: String,
        date: String,
    },
    Trash {
        id: String,
        deleted: bool,
    },
    Drop {
        drop: drops::CvDrop,
        #[serde(default)]
        uploads: Vec<Upload>,
    },
    DropStatus {
        id: String,
        status: String,
    },
    DropTrash {
        id: String,
        deleted: bool,
    },
    /// Deletes a job in the trash or an archived academic record for good.
    /// Nothing is ever removed from the trash or the archive automatically.
    Purge {
        id: String,
    },
    Export,
    Import,
    LocalRestore,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Job {
    id: String,
    company: String,
    title: String,
    status: String,
    date: String,
    deleted: bool,
    serial: i64,
    details: BTreeMap<String, String>,
    history: Vec<String>,
}

#[derive(Default)]
pub struct Storage(pub Mutex<Option<Store>>);
pub struct Store {
    pub(crate) db: Connection,
    /// Daily, upgrade and pre-restore snapshots.
    dir: PathBuf,
    /// Plain copies of stored documents, grouped by type.
    pub(crate) files: PathBuf,
    /// The visible master folder, when records live in one.
    root: Option<PathBuf>,
    /// Where the records database lives; also holds the exchange rate cache.
    pub(crate) data: PathBuf,
    key: String,
    _lock: File,
}

/// Where one profile keeps its records, snapshots and documents.
pub(crate) struct Layout {
    data: PathBuf,
    backups: PathBuf,
    files: PathBuf,
    root: Option<PathBuf>,
    name: &'static str,
    /// Records and snapshots are plain SQLite files, readable without ApplyTrack.
    plain: bool,
    /// An older hidden profile to copy from on first launch.
    legacy: Option<PathBuf>,
}

impl Layout {
    /// The original single hidden folder, still used by tests and isolated profiles.
    pub(crate) fn hidden(dir: PathBuf) -> Self {
        Self {
            files: dir.join("Documents"),
            backups: dir.clone(),
            data: dir,
            root: None,
            name: "jobs.db",
            plain: false,
            legacy: None,
        }
    }
    /// One visible folder, such as ~/Documents/ApplyTrack, that survives uninstalling.
    pub(crate) fn master(root: PathBuf, legacy: Option<PathBuf>) -> Self {
        Self {
            data: root.join("Data"),
            backups: root.join("Backups"),
            files: root.join("Documents"),
            root: Some(root),
            name: "applytrack.db",
            plain: true,
            legacy,
        }
    }
}

const README: &str = "ApplyTrack keeps everything in this folder. Uninstalling ApplyTrack
does not touch it, so copy this folder to keep or move your data.

Documents/  Your CVs, cover letters and other files, as normal files you can open,
            copy or attach anywhere. ApplyTrack also keeps a copy inside its
            records so a single backup file is complete.
Data/       applytrack.db holds your jobs, academics, calendar and settings. It is a
            normal SQLite file that DB Browser for SQLite or LibreOffice Base can open.
            Close ApplyTrack before copying it.
Backups/    Automatic daily copies (newest 30 days, then weekly and monthly), plus
            copies saved before upgrades and restores. Restore one in Settings.

Your Gmail sign-in, if you connect it, stays in the Linux login keyring and is
never written here.
";

fn connect(path: &Path, key: &str, read_only: bool) -> Result<Connection> {
    let db = if read_only {
        Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?
    } else {
        Connection::open(path)?
    };
    // An empty key means a plain SQLite file that any SQLite tool can open.
    if !key.is_empty() {
        db.pragma_update(None, "key", key)?;
    }
    let _: String = db.query_row("PRAGMA cipher_version", [], |r| r.get(0))?;
    let _: i64 = db.query_row("SELECT count(*) FROM sqlite_master", [], |r| r.get(0))?;
    db.execute_batch(
        "PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;",
    )?;
    Ok(db)
}

fn version(db: &Connection) -> rusqlite::Result<i64> {
    db.query_row("PRAGMA user_version", [], |r| r.get(0))
}

fn verify(db: &Connection) -> Result<()> {
    let valid: bool = db.query_row(
        "SELECT (SELECT application_id FROM pragma_application_id)=1096045131
      AND (SELECT user_version FROM pragma_user_version) IN (1,2,3,4,5,6,7,8,9,10,11,12,13,14,15)
      AND NOT EXISTS(SELECT 1 FROM pragma_foreign_key_check)",
        [],
        |r| r.get(0),
    )?;
    let check: String = db.query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
    if !valid || check != "ok" {
        return Err("Invalid database".into());
    }
    if version(db)? >= 3 {
        academic::list(db)?;
        if version(db)? >= 4 {
            organizer::verify(db)?;
            if version(db)? >= 5 {
                privacy::load(db)?;
            }
        }
    }
    Ok(())
}

// Copy only the known data columns. Never run schema or triggers from an archive.
fn replace(from: &Connection, to: &mut Connection) -> Result<()> {
    verify(from)?;
    let tx = to.transaction()?;
    if version(&tx)? >= 6 {
        tx.execute("DELETE FROM gmail_session", [])?;
    }
    tx.execute_batch("DELETE FROM history; DELETE FROM jobs;")?;
    if version(&tx)? >= 9 {
        tx.execute_batch("DELETE FROM serials;")?;
    }
    if version(&tx)? >= 3 {
        tx.execute_batch("DELETE FROM academics;")?;
    }
    if version(&tx)? >= 10 {
        tx.execute_batch("DELETE FROM cv_drops;")?;
    }
    if version(&tx)? >= 4 {
        tx.execute_batch("DELETE FROM planner; DELETE FROM documents;")?;
    }
    let mut tables = vec![
        (
            "SELECT id,company,title,status,applied,deleted FROM jobs ORDER BY rowid",
            "INSERT INTO jobs VALUES (?,?,?,?,?,?)",
        ),
        (
            "SELECT job,event,at FROM history ORDER BY rowid",
            "INSERT INTO history VALUES (?,?,?)",
        ),
    ];
    if version(from)? >= 2 {
        tables.push((
            "SELECT job,field,value FROM job_details",
            "INSERT INTO job_details VALUES(?,?,?)",
        ));
    }
    if version(from)? >= 3 {
        tables.push((
            "SELECT id,kind,name,status,body,archived FROM academics ORDER BY rowid",
            "INSERT INTO academics VALUES(?,?,?,?,?,?)",
        ));
        tables.push((
            "SELECT source,target FROM academic_links ORDER BY rowid",
            "INSERT INTO academic_links VALUES(?,?)",
        ));
    }
    if version(from)? >= 10 && version(&tx)? >= 10 {
        tables.push((
            "SELECT id,company,dropped,status,cv,url,website,interest,contact,notes,deleted FROM cv_drops ORDER BY rowid",
            "INSERT INTO cv_drops VALUES(?,?,?,?,?,?,?,?,?,?,?)",
        ));
    }
    if version(&tx)? >= 12 {
        // Templates are not tied to records: an older backup has none, so the
        // ones written here stay. Sent emails and saved links follow the backup.
        tx.execute_batch("DELETE FROM emails; DELETE FROM saved_links;")?;
        if version(from)? >= 12 {
            tx.execute_batch("DELETE FROM templates; DELETE FROM template_categories;")?;
            tables.extend([
                ("SELECT id,track,name,position FROM template_categories ORDER BY rowid", "INSERT INTO template_categories VALUES(?,?,?,?)"),
                ("SELECT id,category,name,subject,body,follow_up,position FROM templates ORDER BY rowid", "INSERT INTO templates VALUES(?,?,?,?,?,?,?)"),
                if version(from)? >= 13 {
                    ("SELECT id,target,sent,recipient,template,subject,body,cv FROM emails ORDER BY rowid", "INSERT INTO emails(id,target,sent,recipient,template,subject,body,cv) VALUES(?,?,?,?,?,?,?,?)")
                } else {
                    ("SELECT id,target,sent,recipient,template,subject,body FROM emails ORDER BY rowid", "INSERT INTO emails(id,target,sent,recipient,template,subject,body) VALUES(?,?,?,?,?,?,?)")
                },
                ("SELECT id,kind,url,note,apply_by,added,record FROM saved_links ORDER BY rowid", "INSERT INTO saved_links VALUES(?,?,?,?,?,?,?)"),
            ]);
        }
    }
    if version(from)? >= 4 {
        tables.extend([
            (
                "SELECT id,body FROM planner",
                "INSERT INTO planner VALUES(?,?)",
            ),
            (
                "SELECT digest,filename,category,created,content FROM documents ORDER BY rowid",
                "INSERT INTO documents VALUES(?,?,?,?,?)",
            ),
            (
                "SELECT digest,target FROM document_links ORDER BY rowid",
                "INSERT INTO document_links VALUES(?,?)",
            ),
        ]);
    }
    if version(from)? >= 5 {
        tx.execute("DELETE FROM privacy_rules", [])?;
        tables.push((
            "SELECT id,policy FROM privacy_rules",
            "INSERT INTO privacy_rules VALUES(?,?)",
        ));
    }
    if version(&tx)? >= 7 {
        tx.execute("DELETE FROM mail_events", [])?;
        if version(from)? >= 7 {
            tables.push(("SELECT fingerprint,conversation,target,event,received,undo,undone FROM mail_events ORDER BY rowid","INSERT INTO mail_events VALUES(?,?,?,?,?,?,?)"));
        }
    }
    // CVs point at documents and template categories, so they come last.
    if version(&tx)? >= 13 {
        tx.execute_batch("DELETE FROM category_cvs; DELETE FROM cv_versions; DELETE FROM cvs;")?;
        if version(from)? >= 13 {
            tables.extend([
                ("SELECT id,name,track,position FROM cvs ORDER BY rowid", "INSERT INTO cvs VALUES(?,?,?,?)"),
                ("SELECT cv,digest,added FROM cv_versions ORDER BY rowid", "INSERT INTO cv_versions VALUES(?,?,?)"),
                ("SELECT category,cv FROM category_cvs ORDER BY rowid", "INSERT INTO category_cvs VALUES(?,?)"),
            ]);
        }
    }
    // Watched companies are not tied to records. Papers point at academic
    // records, so they come after them. An older backup has neither.
    if version(&tx)? >= 14 {
        tx.execute_batch("DELETE FROM watch_changes; DELETE FROM watch_roles; DELETE FROM watches; DELETE FROM paper_links; DELETE FROM papers;")?;
        if version(from)? >= 14 {
            tables.extend([
                ("SELECT id,name,url,method,board,keywords,match_all,places,notify,added,checked,status,snapshot,position FROM watches ORDER BY rowid", "INSERT INTO watches VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)"),
                ("SELECT watch,key,title,location,url,posted,first_seen,last_seen,state,matched FROM watch_roles ORDER BY rowid", "INSERT INTO watch_roles VALUES(?,?,?,?,?,?,?,?,?,?)"),
                ("SELECT id,watch,found,added,state FROM watch_changes ORDER BY rowid", "INSERT INTO watch_changes VALUES(?,?,?,?,?)"),
                ("SELECT id,title,authors,year,venue,link,file,status,rating,summary,ideas,strengths,weaknesses,relevance,questions,notes,added,updated FROM papers ORDER BY rowid", "INSERT INTO papers VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"),
                ("SELECT paper,record FROM paper_links ORDER BY rowid", "INSERT INTO paper_links VALUES(?,?)"),
            ]);
        }
    }
    // Letters point at academic records too.
    if version(&tx)? >= 15 {
        tx.execute_batch("DELETE FROM letter_versions; DELETE FROM letters;")?;
        if version(from)? >= 15 {
            tables.extend([
                ("SELECT id,record,kind,status,word_limit,added,position FROM letters ORDER BY rowid", "INSERT INTO letters VALUES(?,?,?,?,?,?,?)"),
                ("SELECT id,letter,file,text,added,submitted,note FROM letter_versions ORDER BY rowid", "INSERT INTO letter_versions VALUES(?,?,?,?,?,?,?)"),
            ]);
        }
    }
    for (select, insert) in tables {
        let mut source = from.prepare(select)?;
        let count = source.column_count();
        let mut rows = source.query([])?;
        let mut dest = tx.prepare(insert)?;
        while let Some(row) = rows.next()? {
            let values = (0..count)
                .map(|i| row.get::<_, rusqlite::types::Value>(i))
                .collect::<rusqlite::Result<Vec<_>>>()?;
            dest.execute(rusqlite::params_from_iter(values))?;
        }
    }
    // Numbers were assigned in the original order while copying. A copy that
    // already has numbers keeps exactly those, so J3 stays J3 after a restore.
    if version(&tx)? >= 9 && version(from)? >= 9 {
        tx.execute("DELETE FROM serials", [])?;
        let mut source = from.prepare("SELECT target,kind,n FROM serials ORDER BY rowid")?;
        let mut rows = source.query([])?;
        let mut dest = tx.prepare("INSERT INTO serials VALUES(?,?,?)")?;
        while let Some(row) = rows.next()? {
            dest.execute(params![
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)?
            ])?;
        }
    }
    verify(&tx)?;
    tx.commit()?;
    Ok(())
}

fn snapshot(db: &Connection, path: &Path, key: &str) -> Result<()> {
    let tmp = tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid destination")?)?;
    {
        let mut archive = connect(tmp.path(), key, false)?;
        archive.execute_batch(SCHEMA)?;
        if version(db)? >= 2 {
            archive.execute_batch(DETAILS)?;
        }
        if version(db)? >= 3 {
            archive.execute_batch(ACADEMICS)?;
        }
        if version(db)? >= 4 {
            archive.execute_batch(ORGANIZER)?;
        }
        if version(db)? >= 5 {
            archive.execute_batch(PRIVACY)?;
        }
        if version(db)? >= 6 {
            archive.execute_batch(GMAIL)?;
        }
        if version(db)? >= 7 {
            archive.execute_batch(EVENTS)?;
        }
        if version(db)? >= 8 {
            archive.execute_batch(FILES)?;
        }
        if version(db)? >= 9 {
            archive.execute_batch(SERIALS)?;
        }
        if version(db)? >= 10 {
            archive.execute_batch(DROPS)?;
        }
        if version(db)? >= 11 {
            archive.execute_batch(COUNTRY)?;
        }
        if version(db)? >= 12 {
            archive.execute_batch(OUTREACH)?;
        }
        if version(db)? >= 13 {
            archive.execute_batch(CVS)?;
        }
        if version(db)? >= 14 {
            archive.execute_batch(WATCH)?;
        }
        if version(db)? >= 15 {
            archive.execute_batch(LETTERS)?;
        }
        replace(db, &mut archive)?;
    }
    verify(&connect(tmp.path(), key, true)?)?;
    tmp.as_file().sync_all()?;
    tmp.persist_noclobber(path)?;
    if version(db)? >= 4 {
        db.execute(
            "INSERT OR REPLACE INTO backup_status VALUES(1,CURRENT_TIMESTAMP)",
            [],
        )?;
    }
    Ok(())
}

fn private_dir(dir: &Path) -> Result<()> {
    fs::DirBuilder::new().recursive(true).mode(0o700).create(dir)?;
    fs::set_permissions(dir, fs::Permissions::from_mode(0o700))?;
    Ok(())
}

/// Writes a plain SQLite copy of an encrypted database to `dest`.
fn decrypt_copy(source: &Path, key: &str, dest: &Path) -> Result<()> {
    // Opening for writing rolls back any interrupted transaction first.
    let db = connect(source, key, false)?;
    verify(&db)?;
    let tmp = tempfile::NamedTempFile::new_in(dest.parent().ok_or("Invalid destination")?)?;
    db.execute_batch("PRAGMA foreign_keys=OFF")?;
    db.execute(
        "ATTACH DATABASE ?1 AS plain KEY ''",
        [tmp.path().to_string_lossy()],
    )?;
    db.query_row("SELECT sqlcipher_export('plain')", [], |_| Ok(()))?;
    db.execute_batch(&format!(
        "PRAGMA plain.user_version={}; PRAGMA plain.application_id=1096045131;",
        version(&db)?
    ))?;
    db.execute_batch("DETACH DATABASE plain")?;
    let copy = connect(tmp.path(), "", true)?;
    verify(&copy)?;
    let count = |db: &Connection| -> Result<Vec<i64>> {
        let mut counts = Vec::new();
        for table in ["jobs", "history", "academics", "documents", "document_links"] {
            let exists: bool = db.query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name=?)",
                [table],
                |r| r.get(0),
            )?;
            if exists {
                counts.push(db.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get(0))?);
            }
        }
        Ok(counts)
    };
    if count(&copy)? != count(&db)? {
        return Err("Copied records differ".into());
    }
    drop(copy);
    tmp.as_file().sync_all()?;
    tmp.persist_noclobber(dest)?;
    Ok(())
}

/// Converts an older hidden, encrypted profile into the master folder once.
/// The old folder is left untouched as a safety copy. Nothing is deleted.
fn adopt(legacy: &Path, layout: &Layout, key: &str) -> Result<()> {
    let old = legacy.join("jobs.db");
    let new = layout.data.join(layout.name);
    if new.try_exists()? || !old.try_exists()? {
        return Ok(());
    }
    // Keep an older app version from writing while the copy is made.
    let lock = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(legacy.join("profile.lock"))?;
    lock.try_lock()
        .map_err(|_| "Close the other ApplyTrack window first.")?;
    decrypt_copy(&old, key, &new)?;
    for entry in fs::read_dir(legacy)?.flatten() {
        let name = entry.file_name();
        let text = name.to_string_lossy();
        if (text.starts_with("daily-") || text.starts_with("before-")) && text.ends_with(".db") {
            let target = layout.backups.join(&name);
            if !target.try_exists()? && decrypt_copy(&entry.path(), key, &target).is_err() {
                // Keep an unreadable snapshot as it was rather than skip it.
                let kept = layout.backups.join("encrypted").join(&name);
                fs::create_dir_all(layout.backups.join("encrypted"))?;
                if !kept.try_exists()? {
                    fs::copy(entry.path(), kept)?;
                }
            }
        }
    }
    let _ = fs::write(
        legacy.join("MOVED.txt"),
        format!(
            "ApplyTrack copied these records to {} on {}.\nThis folder is kept unchanged as a safety copy. You can delete it once you are happy.\n",
            layout.root.as_deref().unwrap_or(&layout.data).display(),
            chrono::Local::now().date_naive()
        ),
    );
    Ok(())
}

impl Store {
    #[cfg(test)]
    fn open(dir: PathBuf, get_key: impl FnOnce(bool) -> Result<String>) -> Result<Self> {
        Self::open_in(Layout::hidden(dir), get_key)
    }

    pub(crate) fn open_in(
        layout: Layout,
        get_key: impl FnOnce(bool) -> Result<String>,
    ) -> Result<Self> {
        private_dir(&layout.data)?;
        private_dir(&layout.backups)?;
        if let Some(root) = &layout.root {
            let note = root.join("README.txt");
            if !note.try_exists()? {
                fs::write(note, README)?;
            }
        }
        let dir = layout.backups.clone();
        let lock = File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(layout.data.join("profile.lock"))?;
        lock.try_lock()
            .map_err(|_| "Close the other ApplyTrack window first.")?;
        let path = layout.data.join(layout.name);
        let legacy = layout
            .legacy
            .as_ref()
            .filter(|old| old.join("jobs.db").exists());
        let key = if layout.plain {
            // The keyring is only needed once, to read an older encrypted profile.
            if let Some(old) = legacy.filter(|_| !path.exists()) {
                adopt(old, &layout, &get_key(true)?)?;
            }
            String::new()
        } else {
            get_key(path.try_exists()?)?
        };
        if !path.try_exists()? {
            let tmp = tempfile::NamedTempFile::new_in(&layout.data)?;
            let mut new = connect(tmp.path(), &key, false)?;
            let tx = new.transaction()?;
            tx.execute_batch(SCHEMA)?;
            tx.execute_batch(DETAILS)?;
            tx.execute_batch(ACADEMICS)?;
            tx.execute_batch(ORGANIZER)?;
            tx.execute_batch(PRIVACY)?;
            if version(&tx)? == 5 {
                tx.execute_batch(GMAIL)?;
            }
            tx.execute_batch(EVENTS)?;
            tx.execute_batch(FILES)?;
            tx.execute_batch(SERIALS)?;
            tx.execute_batch(DROPS)?;
            tx.execute_batch(COUNTRY)?;
            tx.execute_batch(OUTREACH)?;
            tx.execute_batch(CVS)?;
            tx.execute_batch(WATCH)?;
            tx.execute_batch(LETTERS)?;
            tx.commit()?;
            drop(new);
            tmp.persist_noclobber(&path)?;
        }
        let mut db = connect(&path, &key, false)?;
        verify(&db)?;
        if version(&db)? < CURRENT {
            snapshot(
                &db,
                &dir.join(format!("before-v{}-{}.db", CURRENT, Uuid::new_v4())),
                &key,
            )?;
            let tx = db.transaction()?;
            if version(&tx)? == 1 {
                tx.execute_batch(DETAILS)?;
            }
            if version(&tx)? == 2 {
                tx.execute_batch(ACADEMICS)?;
            }
            if version(&tx)? == 3 {
                tx.execute_batch(ORGANIZER)?;
            }
            if version(&tx)? == 4 {
                tx.execute_batch(PRIVACY)?;
            }
            if version(&tx)? == 5 {
                tx.execute_batch(GMAIL)?;
            }
            if version(&tx)? == 6 {
                tx.execute_batch(EVENTS)?;
                crate::gmail::invalidate(&tx)?;
            }
            if version(&tx)? == 7 {
                tx.execute_batch(FILES)?;
            }
            if version(&tx)? == 8 {
                tx.execute_batch(SERIALS)?;
            }
            if version(&tx)? == 9 {
                tx.execute_batch(DROPS)?;
            }
            if version(&tx)? == 10 {
                tx.execute_batch(COUNTRY)?;
            }
            if version(&tx)? == 11 {
                tx.execute_batch(OUTREACH)?;
            }
            if version(&tx)? == 12 {
                tx.execute_batch(CVS)?;
            }
            if version(&tx)? == 13 {
                tx.execute_batch(WATCH)?;
            }
            tx.execute_batch(LETTERS)?;
            verify(&tx)?;
            tx.commit()?;
        }
        let store = Self {
            db,
            dir,
            files: layout.files,
            root: layout.root,
            data: layout.data,
            key,
            _lock: lock,
        };
        // A folder that cannot be written must not hide the records.
        let _ = organizer::materialize(&store.db, &store.files);
        Ok(store)
    }

    fn jobs(&self) -> Result<Vec<Job>> {
        let mut stmt = self.db.prepare(
            "SELECT id,company,title,status,applied,deleted,coalesce(n,0) FROM jobs LEFT JOIN serials ON target=id ORDER BY jobs.rowid DESC",
        )?;
        let mut details = self
            .db
            .prepare("SELECT field,value FROM job_details WHERE job=?")?;
        let mut history = self.db.prepare(
            "SELECT at || ' UTC · ' || event FROM history WHERE job=? ORDER BY rowid DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            let id: String = r.get(0)?;
            let events = history
                .query_map([&id], |h| h.get(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            let fields = details
                .query_map([&id], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<rusqlite::Result<_>>()?;
            Ok(Job {
                details: fields,
                id,
                company: r.get(1)?,
                title: r.get(2)?,
                status: r.get(3)?,
                date: r.get(4)?,
                deleted: r.get(5)?,
                serial: r.get(6)?,
                history: events,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    fn change(&mut self, action: Action) -> Result<()> {
        let tx = self.db.transaction()?;
        let (id, event) = match action {
            Action::Mail { decision } => {
                crate::gmail::review::apply(&tx, decision)?;
                return Ok(tx.commit()?);
            }
            Action::Bulk { ids, status, date } => {
                for id in ids.into_iter().collect::<std::collections::BTreeSet<_>>() {
                    if tx.execute("UPDATE jobs SET status=?, applied=CASE WHEN applied='' AND ?='Applied' THEN ? ELSE applied END WHERE id=? AND deleted=0",params![status,status,date,id])?!=1 {return Err("Missing job".into())}
                    tx.execute(
                        "INSERT INTO history(job,event) VALUES(?,?)",
                        params![id, status],
                    )?;
                }
                return Ok(tx.commit()?);
            }
            Action::Plan { plan } => {
                plan.save(&tx)?;
                return Ok(tx.commit()?);
            }
            Action::Drop { drop, uploads } => {
                drops::save(&tx, drop, uploads)?;
                return Ok(tx.commit()?);
            }
            Action::DropStatus { id, status } => {
                drops::status(&tx, &id, &status)?;
                return Ok(tx.commit()?);
            }
            Action::DropTrash { id, deleted } => {
                drops::trash(&tx, &id, deleted)?;
                return Ok(tx.commit()?);
            }
            Action::Purge { id } => {
                tx.execute(
                    "DELETE FROM history WHERE job=? AND EXISTS(SELECT 1 FROM jobs WHERE id=? AND deleted=1)",
                    params![id, id],
                )?;
                // A program always has a university, so one that is still used stays.
                let used: Option<(String, i64)> = tx
                    .query_row(
                        "SELECT min(p.name),count(*) FROM academic_links l JOIN academics u ON u.id=l.target JOIN academics p ON p.id=l.source WHERE l.target=? AND u.kind='University' AND p.kind='PhD'",
                        [&id],
                        |r| Ok((r.get::<_, Option<String>>(0)?.unwrap_or_default(), r.get(1)?)),
                    )
                    .optional()?;
                if let Some((name, n)) = used.filter(|(_, n)| *n > 0) {
                    let more = if n > 1 { format!(" and {} more", n - 1) } else { String::new() };
                    return Err(format!("This university is still used by “{name}”{more}. Give the program another university or delete it first.").into());
                }
                let mut removed = tx.execute("DELETE FROM jobs WHERE id=? AND deleted=1", [&id])?
                    + tx.execute("DELETE FROM academics WHERE id=? AND archived=1", [&id])?;
                if drops::present(&tx)? {
                    removed += tx.execute("DELETE FROM cv_drops WHERE id=? AND deleted=1", [&id])?;
                }
                if removed != 1 {
                    return Err("Only records in the trash or archive can be deleted".into());
                }
                tx.execute("DELETE FROM document_links WHERE target=?", [&id])?;
                outreach::forget(&tx, &id)?;
                let mut plan = organizer::plan(&tx)?;
                plan.tasks.retain(|t| t.target != id);
                plan.save(&tx)?;
                return Ok(tx.commit()?);
            }
            Action::Task { task } => {
                let mut plan = organizer::plan(&tx)?;
                plan.put(task);
                plan.save(&tx)?;
                return Ok(tx.commit()?);
            }
            Action::Untask { id } => {
                let mut plan = organizer::plan(&tx)?;
                plan.remove(&id)?;
                plan.save(&tx)?;
                return Ok(tx.commit()?);
            }
            Action::Mark { id, value } => {
                let mut plan = organizer::plan(&tx)?;
                plan.mark(id, value);
                plan.save(&tx)?;
                return Ok(tx.commit()?);
            }
            Action::Reminders { rules, enabled } => {
                let mut plan = organizer::plan(&tx)?;
                plan.settings(rules, enabled);
                plan.save(&tx)?;
                return Ok(tx.commit()?);
            }
            Action::Preferences { currency, checklist, placeholders, weekly } => {
                let mut plan = organizer::plan(&tx)?;
                if currency.is_some() {
                    plan.currency = currency;
                }
                if checklist.is_some() {
                    plan.checklist = checklist;
                }
                if placeholders.is_some() {
                    plan.placeholders = placeholders;
                }
                if let Some(mut w) = weekly {
                    // The last week notified is kept by ApplyTrack, not the page.
                    w.last = plan.weekly.as_ref().map(|x| x.last.clone()).unwrap_or_default();
                    plan.weekly = Some(w);
                }
                plan.save(&tx)?;
                return Ok(tx.commit()?);
            }
            Action::Category { category } => {
                outreach::save_category(&tx, category)?;
                return Ok(tx.commit()?);
            }
            Action::Template { template } => {
                outreach::save_template(&tx, template)?;
                return Ok(tx.commit()?);
            }
            Action::Unshelve { id } => {
                outreach::delete(&tx, &id)?;
                return Ok(tx.commit()?);
            }
            Action::Cv { cv, filename, encoded } => {
                let id = crate::cvs::save(&tx, cv)?;
                if let (Some(filename), Some(encoded)) = (filename, encoded) {
                    crate::cvs::replace(&tx, &id, filename, encoded)?;
                }
                return Ok(tx.commit()?);
            }
            Action::CvFile { id, filename, encoded } => {
                crate::cvs::replace(&tx, &id, filename, encoded)?;
                return Ok(tx.commit()?);
            }
            Action::CvCurrent { id, digest } => {
                crate::cvs::restore(&tx, &id, &digest)?;
                return Ok(tx.commit()?);
            }
            Action::CvDefault { category, cv } => {
                crate::cvs::default_for(&tx, &category, &cv)?;
                return Ok(tx.commit()?);
            }
            Action::Uncv { id } => {
                if !crate::cvs::delete(&tx, &id)? {
                    return Err("CV not found. Reload and try again.".into());
                }
                return Ok(tx.commit()?);
            }
            Action::Watch { watch } => {
                crate::watch::save(&tx, watch)?;
                return Ok(tx.commit()?);
            }
            Action::Unwatch { id } => {
                if !crate::watch::delete(&tx, &id)? {
                    return Err("Company not found. Reload and try again.".into());
                }
                return Ok(tx.commit()?);
            }
            Action::Watched { id, outcome } => {
                crate::watch::apply(&tx, &id, outcome)?;
                return Ok(tx.commit()?);
            }
            Action::RoleState { watch, key, state } => {
                crate::watch::role_state(&tx, &watch, &key, &state)?;
                return Ok(tx.commit()?);
            }
            Action::ChangeState { id, state } => {
                crate::watch::change_state(&tx, &id, &state)?;
                return Ok(tx.commit()?);
            }
            Action::Paper { paper, filename, encoded } => {
                crate::papers::save(&tx, paper, filename.zip(encoded))?;
                return Ok(tx.commit()?);
            }
            Action::Unpaper { id } => {
                if !crate::papers::delete(&tx, &id)? {
                    return Err("Paper not found. Reload and try again.".into());
                }
                return Ok(tx.commit()?);
            }
            Action::Letter { letter, text, filename, encoded } => {
                crate::letters::save(&tx, letter, text, filename.zip(encoded))?;
                return Ok(tx.commit()?);
            }
            Action::LetterSubmitted { version, date } => {
                crate::letters::submit(&tx, &version, &date)?;
                return Ok(tx.commit()?);
            }
            Action::LetterCurrent { version } => {
                crate::letters::make_current(&tx, &version)?;
                return Ok(tx.commit()?);
            }
            Action::LetterFrom { from, record, letter_kind } => {
                crate::letters::start_from(&tx, &from, &record, &letter_kind)?;
                return Ok(tx.commit()?);
            }
            Action::Unletter { id } => {
                if !crate::letters::delete(&tx, &id)? {
                    return Err("Letter not found. Reload and try again.".into());
                }
                return Ok(tx.commit()?);
            }
            Action::Weekly { week, text } => {
                organizer::weekly(&tx, week, text)?;
                return Ok(tx.commit()?);
            }
            Action::TemplatesText { text } => {
                outreach::import(&tx, &text)?;
                return Ok(tx.commit()?);
            }
            Action::Sent { sent } => {
                outreach::sent(&tx, sent)?;
                return Ok(tx.commit()?);
            }
            Action::Keep { link } => {
                outreach::save_link(&tx, link)?;
                return Ok(tx.commit()?);
            }
            Action::Unkeep { id } => {
                outreach::delete_link(&tx, &id)?;
                return Ok(tx.commit()?);
            }
            Action::Countries { list } => {
                let mut plan = organizer::plan(&tx)?;
                plan.countries = Some(list);
                plan.save(&tx)?;
                return Ok(tx.commit()?);
            }
            Action::Notify { ids } => {
                organizer::notify(&tx, ids)?;
                return Ok(tx.commit()?);
            }
            Action::Document {
                filename,
                category,
                encoded,
                targets,
            } => {
                organizer::import(&tx, filename, category, encoded, targets)?;
                return Ok(tx.commit()?);
            }
            Action::Link { digest, targets } => {
                organizer::link(&tx, digest, targets, true)?;
                return Ok(tx.commit()?);
            }
            Action::View { digest } => {
                organizer::view(&tx, &self.files, digest)?;
                return Ok(tx.commit()?);
            }
            Action::Unfile { digest } => {
                organizer::remove(&tx, &self.files, &digest)?;
                return Ok(tx.commit()?);
            }
            Action::Academic { record } => {
                academic::save(&tx, record)?;
                return Ok(tx.commit()?);
            }
            Action::Save { id, draft, uploads } => {
                save_with(&tx, id, draft, uploads)?;
                return Ok(tx.commit()?);
            }
            Action::Rename { ids, name } => {
                for id in ids {
                    let old: String = tx.query_row(
                        "SELECT company FROM jobs WHERE id=? AND deleted=0",
                        [&id],
                        |r| r.get(0),
                    )?;
                    tx.execute(
                        "UPDATE jobs SET company=? WHERE id=?",
                        params![name.trim(), id],
                    )?;
                    tx.execute(
                        "INSERT INTO history(job,event) VALUES(?,?)",
                        params![id, format!("Renamed from {old}")],
                    )?;
                }
                return Ok(tx.commit()?);
            }
            Action::Batch { drafts } => {
                if !(1..=10000).contains(&drafts.len()) {
                    return Err("Invalid batch size".into());
                }
                for draft in drafts {
                    save(&tx, None, draft)?;
                }
                return Ok(tx.commit()?);
            }
            Action::Status { id, status, date } => {
                if tx.execute("UPDATE jobs SET status=?,applied=CASE WHEN applied='' AND ?='Applied' THEN ? ELSE applied END WHERE id=? AND deleted=0",params![status,status,date,id])?!=1 {return Err("Missing job".into())}
                (id, status)
            }
            Action::Trash { id, deleted } => {
                if tx.execute(
                    "UPDATE jobs SET deleted=? WHERE id=? AND deleted<>?",
                    params![deleted, id, deleted],
                )? != 1
                {
                    return Err("Missing job".into());
                }
                (
                    id,
                    String::from(if deleted {
                        "Moved to trash"
                    } else {
                        "Restored"
                    }),
                )
            }
            _ => return Err("Invalid edit".into()),
        };
        tx.execute(
            "INSERT INTO history(job,event) VALUES(?,?)",
            params![id, event],
        )?;
        tx.commit()?;
        Ok(())
    }

    fn restore(&mut self, source: &Connection) -> Result<()> {
        verify(source)?;
        snapshot(
            &self.db,
            &self.dir.join(format!("before-{}.db", Uuid::new_v4())),
            &self.key,
        )?;
        let prior = crate::gmail::session(&self.db).map_err(|_| "Gmail session unavailable")?;
        replace(source, &mut self.db)?;
        if let Some(account) = prior {
            account.forget();
        }
        Ok(())
    }

    fn daily(&self) -> Result<()> {
        let path = self
            .dir
            .join(format!("daily-{}.db", chrono::Local::now().date_naive()));
        // Anything you typed or saved is worth a copy, not only jobs and applications.
        let mut count = 0;
        for table in [
            "jobs", "academics", "planner", "documents", "privacy_rules", "cv_drops", "templates", "template_categories",
            "emails", "saved_links", "cvs", "watches", "papers", "letters",
        ] {
            let there: bool = self.db.query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name=?)",
                [table],
                |r| r.get(0),
            )?;
            if there {
                count += self.db.query_row(&format!("SELECT count(*) FROM {table}"), [], |r| r.get::<_, i64>(0))?;
            }
        }
        if count > 0 && !path.try_exists()? {
            snapshot(&self.db, &path, &self.key)?;
            prune(&self.dir);
        }
        Ok(())
    }
}

/// Daily snapshot retention: 30 daily, 12 weekly and 12 monthly copies.
/// Only automatic `daily-YYYY-MM-DD.db` files are considered. Upgrade and
/// pre-restore snapshots and portable exports are never removed here.
fn prune(dir: &Path) -> usize {
    use chrono::{Datelike, NaiveDate};
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    let mut days: Vec<(NaiveDate, PathBuf)> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let day = name.strip_prefix("daily-")?.strip_suffix(".db")?;
            let date = NaiveDate::parse_from_str(day, "%Y-%m-%d").ok()?;
            (date.to_string() == day && e.file_type().ok()?.is_file()).then(|| (date, e.path()))
        })
        .collect();
    days.sort_by(|a, b| b.0.cmp(&a.0));
    let mut keep = std::collections::BTreeSet::new();
    let (mut weeks, mut months) = (Vec::new(), Vec::new());
    for (i, (date, _)) in days.iter().enumerate() {
        let week = (date.iso_week().year(), date.iso_week().week());
        let month = (date.year(), date.month());
        if i < 30 {
            keep.insert(*date);
        }
        if !weeks.contains(&week) && weeks.len() < 12 {
            weeks.push(week);
            keep.insert(*date);
        }
        if !months.contains(&month) && months.len() < 12 {
            months.push(month);
            keep.insert(*date);
        }
    }
    days.into_iter()
        .filter(|(date, path)| !keep.contains(date) && fs::remove_file(path).is_ok())
        .count()
}

fn profile_key(profile: &str, exists: bool) -> Result<String> {
    let entry = keyring::Entry::new("dev.applytrack.desktop", profile)?;
    match entry.get_password() {
        Ok(k) if !k.is_empty() => Ok(k),
        Err(keyring::Error::NoEntry) if !exists => {
            let k = format!("{}{}", Uuid::new_v4(), Uuid::new_v4());
            entry.set_password(&k)?;
            if entry.get_password()? != k {
                return Err(KEY_ERROR.into());
            }
            Ok(k)
        }
        _ => Err(KEY_ERROR.into()),
    }
}

pub(crate) fn dialog(args: &[&str]) -> Result<String> {
    let out = std::process::Command::new("/usr/bin/zenity")
        .args(args)
        .output()?;
    if !out.status.success() {
        return Err("Cancelled".into());
    }
    Ok(String::from_utf8(out.stdout)?
        .trim_end_matches('\n')
        .to_owned())
}

fn password() -> Result<String> {
    let pass = dialog(&[
        "--password",
        "--title=ApplyTrack recovery passphrase (12+ characters)",
    ])?;
    if pass.chars().count() < 12 {
        return Err("Use at least 12 characters.".into());
    }
    Ok(pass)
}

impl Store {
    fn archive(&mut self, action: Action) -> Result<()> {
        if matches!(action, Action::Export) {
            let path = dialog(&[
                "--file-selection",
                "--save",
                "--title=Choose a new backup file (another drive is safest)",
                &format!(
                    "--filename={}/ApplyTrack-backup-{}.db",
                    self.dir.display(),
                    chrono::Local::now().date_naive()
                ),
            ])?;
            if self.key.is_empty() {
                // A plain copy any SQLite tool can open, like the records themselves.
                return snapshot(&self.db, Path::new(&path), "");
            }
            let pass = password()?;
            if pass != dialog(&["--password", "--title=Confirm recovery passphrase"])? {
                return Err("Passphrases differ".into());
            }
            return snapshot(&self.db, Path::new(&path), &pass);
        }
        let local = matches!(action, Action::LocalRestore);
        let start = if local {
            format!("--filename={}/", self.dir.display())
        } else {
            "--file-filter=ApplyTrack backups | *.db *.atbackup".to_owned()
        };
        let path = dialog(&[
            "--file-selection",
            "--title=Select ApplyTrack backup",
            &start,
        ])?;
        // Plain copies open directly. Older encrypted ones need their key or passphrase.
        let source = match connect(Path::new(&path), &self.key, true)
            .or_else(|_| connect(Path::new(&path), "", true))
        {
            Ok(db) => db,
            Err(_) if local => return Err("Snapshot unreadable".into()),
            Err(_) => connect(Path::new(&path), &password()?, true)?,
        };
        source.execute_batch("BEGIN")?;
        verify(&source)?;
        let (total, trash): (i64, i64) = source.query_row(
            "SELECT count(*),coalesce(sum(deleted),0) FROM jobs",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        let count = if version(&source)? >= 3 {
            academic::list(&source)?.len()
        } else {
            0
        };
        let (tasks, docs) = if version(&source)? >= 4 {
            (
                organizer::plan(&source)?.tasks.len(),
                organizer::documents(&source, Path::new("/nonexistent"))?.len(),
            )
        } else {
            (0, 0)
        };
        let privacy_notice = if version(&source)? >= 5 {
            "This also replaces your email privacy rules."
        } else {
            "Your current email privacy rules will be kept."
        };
        dialog(&["--question","--title=Replace all records?",&format!("--text=Replace ALL records with {} active jobs, {trash} trashed jobs, {count} academic records, {tasks} manual tasks and {docs} documents? {privacy_notice} Gmail will disconnect locally. A local snapshot of current data will be saved first.",total-trash),"--default-cancel"])?;
        self.restore(&source)
    }
}

// Keep contact lists out of unrelated workspace responses.
#[tauri::command]
pub async fn privacy_rules(
    app: tauri::AppHandle,
    update: Option<privacy::Policy>,
) -> std::result::Result<privacy::Policy, String> {
    if crate::smoke_test_enabled() {
        return if update.is_none() {
            Ok(privacy::Policy::default())
        } else {
            Err("Startup check is read-only.".into())
        };
    }
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Storage>();
        let guard = state.0.lock().map_err(|_| OPEN_ERROR)?;
        let store = guard.as_ref().ok_or(OPEN_ERROR)?;
        if let Some(policy) = update {
            policy.validate()?;
            app.state::<crate::gmail::Control>().stop();
            store
                .daily()
                .map_err(|_| "Could not verify the daily snapshot.")?;
            let tx = store.db.unchecked_transaction().map_err(|_| OPEN_ERROR)?;
            policy
                .save(&tx)
                .map_err(|_| "Unable to save privacy rules.")?;
            crate::gmail::invalidate(&tx)?;
            tx.commit().map_err(|_| OPEN_ERROR)?;
        }
        privacy::load(&store.db).map_err(|_| "Unable to load privacy rules.".to_string())
    })
    .await
    .map_err(|_| OPEN_ERROR.to_string())?
}

/// Reads a document for the built-in viewer, or shows a file or the master
/// folder in the file manager. Nothing here changes records.
#[tauri::command]
pub async fn document_file(
    app: tauri::AppHandle,
    digest: Option<String>,
    action: String,
) -> std::result::Result<String, String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Storage>();
        let guard = state.0.lock().map_err(|_| OPEN_ERROR)?;
        let store = guard.as_ref().ok_or(OPEN_ERROR)?;
        file_action(store, digest, &action).map_err(|_| {
            "The file could not be opened. Check that the ApplyTrack folder is available.".to_string()
        })
    })
    .await
    .map_err(|_| OPEN_ERROR.to_string())?
}

fn file_action(store: &Store, digest: Option<String>, action: &str) -> Result<String> {
    match (action, digest) {
        ("read", Some(d)) => organizer::read(&store.db, &store.files, &d),
        ("reveal", Some(d)) => {
            let path = organizer::located(&store.db, &store.files, &d)?.1;
            organizer::reveal(path.parent().ok_or("No folder")?)?;
            Ok(String::new())
        }
        ("folder", None) => {
            organizer::reveal(store.root.as_ref().unwrap_or(&store.files))?;
            Ok(String::new())
        }
        _ => Err("Unknown file action".into()),
    }
}

impl Store {
    /// Keeps a readable copy of every template in the ApplyTrack folder, so a
    /// copy of that folder carries the templates too. Only the master folder.
    fn template_copy(&self) -> Result<()> {
        let Some(root) = &self.root else { return Ok(()) };
        let all = outreach::list(&self.db)?;
        let path = root.join("Templates").join("ApplyTrack templates.txt");
        if all.categories.is_empty() && !path.exists() {
            return Ok(());
        }
        let text = outreach::to_text(&all);
        if fs::read_to_string(&path).ok().as_deref() == Some(text.as_str()) {
            return Ok(());
        }
        fs::create_dir_all(root.join("Templates"))?;
        let mut tmp = tempfile::NamedTempFile::new_in(root.join("Templates"))?;
        std::io::Write::write_all(&mut tmp, text.as_bytes())?;
        tmp.as_file().sync_all()?;
        tmp.persist(&path)?;
        Ok(())
    }
}

/// Saves every template to a text file, or adds templates from one. The file
/// windows are Zenity's; the text never leaves this computer.
#[tauri::command]
pub async fn templates_file(app: tauri::AppHandle, action: String) -> std::result::Result<String, String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || -> std::result::Result<String, String> {
        let state = app.state::<Storage>();
        let guard = state.0.lock().map_err(|_| OPEN_ERROR)?;
        let store = guard.as_ref().ok_or(OPEN_ERROR)?;
        match action.as_str() {
            "export" => {
                let text = outreach::to_text(&outreach::list(&store.db).map_err(|_| OPEN_ERROR)?);
                let path = PathBuf::from(dialog(&[
                    "--file-selection",
                    "--save",
                    "--confirm-overwrite",
                    "--title=Save templates as a text file",
                    "--filename=ApplyTrack templates.txt",
                ]).map_err(|_| "Cancelled")?);
                (|| -> Result<()> {
                    let mut file = tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid destination")?)?;
                    std::io::Write::write_all(&mut file, text.as_bytes())?;
                    file.as_file().sync_all()?;
                    file.persist(&path)?;
                    Ok(())
                })()
                .map_err(|_| "The templates could not be saved there. Choose another folder.".to_string())?;
                Ok(String::new())
            }
            "import" => {
                let path = PathBuf::from(dialog(&[
                    "--file-selection",
                    "--title=Add templates from a text file",
                    "--file-filter=Text files | *.txt",
                ]).map_err(|_| "Cancelled")?);
                let meta = fs::metadata(&path).map_err(|_| "The file could not be read.")?;
                if meta.len() > 2_000_000 {
                    return Err("That file is too large for templates.".into());
                }
                let text = fs::read_to_string(&path).map_err(|_| "The file could not be read as text.")?;
                store.daily().map_err(|_| "Daily snapshot failed. Check free space before retrying.")?;
                let tx = store.db.unchecked_transaction().map_err(|_| OPEN_ERROR)?;
                let added = outreach::import(&tx, &text).map_err(|e| e.to_string())?;
                tx.commit().map_err(|_| OPEN_ERROR)?;
                let _ = store.template_copy();
                Ok(added.to_string())
            }
            _ => Err("Unknown action".into()),
        }
    })
    .await
    .map_err(|_| OPEN_ERROR.to_string())?
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Workspace {
    verified: Option<String>,
    plan: organizer::Plan,
    documents: Vec<organizer::Document>,
    /// The folder the person can open to find their files.
    folder: String,
    jobs: Vec<Job>,
    academics: Vec<academic::Record>,
    drops: Vec<drops::CvDrop>,
    outreach: outreach::Outreach,
    cvs: crate::cvs::Library,
    watching: crate::watch::Watching,
    papers: Vec<crate::papers::Paper>,
    letters: Vec<crate::letters::Letter>,
}
#[tauri::command]
pub async fn records(
    app: tauri::AppHandle,
    action: Action,
) -> std::result::Result<Workspace, String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Storage>();
        let home = home(&app).map_err(|_| OPEN_ERROR)?;
        dispatch(&state, home, action)
    })
    .await
    .map_err(|_| OPEN_ERROR.to_string())?
}

/// Checks the given watched companies now: downloads without holding the
/// store, then stores each result. A desktop notification says how many new
/// roles or changed pages there are, for companies that ask for one.
pub(crate) fn run_checks(
    state: &Storage,
    home: &dyn Fn() -> std::result::Result<Home, String>,
    ids: &[String],
    get: &dyn Fn(&str, crate::fetch::Want) -> Result<String>,
    notify: bool,
) -> std::result::Result<Workspace, String> {
    let mut w = dispatch(state, home()?, Action::Load)?;
    let watches: Vec<crate::watch::Watch> = w.watching.watches.iter().filter(|x| ids.contains(&x.id)).cloned().collect();
    let mut news = 0;
    for watch in watches {
        let before = w.watching.roles.iter().filter(|r| r.watch == watch.id).count() + w.watching.changes.iter().filter(|c| c.watch == watch.id).count();
        let outcome = crate::watch::check(&watch, get);
        w = dispatch(state, home()?, Action::Watched { id: watch.id.clone(), outcome })?;
        let after = w.watching.roles.iter().filter(|r| r.watch == watch.id).count() + w.watching.changes.iter().filter(|c| c.watch == watch.id).count();
        if watch.notify {
            news += after.saturating_sub(before);
        }
    }
    if notify && news > 0 {
        let text = format!("{news} new role{} or page change{} at the companies you watch.", if news == 1 { "" } else { "s" }, if news == 1 { "" } else { "s" });
        let _ = std::process::Command::new("/usr/bin/notify-send").args(["--app-name=ApplyTrack", "ApplyTrack", &text]).status();
    }
    Ok(w)
}

#[tauri::command]
pub async fn check_watches(app: tauri::AppHandle, ids: Vec<String>) -> std::result::Result<Workspace, String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Storage>();
        run_checks(&state, &|| home(&app).map_err(|_| OPEN_ERROR.to_string()), &ids, &|u, w| crate::fetch::get(u, w), true)
    })
    .await
    .map_err(|_| OPEN_ERROR.to_string())?
}

#[tauri::command]
pub async fn watch_detect(url: String) -> std::result::Result<crate::watch::Detected, String> {
    tauri::async_runtime::spawn_blocking(move || crate::watch::detect(&url, &|u, w| crate::fetch::get(u, w)).map_err(|e| e.to_string()))
        .await
        .map_err(|_| "Reading the link was interrupted.".to_string())?
}

/// Where records live. Normal desktop use gets one visible master folder.
pub(crate) enum Home {
    /// The older hidden app data folder, kept for development builds and
    /// isolated profiles that set their own XDG_DATA_HOME.
    Hidden(PathBuf),
    Master { root: PathBuf, legacy: PathBuf },
}

fn home(app: &tauri::AppHandle) -> Result<Home> {
    use tauri::Manager;
    let data = app.path().app_data_dir()?;
    if let Some(dir) = std::env::var_os("APPLYTRACK_HOME").filter(|d| !d.is_empty()) {
        return Ok(Home::Master {
            root: dir.into(),
            legacy: data,
        });
    }
    let standard = std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".local/share"));
    let isolated = std::env::var_os("XDG_DATA_HOME")
        .filter(|d| !d.is_empty())
        .is_some_and(|d| Some(PathBuf::from(d)) != standard);
    if cfg!(debug_assertions) || isolated {
        return Ok(Home::Hidden(data));
    }
    let documents = app
        .path()
        .document_dir()
        .or_else(|_| app.path().home_dir().map(|h| h.join("Documents")))?;
    Ok(Home::Master {
        root: documents.join("ApplyTrack"),
        legacy: data,
    })
}

fn dispatch(
    state: &Storage,
    home: Home,
    action: Action,
) -> std::result::Result<Workspace, String> {
    let mut guard = state.0.lock().map_err(|_| OPEN_ERROR)?;
    if guard.is_none() {
        let profile = if cfg!(test) {
            "test-only"
        } else if cfg!(debug_assertions) {
            "development"
        } else {
            "desktop"
        };
        let mut key_failed = false;
        let layout = match home {
            Home::Hidden(root) => Layout::hidden(root.join(profile)),
            Home::Master { root, legacy } => Layout::master(root, Some(legacy.join(profile))),
        };
        let opened = Store::open_in(layout, |exists| {
            let result = profile_key(profile, exists);
            key_failed = result.is_err();
            result
        })
        .map_err(|err| {
            if key_failed {
                KEY_ERROR
            } else if err.to_string().starts_with("Close the other") {
                "Close the other ApplyTrack window first."
            } else {
                OPEN_ERROR
            }
        })?;
        *guard = Some(opened);
    }
    let store = guard.as_mut().ok_or(OPEN_ERROR)?;
    const ARCHIVE_ERROR: &str = "Backup operation cancelled or failed. Check Zenity, the passphrase and the file. Exports need a new filename.";
    match action {
        Action::Export | Action::Import | Action::LocalRestore => {
            store.archive(action).map_err(|_| ARCHIVE_ERROR)?
        }
        other => {
            store
                .daily()
                .map_err(|_| "Daily snapshot failed. Check free space before retrying.")?;
            if !matches!(other, Action::Load) {
                store.change(other).map_err(|err| {
                    let text = err.to_string();
                    const PLAIN: [&str; 46] = ["This university", "Use valid", "Each note", "Task not found", "Template not found", "Saved link not found", "Only records in the trash", "Email is too long", "Letter ", "Missing drop", "Write ", "Document ", "Choose ", "Give ", "Save a link", "Follow-up days", "This is not", "Each template", "Unknown time zone", "Too many", "This is the same", "A CV called", "That CV file", "CV not found", "Version not found", "Update ApplyTrack", "Give the company", "Use a web address", "Check the link again", "Too many keywords", "Role not found", "Change not found", "Company not found", "Give the paper", "Choose a reading", "Write the year", "Authors, venue", "Each review", "Paper not found", "Missing record", "Write a word limit", "Letter text", "This record already", "Letter not found", "That letter", "Weekly "];
                    if PLAIN.iter().any(|p| text.starts_with(p)) {
                        text
                    } else {
                        "Record could not be saved. Check fields, dates and disk space.".into()
                    }
                })?;
            }
            let _ = organizer::materialize(&store.db, &store.files);
            let _ = store.template_copy();
        }
    }
    Ok(Workspace {
        verified: store
            .db
            .query_row("SELECT verified FROM backup_status", [], |r| r.get(0))
            .optional()
            .map_err(|_| OPEN_ERROR)?,
        plan: organizer::plan(&store.db).map_err(|_| OPEN_ERROR)?,
        documents: organizer::documents(&store.db, &store.files).map_err(|_| OPEN_ERROR)?,
        folder: {
            let path = store.root.as_ref().unwrap_or(&store.files);
            match std::env::var_os("HOME").map(PathBuf::from) {
                Some(home) if path.starts_with(&home) => format!(
                    "~/{}",
                    path.strip_prefix(&home).unwrap_or(path).display()
                ),
                _ => path.display().to_string(),
            }
        },
        jobs: store.jobs().map_err(|_| OPEN_ERROR)?,
        academics: academic::list(&store.db).map_err(|_| OPEN_ERROR)?,
        drops: drops::list(&store.db).map_err(|_| OPEN_ERROR)?,
        outreach: outreach::list(&store.db).map_err(|_| OPEN_ERROR)?,
        cvs: crate::cvs::list(&store.db).map_err(|_| OPEN_ERROR)?,
        watching: crate::watch::list(&store.db).map_err(|_| OPEN_ERROR)?,
        papers: crate::papers::list(&store.db).map_err(|_| OPEN_ERROR)?,
        letters: crate::letters::list(&store.db).map_err(|_| OPEN_ERROR)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::prelude::*;
    #[test]
    #[ignore = "Requires a disposable Secret Service session"]
    fn keyring_restart() {
        assert_eq!(
            std::env::var("APPLYTRACK_TEST_KEYRING").as_deref(),
            Ok("isolated")
        );
        let root = tempfile::tempdir().unwrap();
        let state = Storage::default();
        let jobs = dispatch(&state, Home::Hidden(root.path().into()), add()).unwrap();
        drop(state);
        let loaded = dispatch(&Storage::default(), Home::Hidden(root.path().into()), Action::Load).unwrap();
        assert!(jobs.verified.is_none());
        assert!(loaded.verified.is_some());
        assert_eq!(loaded.jobs, jobs.jobs);
        assert_eq!(loaded.academics, jobs.academics);
        assert_eq!(loaded.documents, jobs.documents);
        assert_eq!(loaded.plan, jobs.plan);
    }

    #[test]
    #[ignore = "Requires scripts/check-migration.sh and its isolated Secret Service"]
    fn seed_hidden_profile() -> Result<()> {
        let home = PathBuf::from(std::env::var("HOME")?);
        assert!(home.starts_with("/tmp"));
        let dir = home.join(".local/share/dev.applytrack.desktop/desktop");
        let mut store = Store::open(dir, |exists| profile_key("desktop", exists))?;
        store.change(add())?;
        let id = store.jobs()?[0].id.clone();
        store.change(Action::Document {
            filename: "Synthetic CV.pdf".into(),
            category: "CV".into(),
            encoded: BASE64_STANDARD.encode(b"%PDF-1.4 synthetic migration check"),
            targets: vec![id],
        })?;
        store.daily()?;
        Ok(())
    }

    #[test]
    #[ignore = "Requires scripts/check-upgrade.sh and its isolated Secret Service"]
    fn packaged_upgrade() -> Result<()> {
        let root = PathBuf::from(std::env::var("APPLYTRACK_UPGRADE_ROOT")?);
        assert_eq!(root, PathBuf::from(std::env::var("HOME")?));
        assert!(root.starts_with("/tmp"));
        let profile = root.join("data/dev.applytrack.desktop/desktop");
        let path = profile.join("jobs.db");
        let key = profile_key("desktop", true)?;
        let db = connect(&path, &key, true)?;
        verify(&db)?;
        // 5 rehearses 0.6.0 to the current schema, CURRENT - 1 the previous
        // release (1.5.2 to 1.6.0). CURRENT rehearses a same-schema
        // upgrade such as 1.0.0-rc.1 to 1.0.0, which must not migrate or snapshot.
        let from: i64 = std::env::var("APPLYTRACK_UPGRADE_FROM")
            .unwrap_or_else(|_| "5".into())
            .parse()?;
        let pre_upgrade = |profile: &Path| -> Result<Vec<PathBuf>> {
            Ok(fs::read_dir(profile)?
                .flatten()
                .filter(|f| f.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-")))
                .map(|f| f.path())
                .collect())
        };
        match std::env::var("APPLYTRACK_UPGRADE_STEP")?.as_str() {
            "seed" if from == CURRENT => {
                assert_eq!(version(&db)?, CURRENT);
                assert!(pre_upgrade(&profile)?.is_empty());
                drop(db);
                let db = connect(&path, &key, false)?;
                let tx = db.unchecked_transaction()?;
                save(&tx, None, sample())?;
                tx.commit()?;
            }
            "verify" if from == CURRENT => {
                assert_eq!(version(&db)?, CURRENT);
                assert!(pre_upgrade(&profile)?.is_empty());
                let count:i64=db.query_row("SELECT count(*) FROM jobs JOIN job_details ON job=id WHERE company='Synthetic Company' AND field='jobId' AND value='TEST-42'",[],|r|r.get(0))?;
                assert_eq!(count, 1);
                let scratch = tempfile::tempdir()?;
                let archive = scratch.path().join("portable.db");
                drop(db);
                snapshot(&connect(&path, &key, false)?, &archive, "synthetic recovery passphrase")?;
                let fresh = tempfile::tempdir()?;
                let mut recovered =
                    Store::open(fresh.path().into(), |_| Ok("synthetic-recovery".into()))?;
                recovered.restore(&connect(&archive, "synthetic recovery passphrase", true)?)?;
                assert_eq!(recovered.jobs()?[0].details["jobId"], "TEST-42");
            }
            "seed" => {
                assert_eq!(version(&db)?, from);
                drop(db);
                let db = connect(&path, &key, false)?;
                let tx = db.unchecked_transaction()?;
                save(&tx, None, sample())?;
                tx.commit()?;
            }
            "verify" => {
                assert_eq!(version(&db)?, CURRENT);
                let snapshots = fs::read_dir(&profile)?.collect::<std::io::Result<Vec<_>>>()?;
                let mut old = snapshots
                    .iter()
                    .filter(|f| f.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-")));
                let backup = connect(
                    &old.next().ok_or("Missing upgrade snapshot")?.path(),
                    &key,
                    true,
                )?;
                assert!(old.next().is_none());
                verify(&backup)?;
                assert_eq!(version(&backup)?, from);
                for source in [&backup, &db] {
                    let count:i64=source.query_row("SELECT count(*) FROM jobs JOIN job_details ON job=id WHERE company='Synthetic Company' AND field='jobId' AND value='TEST-42'",[],|r|r.get(0))?;
                    assert_eq!(count, 1);
                }
                let fresh = tempfile::tempdir()?;
                let mut recovered =
                    Store::open(fresh.path().into(), |_| Ok("synthetic-recovery".into()))?;
                recovered.restore(&backup)?;
                assert_eq!(recovered.jobs()?[0].details["jobId"], "TEST-42");
            }
            _ => return Err("Unexpected upgrade step".into()),
        }
        Ok(())
    }

    fn academic_record(
        kind: &str,
        name: &str,
        status: &str,
        links: Vec<String>,
    ) -> academic::Record {
        academic::Record {
            id: Uuid::new_v4().to_string(),
            kind: kind.into(),
            name: name.into(),
            status: status.into(),
            archived: false,
            links,
            body: Default::default(),
            serial: 0,
        }
    }

    #[test]
    fn academic_links_survive_restart_and_portable_restore() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let open = || Store::open(tmp.path().join("source"), |_| Ok("synthetic source".into()));
        let mut store = open()?;
        let university = academic_record("University", "Test University", "Shortlisted", vec![]);
        let mut links = vec![university.id.clone()];
        store.change(Action::Academic { record: university })?;
        for n in 1..=5 {
            let mut record = academic_record(
                "Professor",
                &format!("Professor {n}"),
                "Interested",
                vec![links[0].clone()],
            );
            record
                .body
                .fields
                .insert("Funding".into(), "Unknown".into());
            links.push(record.id.clone());
            store.change(Action::Academic { record })?;
        }
        let mut program = academic_record("PhD", "Biology", "Preparing", links.clone());
        program.body.checklist.push(academic::Item {
            text: "Statement".into(),
            done: true,
        });
        let program_id = program.id.clone();
        store.change(Action::Academic { record: program })?;
        store.change(Action::Academic {
            record: academic_record("Scholarship", "Independent", "Discovered", vec![]),
        })?;
        let bad = academic_record("PhD", "Invalid", "Preparing", vec![program_id]);
        assert!(store.change(Action::Academic { record: bad }).is_err());
        drop(store);
        let store = open()?;
        let entries = academic::list(&store.db)?;
        assert_eq!(entries.len(), 8);
        assert!(entries[0].links.is_empty());
        assert_eq!(entries[1].links, links);
        assert!(entries[1].body.checklist[0].done);
        store.daily()?;
        let daily = store
            .dir
            .join(format!("daily-{}.db", chrono::Local::now().date_naive()));
        assert!(daily.is_file());
        let backup = tmp.path().join("academic.atbackup");
        snapshot(&store.db, &backup, "synthetic export")?;
        let mut dest = Store::open(tmp.path().join("restored"), |_| Ok("different key".into()))?;
        dest.restore(&connect(&backup, "synthetic export", true)?)?;
        assert_eq!(academic::list(&dest.db)?, entries);
        Ok(())
    }

    #[test]
    fn format_two_upgrade_preserves_job_details_and_restore_clears_academics() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let old = connect(&tmp.path().join("jobs.db"), "synthetic", false)?;
        old.execute_batch(SCHEMA)?;
        old.execute_batch(DETAILS)?;
        save(&old, None, sample())?;
        drop(old);
        let mut store = Store::open(tmp.path().into(), |_| Ok("synthetic".into()))?;
        assert_eq!(version(&store.db)?, CURRENT);
        let jobs = store.jobs()?;
        assert_eq!(jobs[0].details["jobId"], "TEST-42");
        store.change(Action::Academic {
            record: academic_record("Scholarship", "Grant", "Awarded", vec![]),
        })?;
        let file = fs::read_dir(tmp.path())?
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-")))
            .unwrap();
        let source = connect(&file.path(), "synthetic", true)?;
        assert_eq!(version(&source)?, 2);
        store.restore(&source)?;
        assert!(academic::list(&store.db)?.is_empty());
        assert_eq!(store.jobs()?, jobs);
        Ok(())
    }
    #[test]
    fn submitted_versions_and_plan_survive_upgrade_and_restore() -> Result<()> {
        use base64::prelude::*;
        let dir = tempfile::tempdir()?;
        let old = connect(&dir.path().join("jobs.db"), "test", false)?;
        for sql in [SCHEMA, DETAILS, ACADEMICS] {
            old.execute_batch(sql)?;
        }
        save(&old, None, sample())?;
        save(&old, None, sample())?;
        drop(old);
        let mut store = Store::open(dir.path().into(), |_| Ok("test".into()))?;
        let jobs = store.jobs()?;
        let (a, b) = (jobs[0].id.clone(), jobs[1].id.clone());
        let add_doc = |data: &str, link: String| Action::Document {
            filename: "CV.pdf".into(),
            category: "CV".into(),
            encoded: BASE64_STANDARD.encode(data),
            targets: vec![link],
        };
        store.change(add_doc("first", a.clone()))?;
        store.change(add_doc("first", b.clone()))?;
        store.change(add_doc("second", b.clone()))?;
        let docs = organizer::documents(&store.db, Path::new("/nonexistent"))?;
        assert_eq!(docs.len(), 2);
        let targets =
            |doc: &organizer::Document| serde_json::to_value(doc).unwrap()["links"].clone();
        assert_eq!(targets(&docs[1]), serde_json::json!([a, b]));
        assert_eq!(targets(&docs[0]), serde_json::json!([b]));
        let plan = serde_json::from_value(
            serde_json::json!({"tasks":[{"id":Uuid::new_v4().to_string(),"title":"Review","kind":"Task","due":"2027-03-01","zone":"","target":a}],"marks":{},"rules":{},"enabled":false,"notified":[]}),
        )?;
        store.change(Action::Plan { plan })?;
        let archive = dir.path().join("portable");
        snapshot(&store.db, &archive, "test passphrase")?;
        let mut clean = Store::open(dir.path().join("other"), |_| Ok("different".into()))?;
        clean.restore(&connect(&archive, "test passphrase", true)?)?;
        assert_eq!(organizer::documents(&clean.db, Path::new("/nonexistent"))?, docs);
        assert_eq!(organizer::plan(&clean.db)?, organizer::plan(&store.db)?);
        let corrupt = connect(&archive, "test passphrase", false)?;
        corrupt.execute("UPDATE documents SET content=x'1234'", [])?;
        assert!(clean.restore(&corrupt).is_err());
        assert_eq!(organizer::documents(&clean.db, Path::new("/nonexistent"))?, docs);
        Ok(())
    }
    #[test]
    fn privacy_round_trip_and_format_four_upgrade() -> Result<()> {
        let root = tempfile::tempdir()?;
        let dir = root.path().join("profile");
        fs::create_dir(&dir)?;
        let old = connect(&dir.join("jobs.db"), "synthetic", false)?;
        for migration in [SCHEMA, DETAILS, ACADEMICS, ORGANIZER] {
            old.execute_batch(migration)?;
        }
        save(&old, None, sample())?;
        drop(old);
        let open = || Store::open(dir.clone(), |_| Ok("synthetic".into()));
        let store = open()?;
        assert_eq!(version(&store.db)?, CURRENT);
        assert_eq!(store.jobs()?.len(), 1);
        let mut config = serde_json::to_value(privacy::load(&store.db)?)?;
        config["blocked"] = serde_json::json!(["do-not-read@example.test"]);
        config["mode"] = serde_json::json!("Strict");
        let policy: privacy::Policy = serde_json::from_value(config.clone())?;
        policy.save(&store.db)?;
        drop(store);
        let mut store = open()?;
        assert_eq!(serde_json::to_value(privacy::load(&store.db)?)?, config);
        let archive = root.path().join("private.atbackup");
        snapshot(&store.db, &archive, "portable test")?;
        let mut clean = Store::open(root.path().join("new"), |_| Ok("different key".into()))?;
        clean.restore(&connect(&archive, "portable test", true)?)?;
        assert_eq!(serde_json::to_value(privacy::load(&clean.db)?)?, config);
        let older = fs::read_dir(&dir)?
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-")))
            .unwrap();
        let source = connect(&older.path(), "synthetic", true)?;
        assert_eq!(version(&source)?, 4);
        store.restore(&source)?;
        assert_eq!(serde_json::to_value(privacy::load(&store.db)?)?, config);
        Ok(())
    }
    #[test]
    fn upgrade_from_v5_excludes_gmail_from_archives() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let old = connect(&dir.path().join("jobs.db"), "test", false)?;
        for migration in [SCHEMA, DETAILS, ACADEMICS, ORGANIZER, PRIVACY] {
            old.execute_batch(migration)?;
        }
        privacy::Policy::default().save(&old)?;
        drop(old);
        let store = Store::open(dir.path().into(), |_| Ok("test".into()))?;
        assert_eq!(version(&store.db)?, CURRENT);
        store
            .db
            .execute("INSERT INTO gmail_session VALUES(1,'synthetic state')", [])?;
        let backup = dir.path().join("portable");
        snapshot(&store.db, &backup, "archive")?;
        let restored = connect(&backup, "archive", true)?;
        assert!(crate::gmail::session(&restored).unwrap().is_none());
        assert_eq!(
            restored.query_row("SELECT count(*) FROM privacy_rules", [], |r| r
                .get::<_, i64>(0))?,
            1
        );
        Ok(())
    }
    fn add() -> Action {
        Action::Save {
            id: None,
            draft: sample(),
            uploads: vec![],
        }
    }
    fn sample() -> Draft {
        Draft {
            details: BTreeMap::from([("jobId".into(), "TEST-42".into())]),
            company: "Synthetic Company".into(),
            title: "Designer".into(),
            status: "Applied".into(),
            date: "2026-12-01".into(),
        }
    }
    #[test]
    fn master_folder_converts_old_profile_to_plain_files_and_keeps_the_original() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let legacy = tmp.path().join("hidden/desktop");
        let pdf = b"%PDF-1.4 synthetic cv".to_vec();
        {
            let mut old = Store::open(legacy.clone(), |_| Ok("legacy key".into()))?;
            old.change(add())?;
            let id = old.jobs()?[0].id.clone();
            old.change(Action::Document {
                filename: "Synthetic CV.pdf".into(),
                category: "CV".into(),
                encoded: BASE64_STANDARD.encode(&pdf),
                targets: vec![id],
            })?;
            old.daily()?;
            old.db.execute("INSERT INTO gmail_session VALUES(1,'{}')", [])?;
        }
        let before = fs::read(legacy.join("jobs.db"))?;
        let root = tmp.path().join("Documents/ApplyTrack");
        let mut asked = 0;
        let store = Store::open_in(Layout::master(root.clone(), Some(legacy.clone())), |exists| {
            asked += 1;
            assert!(exists);
            Ok("legacy key".into())
        })?;
        assert_eq!(asked, 1);
        // Plain SQLite, readable without any key.
        let db_file = root.join("Data/applytrack.db");
        assert!(fs::read(&db_file)?.starts_with(b"SQLite format 3"));
        assert_eq!(store.jobs()?.len(), 1);
        assert_eq!(version(&store.db)?, CURRENT);
        let session: i64 = store.db.query_row("SELECT count(*) FROM gmail_session", [], |r| r.get(0))?;
        assert_eq!(session, 1, "a connected Gmail account stays connected");
        assert_eq!(fs::read(root.join("Documents/CVs/Synthetic CV.pdf"))?, pdf);
        assert!(root.join("README.txt").is_file());
        let daily = fs::read_dir(root.join("Backups"))?
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with("daily-"))
            .ok_or("missing copied snapshot")?;
        assert!(fs::read(daily.path())?.starts_with(b"SQLite format 3"));
        // The old encrypted profile is untouched apart from a note.
        assert_eq!(fs::read(legacy.join("jobs.db"))?, before);
        assert!(legacy.join("MOVED.txt").is_file());
        drop(store);
        // Later launches never ask the keyring again.
        let store = Store::open_in(Layout::master(root.clone(), Some(legacy)), |_| {
            Err("keyring should not be needed".into())
        })?;
        assert_eq!(store.jobs()?.len(), 1);
        Ok(())
    }

    #[test]
    fn job_form_attachments_are_files_linked_to_the_job() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let root = tmp.path().join("ApplyTrack");
        let mut store = Store::open_in(Layout::master(root.clone(), None), |_| {
            Err("a fresh master folder needs no keyring".into())
        })?;
        let mut draft = sample();
        draft.details.insert("cover".into(), "Dear team, synthetic letter.".into());
        store.change(Action::Save {
            id: None,
            draft,
            uploads: vec![Upload {
                field: "cv".into(),
                filename: "Resume 2027.pdf".into(),
                encoded: BASE64_STANDARD.encode(b"%PDF-1.7 one"),
            }],
        })?;
        organizer::materialize(&store.db, &store.files)?;
        let job = &store.jobs()?[0];
        let digest = job.details["cv"].strip_prefix("doc:").ok_or("cv not a file")?.to_owned();
        assert_eq!(job.details["cover"], "Dear team, synthetic letter.");
        let docs = organizer::documents(&store.db, &store.files)?;
        let doc = serde_json::to_value(&docs[0])?;
        assert_eq!(doc["links"], serde_json::json!([job.id]));
        let path = PathBuf::from(doc["path"].as_str().ok_or("no file")?);
        assert_eq!(path, root.join("Documents/CVs/Resume 2027.pdf"));
        // A different file with the same name never overwrites the first.
        let id = job.id.clone();
        store.change(Action::Document {
            filename: "Resume 2027.pdf".into(),
            category: "CV".into(),
            encoded: BASE64_STANDARD.encode(b"%PDF-1.7 two"),
            targets: vec![],
        })?;
        organizer::materialize(&store.db, &store.files)?;
        assert_eq!(fs::read(&path)?, b"%PDF-1.7 one");
        assert_eq!(fs::read(root.join("Documents/CVs/Resume 2027 (2).pdf"))?, b"%PDF-1.7 two");
        // Reusing a stored CV links it, and an unknown one is refused.
        let mut again = sample();
        again.details.insert("cv".into(), format!("doc:{digest}"));
        store.change(Action::Save { id: Some(id.clone()), draft: again.clone(), uploads: vec![] })?;
        again.details.insert("cv".into(), "doc:0000".into());
        assert!(store.change(Action::Save { id: Some(id.clone()), draft: again, uploads: vec![] }).is_err());
        // Removing the CV from the job unlinks the file but keeps it.
        store.change(Action::Save { id: Some(id), draft: sample(), uploads: vec![] })?;
        let links: i64 = store.db.query_row("SELECT count(*) FROM document_links WHERE digest=?", [&digest], |r| r.get(0))?;
        assert_eq!(links, 0);
        assert_eq!(organizer::documents(&store.db, &store.files)?.len(), 2);
        assert_eq!(BASE64_STANDARD.decode(organizer::read(&store.db, &store.files, &digest)?)?, b"%PDF-1.7 one");
        // A deleted file in the folder comes back from the stored copy.
        fs::remove_file(&path)?;
        organizer::materialize(&store.db, &store.files)?;
        assert_eq!(fs::read(&path)?, b"%PDF-1.7 one");
        Ok(())
    }

    #[test]
    fn restart_history_trash_and_recovery() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let profile = tmp.path().join("original");
        let open = || Store::open(profile.clone(), |_| Ok("test-only-key".into()));
        let mut db = open()?;
        db.change(add())?;
        let id = db.jobs()?[0].id.clone();
        db.change(Action::Status {
            id: id.clone(),
            status: "Interview".into(),
            date: String::new(),
        })?;
        db.change(Action::Trash {
            id: id.clone(),
            deleted: true,
        })?;
        assert!(open().is_err());
        drop(db);
        let mut db = open()?;
        assert!(db.jobs()?[0].deleted);
        db.change(Action::Trash { id, deleted: false })?;
        assert_eq!(db.jobs()?[0].history.len(), 4);
        assert!(!fs::read(profile.join("jobs.db"))?.starts_with(b"SQLite format"));
        let archive = tmp.path().join("backup");
        snapshot(&db.db, &archive, "independent test passphrase")?;
        let mut clean = Store::open(tmp.path().join("clean"), |_| Ok("another key".into()))?;
        clean.restore(&connect(&archive, "independent test passphrase", true)?)?;
        assert_eq!(clean.jobs()?, db.jobs()?);
        clean.change(add())?;
        let original = clean.jobs()?;
        assert!(connect(&archive, "incorrect", true)
            .and_then(|db| clean.restore(&db))
            .is_err());
        let mut bytes = fs::read(&archive)?;
        bytes[4200] ^= 1;
        fs::write(&archive, bytes)?;
        assert!(connect(&archive, "independent test passphrase", true)
            .and_then(|db| clean.restore(&db))
            .is_err());
        assert_eq!(clean.jobs()?, original);
        Ok(())
    }
    #[test]
    fn reference_numbers_follow_the_order_added_and_survive_upgrade_and_restore() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let old = connect(&dir.path().join("jobs.db"), "synthetic", false)?;
        for sql in [SCHEMA, DETAILS, ACADEMICS, ORGANIZER, PRIVACY, GMAIL, EVENTS, FILES] {
            old.execute_batch(sql)?
        }
        for title in ["First", "Second", "Third"] {
            save(&old, None, Draft { title: title.into(), ..sample() })?;
        }
        academic::save(&old, academic_record("University", "Example University", "Researching", vec![]))?;
        drop(old);
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        assert_eq!(version(&store.db)?, CURRENT);
        let numbers = |store: &Store| -> Result<Vec<(String, i64)>> {
            Ok(store.jobs()?.into_iter().map(|j| (j.title, j.serial)).collect())
        };
        assert_eq!(
            numbers(&store)?,
            [("Third".into(), 3), ("Second".into(), 2), ("First".into(), 1)]
        );
        assert_eq!(academic::list(&store.db)?[0].serial, 1);
        store.change(Action::Save { id: None, draft: Draft { title: "Fourth".into(), ..sample() }, uploads: vec![] })?;
        store.change(Action::Academic { record: academic_record("Scholarship", "Example Award", "Discovered", vec![]) })?;
        assert_eq!(numbers(&store)?[0], ("Fourth".into(), 4));
        assert_eq!(academic::list(&store.db)?[0].serial, 2);
        // Editing never renumbers.
        let id = store.jobs()?[3].id.clone();
        store.change(Action::Save { id: Some(id), draft: Draft { title: "First edited".into(), ..sample() }, uploads: vec![] })?;
        assert_eq!(numbers(&store)?[3], ("First edited".into(), 1));
        let current = numbers(&store)?;
        let archive = dir.path().join("portable.db");
        snapshot(&store.db, &archive, "synthetic recovery")?;
        let mut fresh = Store::open(dir.path().join("fresh"), |_| Ok("other".into()))?;
        fresh.change(add())?;
        fresh.restore(&connect(&archive, "synthetic recovery", true)?)?;
        assert_eq!(numbers(&fresh)?, current);
        fresh.change(add())?;
        assert_eq!(numbers(&fresh)?[0].1, 5);
        // An older copy without numbers is numbered in its original order.
        let before = fs::read_dir(dir.path())?
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-")))
            .ok_or("Missing upgrade snapshot")?;
        fresh.restore(&connect(&before.path(), "synthetic", true)?)?;
        assert_eq!(
            numbers(&fresh)?,
            [("Third".into(), 3), ("Second".into(), 2), ("First".into(), 1)]
        );
        Ok(())
    }
    #[test]
    fn cv_drops_keep_each_cv_get_d_numbers_and_survive_restore() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let pdf = |text: &str| BASE64_STANDARD.encode(text);
        let first = drops::CvDrop {
            id: String::new(),
            company: "Example Labs".into(),
            dropped: "2026-11-02".into(),
            status: "Dropped".into(),
            cv: String::new(),
            url: "https://example.test/careers".into(),
            website: "https://example.test".into(),
            interest: "Backend, data".into(),
            contact: String::new(),
            notes: String::new(),
            deleted: false,
            serial: 0,
        };
        let upload = |name: &str, body: &str| Upload {
            field: "cv".into(),
            filename: name.into(),
            encoded: pdf(body),
        };
        store.change(Action::Drop { drop: first.clone(), uploads: vec![upload("cv-v1.pdf", "first synthetic cv")] })?;
        store.change(Action::Drop {
            drop: drops::CvDrop { dropped: "2026-12-15".into(), ..first.clone() },
            uploads: vec![upload("cv-v2.pdf", "second synthetic cv")],
        })?;
        let list = drops::list(&store.db)?;
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].dropped, "2026-12-15");
        assert_eq!((list[0].serial, list[1].serial), (2, 1));
        assert_ne!(list[0].cv, list[1].cv);
        let docs = organizer::documents(&store.db, &store.files)?;
        assert_eq!(docs.len(), 2);
        // Bad links and statuses are refused.
        let bad = drops::CvDrop { url: "javascript:alert(1)".into(), ..first.clone() };
        assert!(store.change(Action::Drop { drop: bad, uploads: vec![] }).is_err());
        let bad = drops::CvDrop { url: "file:///etc/passwd".into(), ..first.clone() };
        assert!(store.change(Action::Drop { drop: bad, uploads: vec![] }).is_err());
        // "Where you dropped it" may also be an email address or a place.
        for place in ["hr@example.test", "Front desk, Pulchowk office", "mailto:hr@example.test"] {
            let fine = drops::CvDrop { id: list[0].id.clone(), url: place.into(), ..list[0].clone() };
            store.change(Action::Drop { drop: fine, uploads: vec![] })?;
        }
        assert!(store.change(Action::DropStatus { id: list[0].id.clone(), status: "Hired?".into() }).is_err());
        store.change(Action::DropStatus { id: list[0].id.clone(), status: "In touch".into() })?;
        // A backup copy keeps drops and their numbers.
        let scratch = tempfile::tempdir()?;
        let archive = scratch.path().join("copy.db");
        snapshot(&store.db, &archive, "synthetic")?;
        let fresh = tempfile::tempdir()?;
        let mut other = Store::open(fresh.path().into(), |_| Ok("synthetic-2".into()))?;
        other.restore(&connect(&archive, "synthetic", true)?)?;
        let copied = drops::list(&other.db)?;
        assert_eq!(copied.len(), 2);
        assert_eq!(copied[0].status, "In touch");
        assert_eq!(copied[0].serial, 2);
        // Only a drop in the trash can be deleted for good.
        assert!(store.change(Action::Purge { id: list[1].id.clone() }).is_err());
        store.change(Action::DropTrash { id: list[1].id.clone(), deleted: true })?;
        store.change(Action::Purge { id: list[1].id.clone() })?;
        assert_eq!(drops::list(&store.db)?.len(), 1);
        Ok(())
    }
    #[test]
    fn format_eleven_upgrades_to_templates_with_a_snapshot() -> Result<()> {
        let dir = tempfile::tempdir()?;
        {
            let old = connect(&dir.path().join("jobs.db"), "synthetic", false)?;
            for m in [SCHEMA, DETAILS, ACADEMICS, ORGANIZER, PRIVACY, GMAIL, EVENTS, FILES, SERIALS, DROPS, COUNTRY] {
                old.execute_batch(m)?;
            }
            old.execute_batch("INSERT INTO jobs VALUES('legacy','Example','Engineer','Saved','',0);")?;
            assert_eq!(version(&old)?, 11);
        }
        let store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        assert_eq!(version(&store.db)?, CURRENT);
        assert_eq!(store.jobs()?.len(), 1);
        let snapshots = fs::read_dir(dir.path())?
            .flatten()
            .filter(|f| f.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-")))
            .count();
        assert_eq!(snapshots, 1);
        assert_eq!(outreach::list(&store.db)?, outreach::Outreach::default());
        Ok(())
    }

    #[test]
    fn format_twelve_upgrades_to_cvs_and_keeps_emails() -> Result<()> {
        let dir = tempfile::tempdir()?;
        {
            let old = connect(&dir.path().join("jobs.db"), "synthetic", false)?;
            for m in [SCHEMA, DETAILS, ACADEMICS, ORGANIZER, PRIVACY, GMAIL, EVENTS, FILES, SERIALS, DROPS, COUNTRY, OUTREACH] {
                old.execute_batch(m)?;
            }
            old.execute_batch("INSERT INTO jobs VALUES('legacy','Example','Engineer','Applied','2026-12-01',0);
                INSERT INTO emails VALUES('e1','legacy','2026-12-01','hr@example.test','By hand','Hello','Body');")?;
            assert_eq!(version(&old)?, 12);
        }
        let store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        assert_eq!(version(&store.db)?, CURRENT);
        let snapshots = fs::read_dir(dir.path())?.flatten().filter(|f| f.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-"))).count();
        assert_eq!(snapshots, 1);
        let emails = outreach::list(&store.db)?.emails;
        assert_eq!((emails.len(), emails[0].cv.as_str()), (1, ""));
        assert_eq!(crate::cvs::list(&store.db)?, crate::cvs::Library::default());
        Ok(())
    }

    #[test]
    fn format_thirteen_upgrades_to_watches_and_papers() -> Result<()> {
        let dir = tempfile::tempdir()?;
        {
            let old = connect(&dir.path().join("jobs.db"), "synthetic", false)?;
            for m in [SCHEMA, DETAILS, ACADEMICS, ORGANIZER, PRIVACY, GMAIL, EVENTS, FILES, SERIALS, DROPS, COUNTRY, OUTREACH, CVS] {
                old.execute_batch(m)?;
            }
            old.execute_batch("INSERT INTO cvs VALUES('c1','Data engineering','professional',0);")?;
            assert_eq!(version(&old)?, 13);
        }
        let store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        assert_eq!(version(&store.db)?, CURRENT);
        let snapshots = fs::read_dir(dir.path())?.flatten().filter(|f| f.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-"))).count();
        assert_eq!(snapshots, 1);
        assert_eq!(crate::cvs::list(&store.db)?.cvs.len(), 1);
        assert_eq!(crate::watch::list(&store.db)?, crate::watch::Watching::default());
        assert!(crate::papers::list(&store.db)?.is_empty());
        Ok(())
    }

    #[test]
    fn watched_companies_find_new_roles_once_and_keep_dismissed() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let get = |u: &str, _: crate::fetch::Want| crate::fetch::fixture(u);
        // A company page that embeds Greenhouse is read as its job list.
        let d = crate::watch::detect("https://careers.example-embed.com/jobs", &get)?;
        assert_eq!((d.method.as_str(), d.board.as_str(), d.name.as_str(), d.count), ("greenhouse", "examplecorp", "Example Corp", 4));
        let w = crate::watch::Watch { name: d.name, url: "https://careers.example-embed.com/jobs".into(), method: d.method, board: d.board, keywords: "data engineer, ML".into(), notify: true, ..Default::default() };
        store.change(Action::Watch { watch: w.clone() })?;
        assert!(store.change(Action::Watch { watch: crate::watch::Watch { url: "http://x.example".into(), ..w.clone() } }).is_err());
        assert!(store.change(Action::Watch { watch: crate::watch::Watch { method: "lever".into(), board: "../x".into(), ..w.clone() } }).is_err());
        let id = crate::watch::list(&store.db)?.watches[0].id.clone();
        let check = |store: &mut Store| -> Result<usize> {
            let watch = crate::watch::list(&store.db)?.watches[0].clone();
            let outcome = crate::watch::check(&watch, &get);
            let tx = store.db.transaction()?;
            let n = crate::watch::apply(&tx, &watch.id, outcome)?;
            tx.commit()?;
            Ok(n)
        };
        // Senior Data Engineer and Machine Learning Engineer ("ML" is not a word in it, but
        // "data engineer" is not either): only whole words count.
        assert_eq!(check(&mut store)?, 1);
        let roles = crate::watch::list(&store.db)?.roles;
        assert_eq!(roles.iter().map(|r| r.title.as_str()).collect::<Vec<_>>(), ["Senior Data Engineer"]);
        assert!(crate::watch::list(&store.db)?.watches[0].status.contains("4 open roles"));
        // The same list again brings nothing new.
        assert_eq!(check(&mut store)?, 0);
        // New keywords re-sort the roles already seen, without a download.
        store.change(Action::Watch { watch: crate::watch::Watch { id: id.clone(), keywords: "engineer".into(), places: "Germany, Remote".into(), ..w.clone() } })?;
        let titles: Vec<String> = crate::watch::list(&store.db)?.roles.iter().map(|r| r.title.clone()).collect();
        assert_eq!(titles.len(), 2, "{titles:?}");
        assert!(!titles.contains(&"Account Executive".to_owned()));
        let key = crate::watch::list(&store.db)?.roles[0].key.clone();
        store.change(Action::RoleState { watch: id.clone(), key: key.clone(), state: "dismissed".into() })?;
        assert!(store.change(Action::RoleState { watch: id.clone(), key: key.clone(), state: "gone".into() }).is_err());
        assert_eq!(check(&mut store)?, 0);
        assert_eq!(crate::watch::list(&store.db)?.roles.iter().find(|r| r.key == key).unwrap().state, "dismissed");
        // A failed download is reported, not fatal.
        store.change(Action::Watched { id: id.clone(), outcome: crate::watch::Outcome::Failed { message: "The site took too long to answer.".into() } })?;
        assert!(crate::watch::list(&store.db)?.watches[0].status.starts_with("Last check failed"));
        // Backup and restore keep the companies and what was seen.
        let archive = dir.path().join("watch.db");
        snapshot(&store.db, &archive, "synthetic")?;
        let other_dir = tempfile::tempdir()?;
        let mut other = Store::open(other_dir.path().into(), |_| Ok("synthetic".into()))?;
        other.restore(&connect(&archive, "synthetic", true)?)?;
        assert_eq!(crate::watch::list(&other.db)?, crate::watch::list(&store.db)?);
        store.change(Action::Unwatch { id: id.clone() })?;
        assert!(crate::watch::list(&store.db)?.roles.is_empty());
        assert!(store.change(Action::Unwatch { id }).is_err());
        Ok(())
    }

    #[test]
    fn every_list_reader_and_page_changes() -> Result<()> {
        let get = |u: &str, _: crate::fetch::Want| crate::fetch::fixture(u);
        let one = |m: &str, b: &str| crate::watch::roles(m, b, &get).unwrap();
        let (l, n) = one("lever", "example-co");
        assert_eq!((l.len(), l[0].location.as_str(), l[0].posted.as_str(), n.as_str()), (2, "Munich, Germany", "2025-12-15", "Example Co"));
        let (a, _) = one("ashby", "demoai");
        assert_eq!(a.iter().map(|r| r.location.as_str()).collect::<Vec<_>>(), ["Remote", "San Francisco"]);
        let (w, n) = one("workable", "example-robotics");
        assert_eq!((w[0].location.as_str(), w[0].key.as_str(), n.as_str()), ("Lyon, France, Remote", "AB12CD34EF", "Example Robotics"));
        let (s, n) = one("smartrecruiters", "ExampleGroup");
        assert_eq!((s[0].location.as_str(), s[0].url.as_str(), n.as_str()), ("Stuttgart, Germany", "https://jobs.smartrecruiters.com/ExampleGroup/744000000000001", "Example Group"));
        let (p, n) = one("personio", "example-data.jobs.personio.de");
        assert_eq!((p.len(), p[1].url.as_str(), n.as_str()), (2, "https://example-data.jobs.personio.de/job/222222", "Example Data GmbH"));
        let (r, _) = one("recruitee", "example-fintech");
        assert_eq!((r[0].location.as_str(), r[0].posted.as_str()), ("Amsterdam, Netherlands, Remote", "2026-12-14"));
        // A Nepali career page with no list: the first read is kept, the next
        // shows only the new role, not the changed counters.
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let url = "https://www.example-nepal.com.np/careers";
        let d = crate::watch::detect(url, &get)?;
        assert_eq!((d.method.as_str(), d.name.as_str()), ("page", "Careers Example Tech"));
        store.change(Action::Watch { watch: crate::watch::Watch { name: "Example Tech Nepal".into(), url: url.into(), method: "page".into(), ..Default::default() } })?;
        let watch = crate::watch::list(&store.db)?.watches[0].clone();
        for _ in 0..2 {
            let outcome = crate::watch::check(&watch, &get);
            store.change(Action::Watched { id: watch.id.clone(), outcome })?;
        }
        let changes = crate::watch::list(&store.db)?.changes;
        assert_eq!(changes.len(), 1);
        assert_eq!(changes[0].added, "Junior Data Engineer (Kathmandu)");
        store.change(Action::ChangeState { id: changes[0].id.clone(), state: "seen".into() })?;
        assert!(crate::watch::detect("https://www.linkedin.com/company/x/jobs", &get).is_err());
        let gone = |_: &str, _: crate::fetch::Want| -> Result<String> { Ok("<html><head><title>Page Not Found | Example</title></head><body>Sorry</body></html>".into()) };
        assert!(crate::watch::detect("https://www.example.com/careers", &gone).unwrap_err().to_string().contains("not found"));
        let empty = |u: &str, _: crate::fetch::Want| -> Result<String> { Ok(if u.contains("lever") { "[]".into() } else { String::new() }) };
        assert!(crate::watch::detect("https://jobs.lever.co/quiet-co", &empty)?.note.contains("no open roles"));
        Ok(())
    }

    #[test]
    fn paper_reviews_link_professors_and_keep_files() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        store.db.execute_batch(r#"INSERT INTO academics VALUES('00000000-0000-4000-8000-0000000000f1','Professor','Dr. Ada Example','Ready','{"fields":{},"checklist":[],"contacts":[],"recommenders":[],"resources":[]}',0);
            INSERT INTO academics VALUES('00000000-0000-4000-8000-0000000000f2','Professor','Prof. Ben Sample','Ready','{"fields":{},"checklist":[],"contacts":[],"recommenders":[],"resources":[]}',0);"#)?;
        let paper = crate::papers::Paper { title: "Graphs for Good".into(), authors: "A. Example, B. Sample".into(), year: "2025".into(), status: "reading".into(), rating: 4, summary: "A synthetic summary.".into(), records: vec!["00000000-0000-4000-8000-0000000000f1".into(), "00000000-0000-4000-8000-0000000000f2".into()], ..Default::default() };
        store.change(Action::Paper { paper: paper.clone(), filename: Some("graphs.pdf".into()), encoded: Some(BASE64_STANDARD.encode("%PDF synthetic paper")) })?;
        assert!(store.change(Action::Paper { paper: crate::papers::Paper { year: "25".into(), ..paper.clone() }, filename: None, encoded: None }).is_err());
        assert!(store.change(Action::Paper { paper: crate::papers::Paper { rating: 9, ..paper.clone() }, filename: None, encoded: None }).is_err());
        assert!(store.change(Action::Paper { paper: crate::papers::Paper { records: vec!["nobody".into()], ..paper.clone() }, filename: None, encoded: None }).is_err());
        let saved = crate::papers::list(&store.db)?;
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].records, ["00000000-0000-4000-8000-0000000000f1", "00000000-0000-4000-8000-0000000000f2"]);
        let docs = organizer::documents(&store.db, Path::new("/nonexistent"))?;
        let doc = docs.iter().find(|d| d.digest == saved[0].file).unwrap();
        assert_eq!(doc.category, "Paper");
        assert_eq!(doc.links.len(), 2);
        // Editing keeps the file and moves the links.
        store.change(Action::Paper { paper: crate::papers::Paper { status: "done".into(), records: vec!["00000000-0000-4000-8000-0000000000f2".into()], ..saved[0].clone() }, filename: None, encoded: None })?;
        let edited = crate::papers::list(&store.db)?;
        assert_eq!((edited[0].status.as_str(), edited[0].records.len(), edited[0].file == saved[0].file), ("done", 1, true));
        // Deleting a professor for good unlinks the paper; the review stays.
        store.db.execute_batch("DELETE FROM document_links WHERE target='00000000-0000-4000-8000-0000000000f2'; DELETE FROM academics WHERE id='00000000-0000-4000-8000-0000000000f2';")?;
        assert!(crate::papers::list(&store.db)?[0].records.is_empty());
        let archive = dir.path().join("papers.db");
        snapshot(&store.db, &archive, "synthetic")?;
        let other_dir = tempfile::tempdir()?;
        let mut other = Store::open(other_dir.path().into(), |_| Ok("synthetic".into()))?;
        other.restore(&connect(&archive, "synthetic", true)?)?;
        assert_eq!(crate::papers::list(&other.db)?, crate::papers::list(&store.db)?);
        store.change(Action::Unpaper { id: edited[0].id.clone() })?;
        assert!(crate::papers::list(&store.db)?.is_empty());
        assert!(organizer::documents(&store.db, Path::new("/nonexistent"))?.iter().any(|d| d.category == "Paper"));
        Ok(())
    }

    #[test]
    fn format_fourteen_upgrades_to_letters_and_keeps_papers() -> Result<()> {
        let dir = tempfile::tempdir()?;
        {
            let old = connect(&dir.path().join("jobs.db"), "synthetic", false)?;
            for m in [SCHEMA, DETAILS, ACADEMICS, ORGANIZER, PRIVACY, GMAIL, EVENTS, FILES, SERIALS, DROPS, COUNTRY, OUTREACH, CVS, WATCH] {
                old.execute_batch(m)?;
            }
            old.execute_batch("INSERT INTO papers(id,title,status,rating,added,updated) VALUES('p1','Graphs for Good','done',4,'2026-12-01','2026-12-01');")?;
            assert_eq!(version(&old)?, 14);
        }
        let store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        assert_eq!(version(&store.db)?, 15);
        let snapshots = fs::read_dir(dir.path())?.flatten().filter(|f| f.file_name().to_string_lossy().starts_with("before-v15-")).count();
        assert_eq!(snapshots, 1);
        assert_eq!(crate::papers::list(&store.db)?.len(), 1);
        assert!(crate::letters::list(&store.db)?.is_empty());
        Ok(())
    }

    #[test]
    fn a_university_in_use_is_never_deleted_and_old_damage_still_opens() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let mut uni = academic_record("University", "Example University", "Researching", vec![]);
        uni.archived = true;
        let program = academic_record("PhD", "PhD in Testing", "Preparing", vec![uni.id.clone()]);
        let (uni_id, program_id) = (uni.id.clone(), program.id.clone());
        store.change(Action::Academic { record: uni })?;
        store.change(Action::Academic { record: program })?;
        let refused = store.change(Action::Purge { id: uni_id.clone() }).unwrap_err().to_string();
        assert!(refused.starts_with("This university is still used by “PhD in Testing”"), "{refused}");
        assert_eq!(academic::list(&store.db)?.len(), 2);
        // What an earlier version could leave behind: a program without its university, a zone
        // this computer does not know and a field it has never heard of. Everything still opens.
        store.db.execute("DELETE FROM academics WHERE id=?", [&uni_id])?;
        store.db.execute(
            "UPDATE academics SET body=json_set(body,'$.fields.\"Submission deadline\"','2027-01-15 23:59 Mars/Olympus','$.fields.Later','x') WHERE id=?",
            [&program_id],
        )?;
        drop(store);
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let mut left = academic::list(&store.db)?;
        assert_eq!((left.len(), left[0].links.len()), (1, 0));
        // Saving it again asks for a university in plain words.
        left[0].body.fields.clear();
        let asked = store.change(Action::Academic { record: left.remove(0) }).unwrap_err().to_string();
        assert!(asked.starts_with("Choose one university"), "{asked}");
        Ok(())
    }

    #[test]
    fn time_zones_are_checked_when_saved() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let mut prof = academic_record("Professor", "Dr. Ada Example", "Ready", vec![]);
        prof.body.fields.insert("Time zone".into(), "Europe/Berlin".into());
        store.change(Action::Academic { record: prof })?;
        let mut bad = academic::list(&store.db)?.remove(0);
        for zone in ["Mars/Olympus", "../etc/passwd", "/etc/passwd"] {
            bad.body.fields.insert("Time zone".into(), zone.into());
            assert!(store.change(Action::Academic { record: serde_json::from_value(serde_json::to_value(&bad)?)? }).is_err());
        }
        assert_eq!(academic::list(&store.db)?[0].body.fields["Time zone"], "Europe/Berlin");
        Ok(())
    }

    #[test]
    fn anything_saved_gets_a_daily_copy() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let copy = store.dir.join(format!("daily-{}.db", chrono::Local::now().date_naive()));
        store.daily()?;
        assert!(!copy.exists(), "an empty store needs no copy");
        store.change(Action::Keep {
            link: serde_json::from_value(serde_json::json!({
                "id": "", "kind": "job", "url": "https://example.test/job", "note": "", "apply_by": "", "added": "2026-12-22", "record": ""
            }))?,
        })?;
        store.daily()?;
        assert!(copy.is_file());
        Ok(())
    }

    #[test]
    fn an_application_sent_by_email_keeps_its_day() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let award = academic_record("Scholarship", "Example Award", "Preparing", vec![]);
        let id = award.id.clone();
        store.change(Action::Academic { record: award })?;
        store.change(Action::Sent {
            sent: serde_json::from_value(serde_json::json!({
                "email": {"id": "", "target": id, "sent": "2026-12-20", "recipient": "", "template": "", "subject": "Application", "body": "Hello", "cv": ""},
                "status": "Submitted", "follow_up": ""
            }))?,
        })?;
        assert_eq!(academic::list(&store.db)?[0].body.fields["Submitted on"], "2026-12-20");
        Ok(())
    }

    #[test]
    fn letters_keep_versions_lock_submitted_and_restore() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let body = r#"{"fields":{},"checklist":[],"contacts":[],"recommenders":[],"resources":[]}"#;
        let (tu, esu) = ("00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000a2");
        store.db.execute("INSERT INTO academics VALUES(?,'Professor','Dr. Ada, TU Example','Ready',?,0)", params![tu, body])?;
        store.db.execute("INSERT INTO academics VALUES(?,'Professor','Prof. Ben, Example State','Ready',?,0)", params![esu, body])?;
        let sop = crate::letters::Letter { record: tu.into(), kind: "Statement of purpose".into(), status: "draft".into(), word_limit: 1000, ..Default::default() };
        let letter = |text: Option<&str>, file: Option<&str>| Action::Letter { letter: sop.clone(), text: text.map(Into::into), filename: file.map(|_| "sop.pdf".into()), encoded: file.map(|f| BASE64_STANDARD.encode(f)) };
        store.change(letter(Some("First draft about data."), None))?;
        let id = crate::letters::list(&store.db)?[0].id.clone();
        let with_id = |l: crate::letters::Letter| crate::letters::Letter { id: id.clone(), ..l };
        // Typing into an unsubmitted draft updates it; a file makes a new version.
        store.change(Action::Letter { letter: with_id(sop.clone()), text: Some("Second draft about data.".into()), filename: None, encoded: None })?;
        assert_eq!(crate::letters::list(&store.db)?[0].versions.len(), 1);
        // On a later day, the earlier text is kept as its own version.
        store.db.execute("UPDATE letter_versions SET added='2026-01-02 10:00:00.000'", [])?;
        store.change(Action::Letter { letter: with_id(sop.clone()), text: Some("Second draft about data.".into()), filename: None, encoded: None })?;
        assert_eq!(crate::letters::list(&store.db)?[0].versions.len(), 1, "unchanged text makes no version");
        store.change(Action::Letter { letter: with_id(sop.clone()), text: Some("Second draft, next day.".into()), filename: None, encoded: None })?;
        let both = crate::letters::list(&store.db)?.remove(0).versions;
        assert_eq!((both.len(), both[1].text.as_str()), (2, "Second draft about data."));
        store.change(Action::LetterCurrent { version: both[1].id.clone() })?;
        store.change(Action::Letter { letter: with_id(sop.clone()), text: None, filename: Some("sop.pdf".into()), encoded: Some(BASE64_STANDARD.encode("%PDF synthetic sop v2")) })?;
        let l = crate::letters::list(&store.db)?.remove(0);
        assert_eq!(l.versions.len(), 3);
        assert_eq!(l.versions[0].text, "Second draft about data.");
        assert!(!l.versions[0].file.is_empty());
        assert!(store.change(Action::Letter { letter: with_id(sop.clone()), text: None, filename: Some("sop.pdf".into()), encoded: Some(BASE64_STANDARD.encode("%PDF synthetic sop v2")) }).is_err());
        // The same kind twice on one record is refused.
        assert!(store.change(Action::Letter { letter: crate::letters::Letter { kind: "statement of PURPOSE".into(), ..sop.clone() }, text: None, filename: None, encoded: None }).is_err());
        assert!(store.change(Action::Letter { letter: crate::letters::Letter { word_limit: -1, ..with_id(sop.clone()) }, text: None, filename: None, encoded: None }).is_err());
        // Submitted versions are never changed: new text makes a new version.
        let sent = l.versions[0].id.clone();
        assert!(store.change(Action::LetterSubmitted { version: sent.clone(), date: "21/12/2026".into() }).is_err());
        store.change(Action::LetterSubmitted { version: sent.clone(), date: "2026-12-21".into() })?;
        store.change(Action::Letter { letter: with_id(sop.clone()), text: Some("Third, after submitting.".into()), filename: None, encoded: None })?;
        let l = crate::letters::list(&store.db)?.remove(0);
        assert_eq!(l.versions.len(), 4);
        let old = l.versions.iter().find(|v| v.id == sent).unwrap();
        assert_eq!((old.text.as_str(), old.submitted.as_str()), ("Second draft about data.", "2026-12-21"));
        assert_eq!(l.versions[0].file, old.file, "the file goes on to the new version");
        store.change(Action::LetterCurrent { version: sent.clone() })?;
        assert_eq!(crate::letters::list(&store.db)?[0].versions[0].id, sent);
        // Start from: a draft for another program.
        store.change(Action::LetterFrom { from: id.clone(), record: esu.into(), letter_kind: "Motivation letter".into() })?;
        let copy = crate::letters::list(&store.db)?.into_iter().find(|x| x.record == esu).unwrap();
        assert_eq!((copy.kind.as_str(), copy.status.as_str(), copy.word_limit, copy.versions.len()), ("Motivation letter", "draft", 1000, 1));
        assert!(copy.versions[0].note.contains("TU Example"));
        assert!(copy.versions[0].submitted.is_empty());
        let docs = organizer::documents(&store.db, Path::new("/nonexistent"))?;
        let doc = docs.iter().find(|d| d.digest == copy.versions[0].file).unwrap();
        assert_eq!(doc.category, "Statement of purpose");
        assert_eq!(doc.links.len(), 2);
        // Backup and restore keep letters and every version.
        let archive = dir.path().join("letters.db");
        snapshot(&store.db, &archive, "synthetic")?;
        let other_dir = tempfile::tempdir()?;
        let mut other = Store::open(other_dir.path().into(), |_| Ok("synthetic".into()))?;
        other.restore(&connect(&archive, "synthetic", true)?)?;
        assert_eq!(crate::letters::list(&other.db)?, crate::letters::list(&store.db)?);
        store.change(Action::Unletter { id: id.clone() })?;
        assert!(store.change(Action::Unletter { id }).is_err());
        assert_eq!(crate::letters::list(&store.db)?.len(), 1);
        assert!(organizer::documents(&store.db, Path::new("/nonexistent"))?.iter().any(|d| d.category == "Statement of purpose"));
        // Weekly settings: checked, and the notification is skipped when off.
        let weekly = organizer::Weekly { notify: false, day: 0, time: "18:00".into(), quiet: 14, last: String::new() };
        store.change(Action::Preferences { currency: None, checklist: None, placeholders: None, weekly: Some(weekly.clone()) })?;
        assert!(store.change(Action::Preferences { currency: None, checklist: None, placeholders: None, weekly: Some(organizer::Weekly { time: "25:00".into(), ..weekly.clone() }) }).is_err());
        store.change(Action::Weekly { week: "2026-12-20".into(), text: "2 sent".into() })?;
        assert_eq!(organizer::plan(&store.db)?.weekly.unwrap().last, "");
        Ok(())
    }

    #[test]
    fn cv_versions_are_kept_replaced_and_restored() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let cv = |name: &str| crate::cvs::Cv { id: String::new(), name: name.into(), track: "professional".into(), position: 0, versions: vec![] };
        store.change(Action::Cv { cv: cv("Data engineering"), filename: None, encoded: None })?;
        store.change(Action::Cv { cv: cv("AI/ML"), filename: Some("AI CV.pdf".into()), encoded: Some(BASE64_STANDARD.encode("%PDF synthetic ai")) })?;
        assert_eq!(crate::cvs::list(&store.db)?.cvs[1].versions.len(), 1);
        assert!(store.change(Action::Cv { cv: cv("data ENGINEERING"), filename: None, encoded: None }).is_err());
        assert!(store.change(Action::Cv { cv: crate::cvs::Cv { track: "other".into(), ..cv("Research") }, filename: None, encoded: None }).is_err());
        let id = crate::cvs::list(&store.db)?.cvs[0].id.clone();
        let file = |text: &str, name: &str| Action::CvFile { id: id.clone(), filename: name.into(), encoded: BASE64_STANDARD.encode(text) };
        store.change(file("%PDF synthetic v1", "Data engineering CV.pdf"))?;
        store.change(file("%PDF synthetic v2", "Data engineering CV.pdf"))?;
        // The same file as the current version is refused; nothing is replaced.
        assert!(store.change(file("%PDF synthetic v2", "again.pdf")).is_err());
        assert!(store.change(Action::CvFile { id: id.clone(), filename: "cv.exe".into(), encoded: BASE64_STANDARD.encode("x") }).is_err());
        let lib = crate::cvs::list(&store.db)?;
        let versions = &lib.cvs[0].versions;
        assert_eq!(versions.len(), 2);
        let (v2, v1) = (versions[0].digest.clone(), versions[1].digest.clone());
        // Both files are ordinary documents of type CV.
        let docs = organizer::documents(&store.db, Path::new("/nonexistent"))?;
        assert_eq!(docs.iter().filter(|d| d.category == "CV").count(), 3);
        store.change(Action::CvCurrent { id: id.clone(), digest: v1.clone() })?;
        assert_eq!(crate::cvs::list(&store.db)?.cvs[0].versions[0].digest, v1);
        // An email logs the exact file sent; the job keeps it as its CV.
        store.change(Action::Save { id: None, draft: sample(), uploads: vec![] })?;
        let job = store.jobs()?[0].id.clone();
        let email = outreach::Email { id: String::new(), target: job.clone(), sent: "2026-12-21".into(), recipient: "hr@example.test".into(), template: "By hand".into(), subject: "Application".into(), body: "Hello".into(), cv: v2.clone() };
        store.change(Action::Sent { sent: outreach::Sent { email: email.clone(), status: String::new(), follow_up: String::new() } })?;
        assert_eq!(outreach::list(&store.db)?.emails[0].cv, v2);
        assert_eq!(store.jobs()?[0].details["cv"], format!("doc:{v2}"));
        let linked = organizer::documents(&store.db, Path::new("/nonexistent"))?.into_iter().find(|d| d.digest == v2).unwrap();
        assert!(linked.links.contains(&job));
        assert!(store.change(Action::Sent { sent: outreach::Sent { email: outreach::Email { cv: "0".repeat(64), ..email }, status: String::new(), follow_up: String::new() } }).is_err());
        // A template category can name its usual CV.
        store.change(Action::Category { category: outreach::Category { id: String::new(), track: "professional".into(), name: "Data engineer".into(), position: 0 } })?;
        let cat = outreach::list(&store.db)?.categories[0].id.clone();
        store.change(Action::CvDefault { category: cat.clone(), cv: id.clone() })?;
        assert_eq!(crate::cvs::list(&store.db)?.defaults[&cat], id);
        // Backup and restore keep the CVs, their versions and defaults.
        let archive = dir.path().join("cvs.db");
        snapshot(&store.db, &archive, "synthetic")?;
        let other_dir = tempfile::tempdir()?;
        let mut other = Store::open(other_dir.path().into(), |_| Ok("synthetic".into()))?;
        other.restore(&connect(&archive, "synthetic", true)?)?;
        assert_eq!(crate::cvs::list(&other.db)?, crate::cvs::list(&store.db)?);
        // Removing a CV from the list keeps every file.
        store.change(Action::Uncv { id: id.clone() })?;
        assert_eq!(crate::cvs::list(&store.db)?.cvs.len(), 1);
        assert!(crate::cvs::list(&store.db)?.defaults.is_empty());
        assert_eq!(organizer::documents(&store.db, Path::new("/nonexistent"))?.iter().filter(|d| d.category == "CV").count(), 3);
        assert!(store.change(Action::Uncv { id }).is_err());
        Ok(())
    }

    #[test]
    fn templates_emails_and_saved_links_are_kept_and_restored() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        store.change(Action::Category { category: outreach::Category { id: String::new(), track: "professional".into(), name: "Data engineer".into(), position: 0 } })?;
        assert!(store.change(Action::Category { category: outreach::Category { id: String::new(), track: "professional".into(), name: "data engineer".into(), position: 0 } }).is_err());
        let cat = outreach::list(&store.db)?.categories[0].id.clone();
        let template = outreach::Template { id: String::new(), category: cat.clone(), name: "Cold email".into(), subject: "{role} at {company}".into(), body: "Dear {first_name},".into(), follow_up: Some(7), position: 0 };
        store.change(Action::Template { template: template.clone() })?;
        assert!(store.change(Action::Template { template: outreach::Template { follow_up: Some(0), ..template.clone() } }).is_err());
        assert!(store.change(Action::Template { template: outreach::Template { category: Uuid::new_v4().to_string(), ..template.clone() } }).is_err());
        // A job emailed from a template: status, applied date, follow-up and history.
        store.change(Action::Save { id: None, draft: sample(), uploads: vec![] })?;
        let job = store.jobs()?[0].id.clone();
        store.db.execute("UPDATE jobs SET status='Saved', applied='' WHERE id=?", [&job])?;
        let email = |target: &str| outreach::Email { id: String::new(), target: target.into(), sent: "2026-12-21".into(), recipient: "hiring@example.test".into(), template: "Data engineer › Cold email".into(), subject: "Data Engineer at Example".into(), body: "Dear Alex,".into(), cv: String::new() };
        store.change(Action::Sent { sent: outreach::Sent { email: email(&job), status: "Applied".into(), follow_up: "2026-12-28".into() } })?;
        let j = store.jobs()?.into_iter().find(|j| j.id == job).unwrap();
        assert_eq!((j.status.as_str(), j.date.as_str()), ("Applied", "2026-12-21"));
        assert_eq!(j.details["followUp"], "2026-12-28");
        assert!(j.history[0].contains("Email sent · Data Engineer at Example"));
        assert!(store.change(Action::Sent { sent: outreach::Sent { email: email(&job), status: "Hired".into(), follow_up: String::new() } }).is_err());
        // A professor: a Sent row in the contact log and the next follow-up.
        let prof = academic_record("Professor", "Prof. Example", "Ready", vec![]);
        let pid = prof.id.clone();
        store.change(Action::Academic { record: prof })?;
        store.change(Action::Sent { sent: outreach::Sent { email: email(&pid), status: "Contacted".into(), follow_up: "2027-01-04".into() } })?;
        let p = academic::list(&store.db)?.into_iter().find(|a| a.id == pid).unwrap();
        assert_eq!(p.status, "Contacted");
        assert_eq!(p.body.contacts[0].direction, "Sent");
        assert_eq!(p.body.fields["Next follow-up"], "2027-01-04");
        // A program: the follow-up becomes a calendar task.
        let uni = academic_record("University", "Example University", "Researching", vec![]);
        let program = academic_record("PhD", "PhD in Data", "Shortlisted", vec![uni.id.clone()]);
        let prog = program.id.clone();
        store.change(Action::Academic { record: uni })?;
        store.change(Action::Academic { record: program })?;
        store.change(Action::Sent { sent: outreach::Sent { email: email(&prog), status: String::new(), follow_up: "2027-01-10".into() } })?;
        assert!(organizer::plan(&store.db)?.tasks.iter().any(|t| t.target == prog && t.due == "2027-01-10"));
        assert_eq!(outreach::list(&store.db)?.emails.len(), 3);
        // Saved links: https only, an optional apply-by date.
        store.change(Action::Keep { link: outreach::SavedLink { id: String::new(), kind: "job".into(), url: "https://jobs.example.test/1".into(), note: "Looks good".into(), apply_by: "2027-01-15".into(), added: String::new(), record: String::new() } })?;
        assert!(store.change(Action::Keep { link: outreach::SavedLink { id: String::new(), kind: "job".into(), url: "file:///etc/passwd".into(), note: String::new(), apply_by: String::new(), added: String::new(), record: String::new() } }).is_err());
        // Settings: home currency, checklist and placeholder values.
        store.change(Action::Preferences { currency: Some("NPR".into()), checklist: Some(vec!["CV".into(), "VPD".into()]), placeholders: Some(BTreeMap::from([("my_name".into(), "Synthetic Person".into())])), weekly: None })?;
        assert!(store.change(Action::Preferences { currency: Some("npr".into()), checklist: None, placeholders: None, weekly: None }).is_err());
        assert_eq!(organizer::plan(&store.db)?.currency.as_deref(), Some("NPR"));
        // Timed deadlines are accepted with a real time zone only.
        let mut timed = sample();
        timed.details.insert("deadline".into(), "2027-01-15 23:59 America/New_York".into());
        store.change(Action::Save { id: None, draft: timed.clone(), uploads: vec![] })?;
        timed.details.insert("deadline".into(), "2027-01-15 23:59 Mars/Olympus".into());
        assert!(store.change(Action::Save { id: None, draft: timed, uploads: vec![] }).is_err());
        // A backup copy keeps all of it.
        let scratch = tempfile::tempdir()?;
        let archive = scratch.path().join("copy.db");
        snapshot(&store.db, &archive, "synthetic")?;
        let fresh = tempfile::tempdir()?;
        let mut other = Store::open(fresh.path().into(), |_| Ok("synthetic-2".into()))?;
        other.restore(&connect(&archive, "synthetic", true)?)?;
        let copied = outreach::list(&other.db)?;
        assert_eq!((copied.categories.len(), copied.templates.len(), copied.emails.len(), copied.links.len()), (1, 1, 3, 1));
        // Deleting a category takes its templates; deleting a record for good forgets its emails.
        store.change(Action::Unshelve { id: cat })?;
        assert!(outreach::list(&store.db)?.templates.is_empty());
        store.change(Action::Trash { id: job.clone(), deleted: true })?;
        store.change(Action::Purge { id: job })?;
        assert_eq!(outreach::list(&store.db)?.emails.len(), 2);
        // Templates come back from their text copy without duplicates.
        let text = outreach::to_text(&copied);
        store.change(Action::TemplatesText { text: text.clone() })?;
        store.change(Action::TemplatesText { text })?;
        assert_eq!(outreach::list(&store.db)?.templates.len(), 1);
        Ok(())
    }

    #[test]
    fn jobs_keep_a_country_and_the_country_list_is_checked() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let mut draft = sample();
        draft.details.insert("country".into(), "Germany".into());
        store.change(Action::Save { id: None, draft, uploads: vec![] })?;
        assert_eq!(store.jobs()?[0].details["country"], "Germany");
        assert!(organizer::plan(&store.db)?.countries.is_none());
        store.change(Action::Countries { list: vec!["United States".into(), "Germany".into(), "Canada".into()] })?;
        assert_eq!(organizer::plan(&store.db)?.countries.unwrap().len(), 3);
        assert!(store.change(Action::Countries { list: vec!["Germany".into(), "germany".into()] }).is_err());
        assert!(store.change(Action::Countries { list: vec![" ".into()] }).is_err());
        Ok(())
    }
    #[test]
    fn only_trashed_or_archived_records_are_deleted_for_good() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        store.db.execute_batch(
            "INSERT INTO jobs VALUES('j1','Example','Engineer','Saved','',0);
             INSERT INTO history(job,event) VALUES('j1','Added');",
        )?;
        assert!(store.change(Action::Purge { id: "j1".into() }).is_err());
        store.change(Action::Trash { id: "j1".into(), deleted: true })?;
        store.change(Action::Purge { id: "j1".into() })?;
        let left: i64 = store.db.query_row(
            "SELECT (SELECT count(*) FROM jobs)+(SELECT count(*) FROM history)",
            [],
            |r| r.get(0),
        )?;
        assert_eq!(left, 0);
        // Numbers are never reused after a permanent delete.
        store.db.execute("INSERT INTO jobs VALUES('j2','Example','Analyst','Saved','',0)", [])?;
        let n: i64 = store.db.query_row("SELECT n FROM serials WHERE target='j2'", [], |r| r.get(0))?;
        assert_eq!(n, 2);
        let record = academic_record("Scholarship", "Award", "Discovered", vec![]);
        let id = record.id.clone();
        store.change(Action::Academic { record })?;
        assert!(store.change(Action::Purge { id: id.clone() }).is_err());
        let mut archived = academic::list(&store.db)?.into_iter().find(|a| a.id == id).unwrap();
        archived.archived = true;
        store.change(Action::Academic { record: archived })?;
        store.change(Action::Purge { id: id.clone() })?;
        assert!(academic::list(&store.db)?.iter().all(|a| a.id != id));
        Ok(())
    }
    #[test]
    fn academic_notes_and_links_are_checked() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let mut record = academic_record("Professor", "Example Professor", "Shortlisted", vec![]);
        record.body.resources.push(academic::Resource {
            kind: "Link".into(),
            title: "Paper".into(),
            value: "https://example.test/paper.pdf".into(),
        });
        record.body.resources.push(academic::Resource {
            kind: "SOP".into(),
            title: "Statement of purpose".into(),
            value: "Draft text".into(),
        });
        store.change(Action::Academic { record })?;
        assert_eq!(academic::list(&store.db)?[0].body.resources.len(), 2);
        let mut bad = academic_record("Professor", "Another", "Shortlisted", vec![]);
        bad.body.resources.push(academic::Resource {
            kind: "Link".into(),
            title: "Script".into(),
            value: "javascript:alert(1)".into(),
        });
        assert!(store.change(Action::Academic { record: bad }).is_err());
        Ok(())
    }
    #[test]
    fn upgrade_and_restore_v1() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let old = connect(&dir.path().join("jobs.db"), "test", false)?;
        old.execute_batch(SCHEMA)?;
        old.execute_batch("INSERT INTO jobs VALUES('legacy','Example','Engineer','Saved','',0); INSERT INTO history(job,event) VALUES('legacy','Added');")?;
        drop(old);
        let mut store = Store::open(dir.path().into(), |_| Ok("test".into()))?;
        assert_eq!(version(&store.db)?, CURRENT);
        let original = store.jobs()?;
        assert_eq!(original[0].history.len(), 1);
        store.change(Action::Save {
            id: Some("legacy".into()),
            draft: sample(),
            uploads: vec![],
        })?;
        assert_eq!(store.jobs()?[0].details["jobId"], "TEST-42");
        let file = fs::read_dir(dir.path())?
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with(&format!("before-v{CURRENT}-")))
            .unwrap();
        store.restore(&connect(&file.path(), "test", true)?)?;
        assert_eq!(store.jobs()?, original);
        Ok(())
    }
    #[test]
    fn ten_thousand_jobs_upgrade_bulk_and_recover() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let old = connect(&dir.path().join("jobs.db"), "synthetic", false)?;
        for sql in [SCHEMA, DETAILS, ACADEMICS, ORGANIZER, PRIVACY, GMAIL] {
            old.execute_batch(sql)?
        }
        save(&old, None, sample())?;
        drop(old);
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        assert_eq!(store.jobs()?[0].details["jobId"], "TEST-42");
        let drafts = (1..10000)
            .map(|i| {
                let mut d = sample();
                d.title = format!("Role {i}");
                d.details
                    .insert("notes".into(), format!("Synthetic note {i}"));
                d
            })
            .collect();
        store.change(Action::Batch { drafts })?;
        let jobs = store.jobs()?;
        assert_eq!(jobs.len(), 10000);
        let ids = jobs.iter().take(10).map(|j| j.id.clone()).collect();
        store.change(Action::Bulk {
            ids,
            status: "Interview".into(),
            date: "2026-12-02".into(),
        })?;
        store.db.execute(
            "INSERT INTO mail_events VALUES('sample','thread',?,'Interview','2026-12-02','{}',0)",
            [&jobs[0].id],
        )?;
        let backup = dir.path().join("portable");
        snapshot(&store.db, &backup, "archive")?;
        let archive = connect(&backup, "archive", true)?;
        let fresh = tempfile::tempdir()?;
        let mut target = Store::open(fresh.path().into(), |_| Ok("another".into()))?;
        target.restore(&archive)?;
        let restored = target.jobs()?;
        assert_eq!(restored.len(), 10000);
        assert_eq!(
            restored.iter().filter(|j| j.status == "Interview").count(),
            10
        );
        assert_eq!(restored[0].details["notes"], "Synthetic note 9999");
        assert_eq!(crate::gmail::review::imported(&target.db)?.len(), 1);
        Ok(())
    }
    #[test]
    fn daily_snapshot_retention_keeps_30_daily_12_weekly_12_monthly() -> Result<()> {
        use chrono::{Datelike, Duration, NaiveDate};
        let dir = tempfile::tempdir()?;
        let today = NaiveDate::from_ymd_opt(2026, 12, 20).unwrap();
        for back in 0..500 {
            let day = today - Duration::days(back);
            fs::write(dir.path().join(format!("daily-{day}.db")), b"synthetic")?;
        }
        for other in ["before-v7-x.db", "before-x.db", "jobs.db", "daily-notes.db", "daily-2026-02-30.db"] {
            fs::write(dir.path().join(other), b"keep")?;
        }
        let removed = prune(dir.path());
        let kept: Vec<NaiveDate> = fs::read_dir(dir.path())?
            .flatten()
            .filter_map(|e| {
                let n = e.file_name().into_string().ok()?;
                NaiveDate::parse_from_str(n.strip_prefix("daily-")?.strip_suffix(".db")?, "%Y-%m-%d").ok()
            })
            .collect();
        assert_eq!(removed + kept.len(), 500);
        assert!(kept.len() >= 30 && kept.len() <= 54);
        for back in 0..30 {
            assert!(kept.contains(&(today - Duration::days(back))));
        }
        for month in 0..12 {
            let first = NaiveDate::from_ymd_opt(2026, 12, 1).unwrap() - chrono::Months::new(month);
            assert!(kept.iter().any(|d| d.year() == first.year() && d.month() == first.month()));
        }
        assert!(kept.iter().all(|d| *d > today - Duration::days(400)));
        for other in ["before-v7-x.db", "before-x.db", "jobs.db", "daily-notes.db", "daily-2026-02-30.db"] {
            assert!(dir.path().join(other).exists());
        }
        assert_eq!(prune(dir.path()), 0);
        Ok(())
    }
    #[test]
    fn batch_rolls_back() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("test".into()))?;
        let mut invalid = sample();
        invalid.status = "invalid".into();
        assert!(store
            .change(Action::Batch {
                drafts: vec![sample(), invalid]
            })
            .is_err());
        assert!(store.jobs()?.is_empty());
        store.change(Action::Batch {
            drafts: vec![sample(), sample()],
        })?;
        let jobs = store.jobs()?;
        assert_eq!(jobs.len(), 2);
        store.change(Action::Rename {
            ids: jobs.into_iter().map(|j| j.id).collect(),
            name: "New name".into(),
        })?;
        assert!(store
            .jobs()?
            .iter()
            .all(|j| j.company == "New name" && j.history.len() == 2));
        Ok(())
    }
    #[test]
    fn invalid_data_is_atomic() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let mut store = Store::open(dir.path().into(), |_| Ok("synthetic".into()))?;
        let mut job = add();
        if let Action::Save {
            draft: Draft { date, .. },
            ..
        } = &mut job
        {
            *date = "2026-02-30".into()
        }
        assert!(store.change(job).is_err());
        assert!(store.jobs()?.is_empty());
        Ok(())
    }
}

#[tauri::command]
pub async fn export_csv(csv: String) -> std::result::Result<(), String> {
    use std::io::Write;
    tauri::async_runtime::spawn_blocking(move || -> Result<()> {
        let path = PathBuf::from(dialog(&[
            "--file-selection",
            "--save",
            "--title=Export unencrypted job data",
            "--filename=ApplyTrack.csv",
        ])?);
        if path.extension() != Some(std::ffi::OsStr::new("csv")) {
            return Err("Expected CSV".into());
        }
        let mut file =
            tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid destination")?)?;
        file.write_all(csv.as_bytes())?;
        file.as_file().sync_all()?;
        file.persist_noclobber(path)?;
        Ok(())
    })
    .await
    .map_err(|_| "Export interrupted")?
    .map_err(|_| "Export cancelled or failed. Choose a new .csv filename.".into())
}

#[cfg(test)]
pub(crate) fn synthetic_workspace(root: &Path) -> Result<Storage> {
    let store = Store::open(root.to_owned(), |_| Ok("synthetic-fixture-only".into()))?;
    Ok(Storage(Mutex::new(Some(store))))
}

/// Routes one UI command for the test bridge. Nothing opens other programs.
#[cfg(test)]
pub(crate) fn bridge_call(
    state: &Storage,
    root: &Path,
    command: &str,
    args: serde_json::Value,
) -> (bool, String) {
    let json = |r: std::result::Result<serde_json::Value, String>| match r {
        Ok(v) => (true, v.to_string()),
        Err(e) => (false, serde_json::Value::String(e).to_string()),
    };
    let home = || Home::Master {
        root: root.join("Documents/ApplyTrack"),
        legacy: root.join("hidden"),
    };
    json((|| -> std::result::Result<serde_json::Value, String> {
        match command {
            "app_info" => Ok(serde_json::json!({"version": env!("CARGO_PKG_VERSION"), "platform": "linux", "smoke_test": false})),
            "records" => {
                let mut action: Action = serde_json::from_value(args["action"].clone()).map_err(|e| e.to_string())?;
                if matches!(action, Action::View { .. }) {
                    action = Action::Load;
                }
                let w = dispatch(state, home(), action)?;
                serde_json::to_value(w).map_err(|e| e.to_string())
            }
            "document_file" => {
                let guard = state.0.lock().map_err(|_| OPEN_ERROR)?;
                let store = guard.as_ref().ok_or(OPEN_ERROR)?;
                let action = args["action"].as_str().unwrap_or("");
                if action != "read" {
                    return Ok(serde_json::Value::String(String::new()));
                }
                file_action(store, args["digest"].as_str().map(String::from), action)
                    .map(serde_json::Value::String)
                    .map_err(|e| e.to_string())
            }
            "privacy_rules" => {
                let guard = state.0.lock().map_err(|_| OPEN_ERROR)?;
                let store = guard.as_ref().ok_or(OPEN_ERROR)?;
                if !args["update"].is_null() {
                    let policy: privacy::Policy = serde_json::from_value(args["update"].clone()).map_err(|e| e.to_string())?;
                    policy.validate()?;
                    policy.save(&store.db).map_err(|e| e.to_string())?;
                }
                serde_json::to_value(privacy::load(&store.db).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
            }
            "simulate_privacy" => {
                let policy = serde_json::from_value(args["policy"].clone()).map_err(|e| e.to_string())?;
                let metadata = serde_json::from_value(args["metadata"].clone()).map_err(|e| e.to_string())?;
                let report = privacy::simulate_privacy(policy, metadata, args["once"].as_bool().unwrap_or(false))?;
                serde_json::to_value(report).map_err(|e| e.to_string())
            }
            "gmail" => {
                if args["action"] != "Status" {
                    return Err("Gmail is not available in this test.".into());
                }
                serde_json::to_value(crate::gmail::status(state)?).map_err(|e| e.to_string())
            }
            "background_mode" => Ok(serde_json::Value::Bool(false)),
            "watch_detect" => {
                let url = args["url"].as_str().unwrap_or_default();
                let found = crate::watch::detect(url, &|u, _| crate::fetch::fixture(u)).map_err(|e| e.to_string())?;
                serde_json::to_value(found).map_err(|e| e.to_string())
            }
            "check_watches" => {
                let ids: Vec<String> = serde_json::from_value(args["ids"].clone()).map_err(|e| e.to_string())?;
                let w = run_checks(state, &|| Ok(home()), &ids, &|u, _| crate::fetch::fixture(u), false)?;
                serde_json::to_value(w).map_err(|e| e.to_string())
            }
            "fetch_link" => {
                let url = args["url"].as_str().unwrap_or_default();
                let kind = args["kind"].as_str().unwrap_or_default();
                let today = chrono::NaiveDate::from_ymd_opt(2026, 12, 21).unwrap();
                let found = crate::fetch::read_with(url, kind, today, &|u, _| crate::fetch::fixture(u)).map_err(|e| e.to_string())?;
                serde_json::to_value(found).map_err(|e| e.to_string())
            }
            "exchange_rates" => {
                let rates = crate::rates::current(root, args["refresh"].as_bool().unwrap_or(false), &|| Ok(crate::rates::FIXTURE.into()))?;
                serde_json::to_value(rates).map_err(|e| e.to_string())
            }
            "templates_file" => {
                // The file window cannot open here: "import" takes the text directly.
                let text = args["text"].as_str().unwrap_or_default().to_owned();
                if args["action"] == "import" {
                    let w = dispatch(state, home(), Action::TemplatesText { text })?;
                    let _ = w;
                    return Ok(serde_json::Value::String("1".into()));
                }
                Ok(serde_json::Value::String(String::new()))
            }
            "export_calendar" | "export_csv" | "quit" | "open_link" | "open_mail" | "export_text" => Ok(serde_json::Value::Null),
            _ => Err(format!("Unknown command {command}")),
        }
    })())
}
