use crate::storage::Result;
use base64::prelude::*;
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    io::Write,
    process::Command,
    sync::Mutex,
    time::{Duration, Instant},
};

#[derive(Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Plan {
    pub tasks: Vec<Task>,
    pub marks: BTreeMap<String, String>,
    rules: BTreeMap<String, Vec<u32>>,
    enabled: bool,
    notified: BTreeSet<String>,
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
    fn validate(&self) -> Result<()> {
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
                    || !std::path::Path::new("/usr/share/zoneinfo")
                        .join(task.zone.trim_start_matches('/'))
                        .is_file()
                {
                    return Err("Invalid zone".into());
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
        self.validate()?;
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
    result.validate()?;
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

#[derive(Debug, PartialEq, Serialize)]
pub struct Document {
    digest: String,
    filename: String,
    category: String,
    created: String,
    size: i64,
    links: Vec<String>,
}

pub fn documents(db: &Connection) -> Result<Vec<Document>> {
    let mut stmt=db.prepare("SELECT digest,filename,category,created,length(content) FROM documents ORDER BY rowid DESC")?;
    let mut links =
        db.prepare("SELECT target FROM document_links WHERE digest=? ORDER BY rowid")?;
    let rows = stmt.query_map([], |r| {
        let digest: String = r.get(0)?;
        let targets = links
            .query_map([&digest], |l| l.get(0))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(Document {
            digest,
            filename: r.get(1)?,
            category: r.get(2)?,
            created: r.get(3)?,
            size: r.get(4)?,
            links: targets,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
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
    let missing:bool=db.query_row("SELECT EXISTS(SELECT 1 FROM document_links WHERE target NOT IN (SELECT id FROM jobs UNION SELECT id FROM academics))",[],|r|r.get(0))?;
    if missing {
        return Err("Missing document target".into());
    }
    Ok(())
}

pub fn import(
    db: &Connection,
    filename: String,
    category: String,
    encoded: String,
    targets: Vec<String>,
) -> Result<()> {
    if filename.trim().is_empty() || filename.contains('/') || encoded.len() > 28000000 {
        return Err("Invalid document".into());
    }
    let bytes = BASE64_STANDARD.decode(encoded)?;
    let digest = hash(&bytes);
    db.execute("INSERT INTO documents(digest,filename,category,content) VALUES(?,?,?,?) ON CONFLICT(digest) DO NOTHING",params![digest,filename,category,bytes])?;
    link(db, digest, targets, false)
}

pub fn link(db: &Connection, digest: String, targets: Vec<String>, replace: bool) -> Result<()> {
    if replace {
        db.execute("DELETE FROM document_links WHERE digest=?", [&digest])?;
    }
    for target in targets {
        let valid:bool=db.query_row("SELECT EXISTS(SELECT id FROM jobs WHERE id=?1 UNION SELECT id FROM academics WHERE id=?1)",[&target],|r|r.get(0))?;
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

static PREVIEWS: Mutex<Vec<(Instant, tempfile::NamedTempFile)>> = Mutex::new(Vec::new());
pub fn cleanup(all: bool) {
    if let Ok(mut files) = PREVIEWS.lock() {
        files.retain(|(t, _)| !all && t.elapsed() < Duration::from_secs(300));
    }
}

pub fn view(db: &Connection, digest: String) -> Result<()> {
    let (name, bytes): (String, Vec<u8>) = db.query_row(
        "SELECT filename,content FROM documents WHERE digest=?",
        [&digest],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if hash(&bytes) != digest {
        return Err("Invalid checksum".into());
    }
    let ext = name
        .rsplit_once('.')
        .ok_or("Missing file extension")?
        .1
        .to_lowercase();
    if !matches!(
        ext.as_str(),
        "pdf" | "png" | "jpg" | "jpeg" | "txt" | "docx" | "odt"
    ) {
        return Err("Unsupported preview".into());
    }
    let mut file = tempfile::Builder::new()
        .prefix("applytrack-")
        .suffix(&format!(".{ext}"))
        .tempfile()?;
    file.write_all(&bytes)?;
    file.flush()?;
    let mut child = Command::new("/usr/bin/xdg-open").arg(file.path()).spawn()?;
    PREVIEWS
        .lock()
        .map_err(|_| "Preview unavailable")?
        .push((Instant::now(), file));
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    std::thread::spawn(|| {
        std::thread::sleep(Duration::from_secs(301));
        cleanup(false);
    });
    Ok(())
}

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
        assert!(plan.validate().is_ok());
        plan.tasks[0].minutes = 24 * 60 + 1;
        assert!(plan.validate().is_err());
        plan.tasks[0].minutes = 45;
        plan.tasks[0].zone = "Invalid/Zone".into();
        assert!(plan.validate().is_err());
        plan.tasks[0].zone = "UTC".into();
        plan.tasks[0].due = "2027-03-01T10:00:00".into();
        assert!(plan.validate().is_err());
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
        import(
            &db,
            "synthetic.txt".into(),
            "CV".into(),
            BASE64_STANDARD.encode(bytes),
            vec![],
        )?;
        view(&db, hash(bytes))?;
        for _ in 0..100 {
            if root.join("opened").exists() {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let path = std::path::PathBuf::from(std::fs::read_to_string(root.join("opened"))?);
        assert!(path.starts_with(&root));
        assert_eq!(std::fs::read(&path)?, bytes);
        cleanup(true);
        assert!(!path.exists());
        Ok(())
    }
}
