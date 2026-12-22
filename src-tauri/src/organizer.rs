use crate::storage::Result;
use base64::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    io::Write,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    process::Command,
};

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Plan {
    pub tasks: Vec<Task>,
    pub marks: BTreeMap<String, String>,
    rules: BTreeMap<String, Vec<u32>>,
    enabled: bool,
    notified: BTreeSet<String>,
    /// Countries offered in country pickers. None until the person edits the
    /// list, which then starts from United States and Germany.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub countries: Option<Vec<String>>,
    /// Home currency for converted fees, an ISO code such as NPR.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub currency: Option<String>,
    /// The default document checklist for new programs, once edited.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checklist: Option<Vec<String>>,
    /// The person's own values for email placeholders, such as my_name.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub placeholders: Option<BTreeMap<String, String>>,
    /// The weekly summary: when to be reminded and when a record counts as quiet.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weekly: Option<Weekly>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Weekly {
    /// Desktop notification once a week (opt-in).
    #[serde(default)]
    pub notify: bool,
    /// 0 = Sunday … 6 = Saturday.
    #[serde(default)]
    pub day: u8,
    /// Local time, HH:MM.
    #[serde(default = "evening")]
    pub time: String,
    /// Days without a reply before a sent application needs a follow-up.
    #[serde(default = "quiet")]
    pub quiet: u32,
    /// The week last notified, such as 2026-12-20, kept by ApplyTrack.
    #[serde(default)]
    pub last: String,
}
fn evening() -> String {
    "18:00".into()
}
fn quiet() -> u32 {
    14
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub due: String,
    pub zone: String,
    pub kind: String,
    pub target: String,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub place: String,
    #[serde(default)]
    pub minutes: u32,
}

impl Plan {
    /// `saving: false` is for a plan already stored: a zone this computer does not
    /// know must not keep the records from opening.
    fn validate(&self, saving: bool) -> Result<()> {
        let mut ids = BTreeSet::new();
        for task in &self.tasks {
            uuid::Uuid::parse_str(&task.id)?;
            if !ids.insert(&task.id)
                || task.title.trim().is_empty()
                || task.title.len() > 1000
                || task.notes.len() > 10_000
                || task.place.len() > 2000
                || task.minutes > 24 * 60
                || !matches!(task.kind.as_str(), "Task" | "Interview" | "Deadline")
            {
                return Err("Invalid task".into());
            }
            if task.zone.is_empty() {
                chrono::NaiveDate::parse_from_str(&task.due, "%Y-%m-%d")?;
            } else {
                if !task.due.ends_with('Z')
                    || task.zone.contains("..")
                    || !task
                        .zone
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || "/_-+".contains(c))
                    || (saving && !crate::academic::zone_known(&task.zone))
                {
                    return Err("Unknown time zone".into());
                }
                chrono::DateTime::parse_from_rfc3339(&task.due)?;
            }
        }
        for (id, mark) in &self.marks {
            if id.is_empty() || id.len() > 1000 {
                return Err("Invalid mark".into());
            }
            if mark != "done" {
                chrono::DateTime::parse_from_rfc3339(mark)?;
            }
        }
        if let Some(list) = &self.countries {
            let mut seen = BTreeSet::new();
            if list.len() > 200
                || list.iter().any(|c| {
                    let t = c.trim();
                    t.is_empty() || t != c || t.len() > 80 || !seen.insert(t.to_lowercase())
                })
            {
                return Err("Invalid country list".into());
            }
        }
        if let Some(code) = &self.currency {
            if code.len() != 3 || !code.chars().all(|c| c.is_ascii_uppercase()) {
                return Err("Invalid currency".into());
            }
        }
        if let Some(items) = &self.checklist {
            if items.len() > 100 || items.iter().any(|i| i.trim().is_empty() || i.len() > 200) {
                return Err("Invalid checklist".into());
            }
        }
        if let Some(w) = &self.weekly {
            if w.day > 6 || w.quiet == 0 || w.quiet > 365 || w.last.len() > 20 || chrono::NaiveTime::parse_from_str(&w.time, "%H:%M").is_err() {
                return Err("Weekly summary settings are not valid.".into());
            }
        }
        if let Some(values) = &self.placeholders {
            if values.len() > 100
                || values.iter().any(|(k, v)| {
                    k.is_empty()
                        || k.len() > 40
                        || !k.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
                        || v.len() > 2000
                })
            {
                return Err("Invalid placeholder".into());
            }
        }
        if self
            .rules
            .values()
            .any(|v| v.len() > 20 || v.iter().any(|n| *n > 3650))
        {
            return Err("Invalid reminder".into());
        }
        Ok(())
    }
    /// Adds or replaces one manual task. Editing reopens it, as before.
    pub fn put(&mut self, task: Task) {
        self.marks.remove(&task.id);
        match self.tasks.iter_mut().find(|t| t.id == task.id) {
            Some(slot) => *slot = task,
            None => self.tasks.push(task),
        }
    }
    /// Removes one manual task and its completion or snooze mark.
    pub fn remove(&mut self, id: &str) -> Result<()> {
        let before = self.tasks.len();
        self.tasks.retain(|t| t.id != id);
        if self.tasks.len() == before {
            return Err("Task not found. Reload and try again.".into());
        }
        self.marks.remove(id);
        Ok(())
    }
    /// Sets "done", a snooze instant, or clears the mark when empty.
    pub fn mark(&mut self, id: String, value: String) {
        if value.is_empty() {
            self.marks.remove(&id);
        } else {
            self.marks.insert(id, value);
        }
    }
    pub fn settings(&mut self, rules: BTreeMap<String, Vec<u32>>, enabled: bool) {
        self.rules = rules;
        self.enabled = enabled;
    }
    pub fn save(&self, db: &Connection) -> Result<()> {
        self.validate(true)?;
        db.execute(
            "INSERT OR REPLACE INTO planner VALUES(1,?)",
            [serde_json::to_string(self)?],
        )?;
        Ok(())
    }
}

