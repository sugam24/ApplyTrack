//! Desktop integration: background mode (open at login, tray icon,
//! close to tray), a single running instance, and calendar export.
use crate::storage::{dialog, Result};
use std::{
    io::{Read, Write},
    os::unix::net::{UnixListener, UnixStream},
    path::{Path, PathBuf},
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager,
};

const TRAY: &str = "applytrack";

fn config_home() -> Option<PathBuf> {
    std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
}

fn autostart_file() -> Option<PathBuf> {
    config_home().map(|c| c.join("autostart").join("applytrack.desktop"))
}

/// Background mode is on when the login entry exists. One switch keeps the
/// setting easy to understand and removing the file always turns it off.
pub fn background() -> bool {
    !crate::smoke_test_enabled() && autostart_file().is_some_and(|f| f.is_file())
}

fn entry(exe: &Path) -> Result<String> {
    let path = exe.to_str().ok_or("Unsupported program path")?;
    if !path.starts_with('/')
        || !path
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "/._-+".contains(c))
    {
        return Err("Unsupported program path".into());
    }
    Ok(format!(
        "[Desktop Entry]\nType=Application\nName=ApplyTrack\n\
         Comment=Keeps ApplyTrack reminders running in the background\n\
         Exec={path} --background\nIcon=applytrack\nTerminal=false\n\
         NoDisplay=true\nX-GNOME-Autostart-enabled=true\n"
    ))
}

fn write_autostart(file: &Path, exe: &Path) -> Result<()> {
    let dir = file.parent().ok_or("Invalid autostart folder")?;
    std::fs::create_dir_all(dir)?;
    let mut tmp = tempfile::NamedTempFile::new_in(dir)?;
    tmp.write_all(entry(exe)?.as_bytes())?;
    tmp.as_file().sync_all()?;
    tmp.persist(file)?;
    Ok(())
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Creates the tray icon. Returns false when the desktop cannot host one.
pub fn tray(app: &AppHandle) -> bool {
    if app.tray_by_id(TRAY).is_some() {
        return true;
    }
    let built = (|| -> tauri::Result<()> {
        let open = MenuItem::with_id(app, "open", "Open ApplyTrack", true, None::<&str>)?;
        let quit = MenuItem::with_id(app, "quit", "Quit ApplyTrack", true, None::<&str>)?;
        let menu = Menu::with_items(app, &[&open, &quit])?;
        let mut builder = TrayIconBuilder::with_id(TRAY)
            .tooltip("ApplyTrack")
            .menu(&menu)
            .on_menu_event(|app, event| match event.id().as_ref() {
                "open" => show(app),
                "quit" => app.exit(0),
                _ => {}
            });
        if let Some(icon) = app.default_window_icon() {
            builder = builder.icon(icon.clone());
        }
        builder.build(app)?;
        Ok(())
    })();
    built.is_ok()
}

#[tauri::command]
pub fn background_mode(app: AppHandle, enable: Option<bool>) -> std::result::Result<bool, String> {
    let file = autostart_file().ok_or("No configuration folder")?;
    match enable {
        Some(true) => {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            write_autostart(&file, &exe).map_err(|e| e.to_string())?;
            if !tray(&app) {
                let _ = std::fs::remove_file(&file);
                return Err("This desktop cannot show a tray icon, so background mode stays off.".into());
            }
        }
        Some(false) => {
            if file.exists() {
                std::fs::remove_file(&file).map_err(|e| e.to_string())?;
            }
            let _ = app.remove_tray_by_id(TRAY);
        }
        None => {}
    }
    Ok(background())
}

fn socket(app: &AppHandle) -> Option<PathBuf> {
    let build = if cfg!(debug_assertions) { "development" } else { "desktop" };
    app.path()
        .app_data_dir()
        .ok()
        .map(|d| d.join(format!("{build}.sock")))
}

/// Returns true when another ApplyTrack is already running. That copy is
/// asked to show its window, so a launcher click never opens a second one.
pub fn handoff(app: &AppHandle) -> bool {
    let Some(path) = socket(app) else {
        return false;
    };
    if let Ok(mut stream) = UnixStream::connect(&path) {
        let _ = stream.write_all(b"show");
        return true;
    }
    let _ = std::fs::remove_file(&path);
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(listener) = UnixListener::bind(&path) {
        let app = app.clone();
        std::thread::spawn(move || {
            for mut stream in listener.incoming().flatten() {
                let mut buf = [0u8; 4];
                if stream.read_exact(&mut buf).is_ok() && &buf == b"show" {
                    let handle = app.clone();
                    let _ = app.run_on_main_thread(move || show(&handle));
                }
            }
        });
    }
    false
}

pub fn release(app: &AppHandle) {
    if let Some(path) = socket(app) {
        let _ = std::fs::remove_file(path);
    }
}

fn valid_calendar(ics: &str) -> bool {
    ics.starts_with("BEGIN:VCALENDAR\r\n")
        && ics.ends_with("END:VCALENDAR\r\n")
        && ics.len() < 20_000_000
}

/// "June" becomes "June.ics". The save window only asked about replacing the name as
/// typed, so a file that already has the longer name is never overwritten.
fn with_extension(path: PathBuf, ext: &str) -> Result<PathBuf> {
    if path.extension().is_some_and(|e| e.eq_ignore_ascii_case(ext)) {
        return Ok(path);
    }
    let mut name = path.file_name().ok_or("Give the file a name")?.to_os_string();
    name.push(format!(".{ext}"));
    let path = path.with_file_name(name);
    if path.exists() {
        return Err(format!("A file called “{}” already exists. Choose another name.", path.file_name().unwrap_or_default().to_string_lossy()).into());
    }
    Ok(path)
}

#[tauri::command]
pub async fn export_calendar(ics: String, name: String) -> std::result::Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<()> {
        if !valid_calendar(&ics)
            || name.is_empty()
            || !name.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c))
        {
            return Err("Invalid calendar".into());
        }
        let path = PathBuf::from(dialog(&[
            "--file-selection",
            "--save",
            "--confirm-overwrite",
            "--title=Export calendar (not encrypted)",
            &format!("--filename={name}.ics"),
        ])?);
        let path = with_extension(path, "ics")?;
        let mut file =
            tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid destination")?)?;
        file.write_all(ics.as_bytes())?;
        file.as_file().sync_all()?;
        file.persist(&path)?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

