mod academic;
mod cvs;
mod letters;
mod papers;
mod watch;
mod desktop;
mod drops;
mod fetch;
mod outreach;
mod rates;
mod gmail;
mod organizer;
mod privacy;
mod storage;
#[cfg(test)]
mod bridge;
#[derive(serde::Serialize)]
struct AppInfo {
    version: &'static str,
    platform: &'static str,
    smoke_test: bool,
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        platform: std::env::consts::OS,
        smoke_test: smoke_test_enabled(),
    }
}

pub(crate) fn smoke_test_enabled() -> bool {
    std::env::args_os()
        .nth(1)
        .is_some_and(|arg| arg == "--smoke-test")
}

#[tauri::command]
fn frontend_ready(window: tauri::WebviewWindow, version: String) -> Result<(), String> {
    if !smoke_test_enabled() || version != env!("CARGO_PKG_VERSION") {
        return Err("Unexpected startup check".into());
    }
    println!("ApplyTrack {version} frontend ready");
    window.close().map_err(|error| error.to_string())
}

fn main() {
    tauri::Builder::default()
        .manage(storage::Storage::default())
        .manage(gmail::Control::default())
        .setup(|app| {
            use tauri::Manager;
            let handle = app.handle();
            if smoke_test_enabled() {
                return Ok(());
            }
            if desktop::handoff(handle) {
                std::process::exit(0);
            }
            let hidden = std::env::args_os().any(|a| a == "--background");
            if desktop::background() && desktop::tray(handle) && hidden {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                use tauri::Manager;
                if desktop::background() && window.app_handle().tray_by_id("applytrack").is_some() {
                    api.prevent_close();
                    let _ = window.hide();
                } else if !desktop::CLOSING.load(std::sync::atomic::Ordering::SeqCst)
                    && !desktop::PENDING.swap(true, std::sync::atomic::Ordering::SeqCst)
                {
                    // Let the page ask first when a form has unsaved changes. If the page
                    // cannot be reached, or did not answer the last request, the window closes.
                    if let Some(w) = window.app_handle().get_webview_window(window.label()) {
                        if w.eval("window.__applytrackClose ? window.__applytrackClose() : window.__TAURI_INTERNALS__.invoke('close_now')").is_ok() {
                            api.prevent_close();
                        }
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            gmail::gmail,
            frontend_ready,
            storage::records,
            privacy::simulate_privacy,
            storage::privacy_rules,
            storage::export_csv,
            storage::document_file,
            storage::templates_file,
            fetch::fetch_link,
            storage::check_watches,
            storage::watch_detect,
            rates::exchange_rates,
            desktop::open_mail,
            desktop::background_mode,
            desktop::export_calendar,
            desktop::export_text,
            desktop::print_page,
            desktop::close_now,
            desktop::close_asked,
            desktop::open_link
        ])
        .build(tauri::generate_context!())
        .expect("Unable to launch ApplyTrack")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                organizer::cleanup(true);
                desktop::release(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_native_build_details() {
        let info = app_info();
        assert_eq!(info.version, env!("CARGO_PKG_VERSION"));
        assert_eq!(info.platform, "linux");
    }
}
