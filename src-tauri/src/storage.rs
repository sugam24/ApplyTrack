const EVENTS: &str = include_str!("../migrations/007.sql");
const GMAIL: &str = include_str!("../migrations/006.sql");
use crate::privacy;
const PRIVACY: &str = include_str!("../migrations/005.sql");
use crate::organizer;
const ORGANIZER: &str = include_str!("../migrations/004.sql");
use crate::academic;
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

fn save(tx: &Connection, id: Option<String>, draft: Draft) -> Result<()> {
    let Draft {
        company,
        title,
        status,
        date,
        details,
    } = draft;
    let (id, event) = if let Some(id) = id {
        if tx.execute(
            "UPDATE jobs SET company=?,title=?,status=?,applied=? WHERE id=? AND deleted=0",
            params![company.trim(), title.trim(), status, date, id],
        )? != 1
        {
            return Err("Missing job".into());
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
    for (field, value) in details {
        if value.trim().is_empty() {
            continue;
        }
        if matches!(field.as_str(), "deadline" | "followUp") {
            chrono::NaiveDate::parse_from_str(&value, "%Y-%m-%d")?;
        }
        if field == "url" && !matches!(tauri::Url::parse(&value)?.scheme(), "http" | "https") {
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
    Ok(())
}

pub(crate) type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
const SCHEMA: &str = include_str!("../migrations/001.sql");
const KEY_ERROR:&str="Unlock Linux Secret Service and retry. If the original key is lost, restore a portable backup in a clean profile.";
const OPEN_ERROR:&str="Cannot open encrypted records. Check the keyring, database version and file permissions. Keep the original files for recovery.";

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
    details: BTreeMap<String, String>,
    history: Vec<String>,
}

#[derive(Default)]
pub struct Storage(pub Mutex<Option<Store>>);
pub struct Store {
    pub(crate) db: Connection,
    dir: PathBuf,
    key: String,
    _lock: File,
}

fn connect(path: &Path, key: &str, read_only: bool) -> Result<Connection> {
    if key.is_empty() {
        return Err("Empty key".into());
    }
    let db = if read_only {
        Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?
    } else {
        Connection::open(path)?
    };
    db.pragma_update(None, "key", key)?;
    let _: String = db.query_row("PRAGMA cipher_version", [], |r| r.get(0))?;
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
      AND (SELECT user_version FROM pragma_user_version) IN (1,2,3,4,5,6,7)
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
    if version(&tx)? >= 3 {
        tx.execute_batch("DELETE FROM academics;")?;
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

impl Store {
    fn open(dir: PathBuf, get_key: impl FnOnce(bool) -> Result<String>) -> Result<Self> {
        fs::DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&dir)?;
        fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))?;
        let lock = File::options()
            .create(true)
            .truncate(false)
            .write(true)
            .open(dir.join("profile.lock"))?;
        lock.try_lock()
            .map_err(|_| "Close the other ApplyTrack window first.")?;
        let path = dir.join("jobs.db");
        let exists = path.try_exists()?;
        let key = get_key(exists)?;
        if !exists {
            let tmp = tempfile::NamedTempFile::new_in(&dir)?;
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
            tx.commit()?;
            drop(new);
            tmp.persist_noclobber(&path)?;
        }
        let mut db = connect(&path, &key, false)?;
        verify(&db)?;
        if version(&db)? < 7 {
            snapshot(
                &db,
                &dir.join(format!("before-v7-{}.db", Uuid::new_v4())),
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
            tx.execute_batch(EVENTS)?;
            crate::gmail::invalidate(&tx)?;
            verify(&tx)?;
            tx.commit()?;
        }
        Ok(Self {
            db,
            dir,
            key,
            _lock: lock,
        })
    }

    fn jobs(&self) -> Result<Vec<Job>> {
        let mut stmt = self.db.prepare(
            "SELECT id,company,title,status,applied,deleted FROM jobs ORDER BY rowid DESC",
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
                organizer::view(&tx, digest)?;
                return Ok(tx.commit()?);
            }
            Action::Academic { record } => {
                academic::save(&tx, record)?;
                return Ok(tx.commit()?);
            }
            Action::Save { id, draft } => {
                save(&tx, id, draft)?;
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
        let count: i64 = self.db.query_row(
            "SELECT (SELECT count(*) FROM jobs)+(SELECT count(*) FROM academics)+(SELECT count(*) FROM planner)+(SELECT count(*) FROM documents)+(SELECT count(*) FROM privacy_rules)",
            [],
            |r| r.get(0),
        )?;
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
                "--title=Choose a new backup file",
                "--filename=ApplyTrack.atbackup",
            ])?;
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
            "--file-filter=*.atbackup *".to_owned()
        };
        let path = dialog(&[
            "--file-selection",
            "--title=Select ApplyTrack backup",
            &start,
        ])?;
        let key = if local { self.key.clone() } else { password()? };
        let source = connect(Path::new(&path), &key, true)?;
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
                organizer::documents(&source)?.len(),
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

#[derive(Debug, PartialEq, Serialize)]
pub struct Workspace {
    verified: Option<String>,
    plan: organizer::Plan,
    documents: Vec<organizer::Document>,
    jobs: Vec<Job>,
    academics: Vec<academic::Record>,
}
#[tauri::command]
pub async fn records(
    app: tauri::AppHandle,
    action: Action,
) -> std::result::Result<Workspace, String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Storage>();
        let root = app.path().app_data_dir().map_err(|_| OPEN_ERROR)?;
        dispatch(&state, root, action)
    })
    .await
    .map_err(|_| OPEN_ERROR.to_string())?
}