pub fn plan(db: &Connection) -> Result<Plan> {
    let raw: Option<String> = db
        .query_row("SELECT body FROM planner", [], |r| r.get(0))
        .optional()?;
    let result: Plan = match raw {
        Some(body) => serde_json::from_str(&body)?,
        None => Plan::default(),
    };
    result.validate(false)?;
    Ok(result)
}

pub fn notify(db: &Connection, ids: Vec<String>) -> Result<()> {
    let mut p = plan(db)?;
    if !p.enabled || !ids.iter().any(|id| !p.notified.contains(id)) {
        return Ok(());
    }
    let status = Command::new("/usr/bin/notify-send")
        .args([
            "--app-name=ApplyTrack",
            "ApplyTrack",
            "You have reminders due. Open ApplyTrack to review.",
        ])
        .status()?;
    if !status.success() {
        return Err("Notifications unavailable".into());
    }
    p.notified.extend(ids);
    p.save(db)
}

/// Shows the weekly summary notification once for `week`.
pub fn weekly(db: &Connection, week: String, text: String) -> Result<()> {
    let mut p = plan(db)?;
    let Some(w) = p.weekly.as_mut() else {
        return Ok(());
    };
    if !w.notify || w.last == week || week.len() > 20 || text.is_empty() || text.len() > 300 {
        return Ok(());
    }
    let status = Command::new("/usr/bin/notify-send").args(["--app-name=ApplyTrack", "ApplyTrack · your week", &text]).status()?;
    if !status.success() {
        return Err("Weekly notification failed. Check notification settings and libnotify-bin.".into());
    }
    w.last = week;
    p.save(db)
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Document {
    pub(crate) digest: String,
    filename: String,
    pub(crate) category: String,
    created: String,
    size: i64,
    pub(crate) links: Vec<String>,
    /// The plain copy in the Documents folder, when it exists.
    path: Option<String>,
}

pub fn documents(db: &Connection, files: &Path) -> Result<Vec<Document>> {
    let files_table = has_files(db)?;
    let mut stmt = db.prepare(if files_table {
        "SELECT d.digest,filename,category,created,length(content),f.path FROM documents d LEFT JOIN document_files f ON f.digest=d.digest ORDER BY d.rowid DESC"
    } else {
        "SELECT digest,filename,category,created,length(content),NULL FROM documents ORDER BY rowid DESC"
    })?;
    let mut links =
        db.prepare("SELECT target FROM document_links WHERE digest=? ORDER BY rowid")?;
    let rows = stmt.query_map([], |r| {
        let digest: String = r.get(0)?;
        let targets = links
            .query_map([&digest], |l| l.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        let path: Option<String> = r.get(5)?;
        Ok(Document {
            digest,
            filename: r.get(1)?,
            category: r.get(2)?,
            created: r.get(3)?,
            size: r.get(4)?,
            links: targets,
            path: path
                .map(|p| files.join(p))
                .filter(|p| p.is_file())
                .map(|p| p.display().to_string()),
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn has_files(db: &Connection) -> Result<bool> {
    Ok(db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE name='document_files')",
        [],
        |r| r.get(0),
    )?)
}

fn hash(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
pub fn verify(db: &Connection) -> Result<()> {
    plan(db)?;
    let mut stmt = db.prepare("SELECT digest,content FROM documents")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        if hash(row.get_ref(1)?.as_blob()?) != row.get::<_, String>(0)? {
            return Err("Document integrity failure".into());
        }
    }
    let missing: bool = db.query_row(
        &format!(
            "SELECT EXISTS(SELECT 1 FROM document_links WHERE target NOT IN (SELECT id FROM jobs UNION SELECT id FROM academics{}))",
            if crate::drops::present(db)? { " UNION SELECT id FROM cv_drops" } else { "" }
        ),
        [],
        |r| r.get(0),
    )?;
    if missing {
        return Err("Missing document target".into());
    }
    Ok(())
}

const KINDS: [&str; 9] = [
    "CV",
    "Cover letter",
    "Statement of purpose",
    "Proposal",
    "Transcript",
    "Letter",
    "Offer",
    "Paper",
    "Other",
];

/// Stores one file and returns its checksum. Identical files share one copy.
pub fn store(db: &Connection, filename: String, category: String, encoded: String) -> Result<String> {
    let name = filename.trim();
    if name.is_empty()
        || name.len() > 250
        || name.starts_with('.')
        || name.contains(['/', '\\', '\0'])
        || encoded.len() > 28000000
    {
        return Err("Document name or size is not supported.".into());
    }
    if !KINDS.contains(&category.as_str()) {
        return Err("Document type is not supported.".into());
    }
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_lowercase());
    if !matches!(
        ext.as_deref(),
        Some("pdf" | "png" | "jpg" | "jpeg" | "txt" | "docx" | "odt" | "doc" | "md" | "rtf")
    ) {
        return Err("Document type is not supported. Use PDF, Word, ODT, text or an image.".into());
    }
    let bytes = BASE64_STANDARD.decode(encoded)?;
    if bytes.is_empty() || bytes.len() > 20971520 {
        return Err("Document is empty or larger than 20 MB.".into());
    }
    let digest = hash(&bytes);
    db.execute("INSERT INTO documents(digest,filename,category,content) VALUES(?,?,?,?) ON CONFLICT(digest) DO NOTHING",params![digest,name,category,bytes])?;
    Ok(digest)
}

pub fn import(
    db: &Connection,
    filename: String,
    category: String,
    encoded: String,
    targets: Vec<String>,
) -> Result<()> {
    let digest = store(db, filename, category, encoded)?;
    link(db, digest, targets, false)
}

pub fn link(db: &Connection, digest: String, targets: Vec<String>, replace: bool) -> Result<()> {
    let known: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM documents WHERE digest=?)",
        [&digest],
        |r| r.get(0),
    )?;
    if !known {
        return Err("Document not found. Reload and try again.".into());
    }
    if replace {
        db.execute("DELETE FROM document_links WHERE digest=?", [&digest])?;
    }
    for target in targets {
        let valid: bool = db.query_row(
            &format!(
                "SELECT EXISTS(SELECT id FROM jobs WHERE id=?1 UNION SELECT id FROM academics WHERE id=?1{})",
                if crate::drops::present(db)? { " UNION SELECT id FROM cv_drops WHERE id=?1" } else { "" }
            ),
            [&target],
            |r| r.get(0),
        )?;
        if !valid {
            return Err("Missing application".into());
        }
        db.execute(
            "INSERT OR IGNORE INTO document_links VALUES(?,?)",
            params![digest, target],
        )?;
    }
    Ok(())
}

/// A folder name that is safe on any file system.
fn folder_for(category: &str) -> String {
    match category {
        "CV" => "CVs".into(),
        "Cover letter" => "Cover letters".into(),
        "Statement of purpose" => "Statements of purpose".into(),
        "Proposal" => "Proposals".into(),
        "Transcript" => "Transcripts".into(),
        "Letter" => "Letters".into(),
        "Offer" => "Offers".into(),
        "Paper" => "Papers".into(),
        _ => "Other".into(),
    }
}

/// Writes every stored document as a normal file under `files`, so it can be
/// opened, copied or backed up without ApplyTrack. Existing files are never
/// overwritten: a different file with the same name gets a numbered name.
pub fn materialize(db: &Connection, files: &Path) -> Result<()> {
    if !has_files(db)? {
        return Ok(());
    }
    let mut stmt = db.prepare(
        "SELECT d.digest,filename,category,f.path FROM documents d LEFT JOIN document_files f ON f.digest=d.digest ORDER BY d.rowid",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, Option<String>>(3)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for (digest, filename, category, current) in rows {
        if current.as_ref().is_some_and(|p| files.join(p).is_file()) {
            continue;
        }
        let bytes: Vec<u8> = db.query_row(
            "SELECT content FROM documents WHERE digest=?",
            [&digest],
            |r| r.get(0),
        )?;
        let folder = folder_for(&category);
        fs::create_dir_all(files.join(&folder))?;
        let (stem, ext) = match filename.rsplit_once('.') {
            Some((s, e)) if !s.is_empty() => (s.to_owned(), format!(".{e}")),
            _ => (filename.clone(), String::new()),
        };
        let mut relative = None;
        for n in 1..1000 {
            let name = if n == 1 {
                filename.clone()
            } else {
                format!("{stem} ({n}){ext}")
            };
            let candidate = Path::new(&folder).join(&name);
            let full = files.join(&candidate);
            let taken: bool = db.query_row(
                "SELECT EXISTS(SELECT 1 FROM document_files WHERE path=? AND digest<>?)",
                params![candidate.to_string_lossy(), digest],
                |r| r.get(0),
            )?;
            if taken {
                continue;
            }
            if full.exists() {
                if fs::read(&full).is_ok_and(|b| hash(&b) == digest) {
                    relative = Some(candidate);
                    break;
                }
                continue;
            }
            let mut tmp = tempfile::NamedTempFile::new_in(files.join(&folder))?;
            tmp.write_all(&bytes)?;
            tmp.as_file().sync_all()?;
            if tmp.persist_noclobber(&full).is_ok() {
                let _ = fs::set_permissions(&full, fs::Permissions::from_mode(0o644));
                relative = Some(candidate);
                break;
            }
        }
        let relative = relative.ok_or("No free file name")?;
        db.execute(
            "INSERT OR REPLACE INTO document_files VALUES(?,?)",
            params![digest, relative.to_string_lossy()],
        )?;
    }
    Ok(())
}

pub fn located(db: &Connection, files: &Path, digest: &str) -> Result<(String, PathBuf)> {
    materialize(db, files)?;
    Ok(db.query_row(
        "SELECT filename,path FROM documents d JOIN document_files f ON f.digest=d.digest WHERE d.digest=?",
        [digest],
        |r| Ok((r.get(0)?, files.join(r.get::<_, String>(1)?))),
    )?)
}

/// Removes a document from ApplyTrack and moves its file to the desktop trash,
/// where it can still be recovered.
pub fn remove(db: &Connection, files: &Path, digest: &str) -> Result<()> {
    let path = located(db, files, digest).ok().map(|(_, p)| p);
    if db.execute("DELETE FROM documents WHERE digest=?", [digest])? != 1 {
        return Err("Document not found. Reload and try again.".into());
    }
    if let Some(path) = path {
        let trashed = Command::new("/usr/bin/gio")
            .arg("trash")
            .arg(&path)
            .status()
            .is_ok_and(|s| s.success());
        if !trashed && path.exists() {
            // Without a trash, keep the file rather than deleting it outright.
            let kept = path.with_file_name(format!(
                "removed - {}",
                path.file_name().unwrap_or_default().to_string_lossy()
            ));
            let _ = fs::rename(&path, kept);
        }
    }
    Ok(())
}

/// Opens a document with the system's default app.
pub fn view(db: &Connection, files: &Path, digest: String) -> Result<()> {
    let (_, path) = located(db, files, &digest)?;
    let mut child = Command::new("/usr/bin/xdg-open").arg(&path).spawn()?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

/// Reads one document for the built-in viewer. Prefers the file in the
/// folder, so edits made there show up, and falls back to the stored copy.
pub fn read(db: &Connection, files: &Path, digest: &str) -> Result<String> {
    if let Ok((_, path)) = located(db, files, digest) {
        if let Ok(bytes) = fs::read(&path) {
            return Ok(BASE64_STANDARD.encode(bytes));
        }
    }
    let bytes: Vec<u8> = db.query_row(
        "SELECT content FROM documents WHERE digest=?",
        [digest],
        |r| r.get(0),
    )?;
    Ok(BASE64_STANDARD.encode(bytes))
}

/// Opens the folder holding a document, or the master folder.
pub fn reveal(path: &Path) -> Result<()> {
    let mut child = Command::new("/usr/bin/xdg-open").arg(path).spawn()?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

pub fn cleanup(_all: bool) {}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_bad_zone_and_non_utc_time() {
        let mut plan = Plan::default();
        plan.tasks.push(Task {
            id: uuid::Uuid::new_v4().to_string(),
            kind: "Interview".into(),
            title: "Sample".into(),
            due: "2027-03-01T10:00:00Z".into(),
            zone: "Asia/Kathmandu".into(),
            target: String::new(),
            notes: String::new(),
            place: String::new(),
            minutes: 45,
        });
        assert!(plan.validate(true).is_ok());
        plan.tasks[0].minutes = 24 * 60 + 1;
        assert!(plan.validate(true).is_err());
        plan.tasks[0].minutes = 45;
        plan.tasks[0].zone = "Invalid/Zone".into();
        assert!(plan.validate(true).is_err());
        plan.tasks[0].zone = "UTC".into();
        plan.tasks[0].due = "2027-03-01T10:00:00".into();
        assert!(plan.validate(true).is_err());
    }

    fn task(title: &str) -> Task {
        Task {
            id: uuid::Uuid::new_v4().to_string(),
            kind: "Task".into(),
            title: title.into(),
            due: "2027-03-01".into(),
            zone: String::new(),
            target: String::new(),
            notes: String::new(),
            place: String::new(),
            minutes: 0,
        }
    }

    #[test]
    fn item_changes_keep_concurrent_tasks_and_old_records_load() -> Result<()> {
        let db = Connection::open_in_memory()?;
        db.execute_batch(include_str!("../migrations/004.sql"))?;
        // A version 1.0.0 record without the new optional fields still loads.
        let old = task("Older task");
        let mut legacy = serde_json::to_value(Plan {
            tasks: vec![old],
            ..Plan::default()
        })?;
        for t in legacy["tasks"].as_array_mut().unwrap() {
            let t = t.as_object_mut().unwrap();
            t.remove("notes");
            t.remove("place");
            t.remove("minutes");
        }
        db.execute(
            "INSERT OR REPLACE INTO planner VALUES(1,?)",
            [legacy.to_string()],
        )?;
        let loaded = plan(&db)?;
        assert_eq!(loaded.tasks[0].notes, "");
        // Two edits from different places each change only their own item.
        let mut first = plan(&db)?;
        let a = task("Added in calendar");
        first.put(a.clone());
        first.save(&db)?;
        let mut second = plan(&db)?;
        second.mark(a.id.clone(), "done".into());
        let mut edited = a.clone();
        edited.notes = "Bring transcript".into();
        second.put(edited);
        assert!(!second.marks.contains_key(&a.id), "editing reopens a task");
        second.mark("job:review-21:2027-01-01".into(), "done".into());
        second.save(&db)?;
        let mut third = plan(&db)?;
        assert_eq!(third.tasks.len(), 2);
        assert_eq!(third.tasks[1].notes, "Bring transcript");
        third.remove(&a.id)?;
        assert!(third.remove(&a.id).is_err());
        third.mark("job:review-21:2027-01-01".into(), String::new());
        third.save(&db)?;
        let last = plan(&db)?;
        assert_eq!(last.tasks.len(), 1);
        assert!(last.marks.is_empty());
        Ok(())
    }
}

#[cfg(test)]
mod desktop_checks {
    use super::*;
    #[test]
    #[ignore = "Requires scripts/check-integrations.sh"]
    fn notification_and_viewer() -> Result<()> {
        let root = std::path::PathBuf::from(std::env::var("APPLYTRACK_FIXTURE")?);
        assert_eq!(root, std::path::PathBuf::from(std::env::var("HOME")?));
        assert!(root.starts_with("/tmp"));
        let db = Connection::open_in_memory()?;
        db.execute_batch(include_str!("../migrations/004.sql"))?;
        let mut p = Plan::default();
        p.enabled = true;
        p.save(&db)?;
        for _ in 0..2 {
            notify(&db, vec!["synthetic-private-id".into()])?;
        }
        assert_eq!(std::fs::read_to_string(root.join("received"))?, "ok");
        let bytes = b"sample-text-only";
        let db = Connection::open_in_memory()?;
        for m in [
            include_str!("../migrations/001.sql"),
            include_str!("../migrations/002.sql"),
            include_str!("../migrations/003.sql"),
            include_str!("../migrations/004.sql"),
            include_str!("../migrations/008.sql"),
        ] {
            db.execute_batch(m)?;
        }
        import(
            &db,
            "synthetic.txt".into(),
            "CV".into(),
            BASE64_STANDARD.encode(bytes),
            vec![],
        )?;
        let files = root.join("Documents");
        view(&db, &files, hash(bytes))?;
        for _ in 0..100 {
            if root.join("opened").exists() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
        let path = std::path::PathBuf::from(std::fs::read_to_string(root.join("opened"))?);
        assert_eq!(path, files.join("CVs/synthetic.txt"));
        assert_eq!(std::fs::read(&path)?, bytes);
        Ok(())
    }
}