/// Saves one record as a plain text file the person names.
#[tauri::command]
pub async fn export_text(text: String, name: String) -> std::result::Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<()> {
        if text.is_empty()
            || text.len() > 2_000_000
            || name.is_empty()
            || name.len() > 120
            || !name.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c))
        {
            return Err("Invalid export".into());
        }
        let path = PathBuf::from(dialog(&[
            "--file-selection",
            "--save",
            "--confirm-overwrite",
            "--title=Save record as text",
            &format!("--filename={name}.txt"),
        ])?);
        let path = with_extension(path, "txt")?;
        let mut file =
            tempfile::NamedTempFile::new_in(path.parent().ok_or("Invalid destination")?)?;
        file.write_all(text.as_bytes())?;
        file.as_file().sync_all()?;
        file.persist(&path)?;
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

/// Set once the page has agreed that the window may close.
pub static CLOSING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// A close request is waiting for the page's answer.
pub static PENDING: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// The page answered a close request by asking the person; the next close asks again.
#[tauri::command]
pub fn close_asked() {
    PENDING.store(false, std::sync::atomic::Ordering::SeqCst);
}

/// Closes the window after the page has checked that no form holds unsaved changes.
#[tauri::command]
pub fn close_now(window: tauri::WebviewWindow) {
    CLOSING.store(true, std::sync::atomic::Ordering::SeqCst);
    let _ = window.close();
}