fn dispatch(
    state: &Storage,
    root: PathBuf,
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
        let opened = Store::open(root.join(profile), |exists| {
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
                store.change(other).map_err(|_| {
                    "Record could not be saved. Check fields, dates and disk space."
                })?;
            }
        }
    }
    Ok(Workspace {
        verified: store
            .db
            .query_row("SELECT verified FROM backup_status", [], |r| r.get(0))
            .optional()
            .map_err(|_| OPEN_ERROR)?,
        plan: organizer::plan(&store.db).map_err(|_| OPEN_ERROR)?,
        documents: organizer::documents(&store.db).map_err(|_| OPEN_ERROR)?,
        jobs: store.jobs().map_err(|_| OPEN_ERROR)?,
        academics: academic::list(&store.db).map_err(|_| OPEN_ERROR)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    #[ignore = "Requires a disposable Secret Service session"]
    fn keyring_restart() {
        assert_eq!(
            std::env::var("APPLYTRACK_TEST_KEYRING").as_deref(),
            Ok("isolated")
        );
        let root = tempfile::tempdir().unwrap();
        let state = Storage::default();
        let jobs = dispatch(&state, root.path().into(), add()).unwrap();
        drop(state);
        let loaded = dispatch(&Storage::default(), root.path().into(), Action::Load).unwrap();
        assert!(jobs.verified.is_none());
        assert!(loaded.verified.is_some());
        assert_eq!(loaded.jobs, jobs.jobs);
        assert_eq!(loaded.academics, jobs.academics);
        assert_eq!(loaded.documents, jobs.documents);
        assert_eq!(loaded.plan, jobs.plan);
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
        // 5 rehearses 0.6.0 to the current schema. 7 rehearses a same-schema
        // upgrade such as 1.0.0-rc.1 to 1.0.0, which must not migrate or snapshot.
        let from: i64 = std::env::var("APPLYTRACK_UPGRADE_FROM")
            .unwrap_or_else(|_| "5".into())
            .parse()?;
        let pre_upgrade = |profile: &Path| -> Result<Vec<PathBuf>> {
            Ok(fs::read_dir(profile)?
                .flatten()
                .filter(|f| f.file_name().to_string_lossy().starts_with("before-v7-"))
                .map(|f| f.path())
                .collect())
        };
        match std::env::var("APPLYTRACK_UPGRADE_STEP")?.as_str() {
            "seed" if from == 7 => {
                assert_eq!(version(&db)?, 7);
                assert!(pre_upgrade(&profile)?.is_empty());
                drop(db);
                let db = connect(&path, &key, false)?;
                let tx = db.unchecked_transaction()?;
                save(&tx, None, sample())?;
                tx.commit()?;
            }
            "verify" if from == 7 => {
                assert_eq!(version(&db)?, 7);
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
                assert_eq!(version(&db)?, 5);
                drop(db);
                let db = connect(&path, &key, false)?;
                let tx = db.unchecked_transaction()?;
                save(&tx, None, sample())?;
                tx.commit()?;
            }
            "verify" => {
                assert_eq!(version(&db)?, 7);
                let snapshots = fs::read_dir(&profile)?.collect::<std::io::Result<Vec<_>>>()?;
                let mut old = snapshots
                    .iter()
                    .filter(|f| f.file_name().to_string_lossy().starts_with("before-v7-"));
                let backup = connect(
                    &old.next().ok_or("Missing upgrade snapshot")?.path(),
                    &key,
                    true,
                )?;
                assert!(old.next().is_none());
                verify(&backup)?;
                assert_eq!(version(&backup)?, 5);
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
        assert_eq!(version(&store.db)?, 7);
        let jobs = store.jobs()?;
        assert_eq!(jobs[0].details["jobId"], "TEST-42");
        store.change(Action::Academic {
            record: academic_record("Scholarship", "Grant", "Awarded", vec![]),
        })?;
        let file = fs::read_dir(tmp.path())?
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with("before-v7-"))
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
        let docs = organizer::documents(&store.db)?;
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
        assert_eq!(organizer::documents(&clean.db)?, docs);
        assert_eq!(organizer::plan(&clean.db)?, organizer::plan(&store.db)?);
        let corrupt = connect(&archive, "test passphrase", false)?;
        corrupt.execute("UPDATE documents SET content=x'1234'", [])?;
        assert!(clean.restore(&corrupt).is_err());
        assert_eq!(organizer::documents(&clean.db)?, docs);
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
        assert_eq!(version(&store.db)?, 7);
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
            .find(|e| e.file_name().to_string_lossy().starts_with("before-v7-"))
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
        assert_eq!(version(&store.db)?, 7);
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
        assert!(clean
            .restore(&connect(&archive, "incorrect", true)?)
            .is_err());
        let mut bytes = fs::read(&archive)?;
        bytes[4200] ^= 1;
        fs::write(&archive, bytes)?;
        assert!(clean
            .restore(&connect(&archive, "independent test passphrase", true)?)
            .is_err());
        assert_eq!(clean.jobs()?, original);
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
        assert_eq!(version(&store.db)?, 7);
        let original = store.jobs()?;
        assert_eq!(original[0].history.len(), 1);
        store.change(Action::Save {
            id: Some("legacy".into()),
            draft: sample(),
        })?;
        assert_eq!(store.jobs()?[0].details["jobId"], "TEST-42");
        let file = fs::read_dir(dir.path())?
            .flatten()
            .find(|e| e.file_name().to_string_lossy().starts_with("before-v7-"))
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
