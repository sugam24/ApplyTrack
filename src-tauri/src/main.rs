mod academic;
mod gmail;
mod organizer;
mod privacy;
mod storage;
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

fn smoke_test_enabled() -> bool {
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
        .invoke_handler(tauri::generate_handler![
            app_info,
            gmail::gmail,
            frontend_ready,
            storage::records,
            privacy::simulate_privacy,
            storage::privacy_rules,
            storage::export_csv
        ])
        .build(tauri::generate_context!())
        .expect("Unable to launch ApplyTrack")
        .run(|_, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                organizer::cleanup(true)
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