/// Opens the system print window for the page, where "Print to File" saves a PDF.
#[tauri::command]
pub fn print_page(window: tauri::WebviewWindow) -> std::result::Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

/// Only plain web addresses open, never files or other schemes.
fn web_link(url: &str) -> Option<tauri::Url> {
    let parsed = tauri::Url::parse(url.trim()).ok()?;
    (matches!(parsed.scheme(), "http" | "https")
        && parsed.host_str().is_some()
        && parsed.username().is_empty()
        && parsed.password().is_none())
    .then_some(parsed)
}

/// Opens a saved website, posting or paper link in the default browser.
#[tauri::command]
pub async fn open_link(url: String) -> std::result::Result<(), String> {
    let link = web_link(&url).ok_or("Only http and https links can be opened.")?;
    let mut child = crate::gmail::desktop_opener()
        .arg(link.as_str())
        .spawn()
        .map_err(|_| "Could not open your browser.".to_string())?;
    std::thread::spawn(move || child.wait());
    Ok(())
}

/// A mailto: link with only addresses, subject and body: no attachments,
/// no other headers. Checked here before the mail app is asked to open it.
pub fn mail_link(url: &str) -> Option<tauri::Url> {
    let parsed = tauri::Url::parse(url.trim()).ok()?;
    if parsed.scheme() != "mailto" || url.len() > 32_000 {
        return None;
    }
    parsed
        .query_pairs()
        .all(|(k, _)| matches!(k.to_ascii_lowercase().as_str(), "subject" | "body" | "cc" | "bcc"))
        .then_some(parsed)
}

/// Opens a new email in the person's default mail app. Nothing is sent.
#[tauri::command]
pub async fn open_mail(url: String) -> std::result::Result<(), String> {
    let link = mail_link(&url).ok_or("Only a mailto: link with a subject and body can be opened.")?;
    let mut child = crate::gmail::desktop_opener()
        .arg(link.as_str())
        .spawn()
        .map_err(|_| "Could not open your mail app.".to_string())?;
    std::thread::spawn(move || child.wait());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_missing_extension_is_added_and_nothing_is_overwritten() {
        let dir = tempfile::tempdir().unwrap();
        let at = |n: &str| dir.path().join(n);
        assert_eq!(super::with_extension(at("plan.ics"), "ics").unwrap(), at("plan.ics"));
        assert_eq!(super::with_extension(at("Plan.ICS"), "ics").unwrap(), at("Plan.ICS"));
        assert_eq!(super::with_extension(at("v1.5 plan"), "txt").unwrap(), at("v1.5 plan.txt"));
        std::fs::write(at("plan.txt"), "kept").unwrap();
        assert!(super::with_extension(at("plan"), "txt").unwrap_err().to_string().contains("already exists"));
    }
    #[test]
    fn mail_links_carry_only_subject_and_body() {
        assert!(mail_link("mailto:prof@example.edu?subject=Hello&body=Dear%20Prof").is_some());
        assert!(mail_link("mailto:a@example.edu?attach=/etc/passwd").is_none());
        assert!(mail_link("https://example.com").is_none());
    }
    #[test]
    fn login_entry_and_calendar_checks() -> Result<()> {
        let dir = tempfile::tempdir()?;
        let file = dir.path().join("autostart").join("applytrack.desktop");
        write_autostart(&file, Path::new("/usr/bin/apply-track"))?;
        let text = std::fs::read_to_string(&file)?;
        assert!(text.contains("\nExec=/usr/bin/apply-track --background\n"));
        assert!(entry(Path::new("/opt/bad path/app")).is_err());
        assert!(entry(Path::new("relative")).is_err());
        assert!(valid_calendar("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"));
        assert!(!valid_calendar("<html>"));
        assert!(web_link("https://example.test/paper").is_some());
        for bad in ["file:///etc/passwd", "javascript:alert(1)", "https://user:pw@example.test", "example.test"] {
            assert!(web_link(bad).is_none(), "{bad}");
        }
        Ok(())
    }
}
