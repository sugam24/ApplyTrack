use super::{Control, Result};
use crate::storage::dialog;
use base64::prelude::*;
use rand::{rngs::OsRng, RngCore};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    process::Command,
    time::{Duration, Instant},
};
use tauri::Url;

const SCOPE: &str = "https://www.googleapis.com/auth/gmail.readonly";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
const KEY_ERROR: &str = "Unlock Secret Service or reconnect your Gmail test account.";
const AUTH_ERROR: &str = "Google authorization expired or was denied. Reconnect the test account.";
pub const OFFLINE: &str =
    "Google is unavailable. Check your connection and retry. The last checkpoint is unchanged.";
const BUSY: &str = "Google is limiting requests. Wait a few minutes and retry. The last checkpoint is unchanged.";
const UNCONFIRMED: &str =
    "Google did not confirm revocation. Retry or remove access in your Google account.";

#[derive(Deserialize, Serialize)]
struct Desktop {
    client_id: String,
    client_secret: String,
}
#[derive(Deserialize)]
struct Config {
    installed: Desktop,
}
#[derive(Deserialize, Serialize)]
pub struct Credentials {
    app: Desktop,
    refresh: String,
}
#[derive(Deserialize)]
struct Token {
    access_token: String,
    refresh_token: Option<String>,
    scope: Option<String>,
}

fn entry(key: &str) -> Result<keyring::Entry> {
    keyring::Entry::new("dev.applytrack.gmail", key).map_err(|_| KEY_ERROR)
}
pub fn remove(key: &str) -> Result<()> {
    match entry(key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(_) => Err(KEY_ERROR),
    }
}
impl Credentials {
    pub fn save(&self, key: &str) -> Result<()> {
        let text = serde_json::to_string(self).map_err(|_| KEY_ERROR)?;
        entry(key)?.set_password(&text).map_err(|_| KEY_ERROR)
    }
    pub fn load(key: &str) -> Result<Self> {
        let text = entry(key)?.get_password().map_err(|_| KEY_ERROR)?;
        serde_json::from_str(&text).map_err(|_| KEY_ERROR)
    }
    pub fn revoke(&self, client: &Client) -> Result<()> {
        let r = client
            .post("https://oauth2.googleapis.com/revoke")
            .form(&[("token", &self.refresh)])
            .send()
            .map_err(|_| OFFLINE)?;
        let status = r.status().as_u16();
        revoked(status, &r.text().unwrap_or_default())
    }
    pub fn access(&mut self, client: &Client, key: &str) -> Result<String> {
        let token = exchange(
            client,
            &self.app,
            vec![
                ("grant_type", "refresh_token"),
                ("refresh_token", &self.refresh),
            ],
        )?;
        if let Some(next) = token.refresh_token {
            self.refresh = next;
            self.save(key)?;
        }
        Ok(token.access_token)
    }
}

fn exchange<'a>(
    client: &Client,
    app: &'a Desktop,
    mut form: Vec<(&str, &'a str)>,
) -> Result<Token> {
    form.push(("client_id", &app.client_id));
    form.push(("client_secret", &app.client_secret));
    let r = client.post(TOKEN).form(&form).send().map_err(|_| OFFLINE)?;
    let status = r.status().as_u16();
    token(status, &r.text().map_err(|_| OFFLINE)?)
}
// Pure response handling so synthetic provider replies can be tested without network access.
fn token(status: u16, body: &str) -> Result<Token> {
    match status {
        200 => (),
        429 => return Err(BUSY),
        500..=599 => return Err(OFFLINE),
        // invalid_grant covers expiry, revocation and password changes. Never echo the body.
        _ => return Err(AUTH_ERROR),
    }
    let token: Token = serde_json::from_str(body).map_err(|_| AUTH_ERROR)?;
    if token.scope.as_deref().is_some_and(|s| s.trim() != SCOPE) || token.access_token.is_empty() {
        return Err(AUTH_ERROR);
    }
    Ok(token)
}
// An already invalid token (expired or revoked elsewhere) has no remaining access to remove.
fn revoked(status: u16, body: &str) -> Result<()> {
    let invalid = || {
        serde_json::from_str::<serde_json::Value>(body)
            .is_ok_and(|v| v["error"] == "invalid_token")
    };
    match status {
        200 => Ok(()),
        400 if invalid() => Ok(()),
        429 => Err(BUSY),
        500..=599 => Err(OFFLINE),
        _ => Err(UNCONFIRMED),
    }
}

fn nonce() -> String {
    let mut bytes = [0; 32];
    OsRng.fill_bytes(&mut bytes);
    BASE64_URL_SAFE_NO_PAD.encode(bytes)
}
fn authorization(redirect: &str, id: &str, state: &str, verifier: &str) -> Url {
    let challenge = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let mut url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth").unwrap();
    url.query_pairs_mut().extend_pairs([
        ("client_id", id),
        ("redirect_uri", redirect),
        ("response_type", "code"),
        ("scope", SCOPE),
        ("access_type", "offline"),
        ("prompt", "consent select_account"),
        ("state", state),
        ("code_challenge", &challenge),
        ("code_challenge_method", "S256"),
    ]);
    url
}
fn callback(line: &str, state: &str) -> Option<Result<String>> {
    let target = line.strip_prefix("GET ")?.split_once(' ')?.0;
    if !target.starts_with("/?") {
        return None;
    }
    let url = Url::parse(&format!("http://127.0.0.1{target}")).ok()?;
    let values = |key: &str| {
        url.query_pairs()
            .filter(|(k, _)| k == key)
            .map(|(_, v)| v.into_owned())
            .collect::<Vec<_>>()
    };
    if values("state") != [state] {
        return None;
    }
    let codes = values("code");
    Some(
        if codes.len() == 1 && !codes[0].is_empty() && values("error").is_empty() {
            Ok(codes[0].clone())
        } else {
            Err(AUTH_ERROR)
        },
    )
}
pub(crate) fn desktop_opener() -> Command {
    let mut command = Command::new("/usr/bin/xdg-open");
    for kind in ["CONFIG", "DATA", "CACHE"] {
        let original = format!("APPLYTRACK_DESKTOP_{kind}");
        if let Some(path) = std::env::var_os(&original) {
            command
                .env(format!("XDG_{kind}_HOME"), path)
                .env_remove(original);
        }
    }
    command
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    command
}

const BROWSER_ERROR: &str =
    "Could not open the sign-in page. Check your default HTTPS browser and try again.";

fn wait(
    listener: &TcpListener,
    state: &str,
    control: &Control,
    failed: &std::sync::atomic::AtomicBool,
) -> Result<String> {
    let start = Instant::now();
    while start.elapsed() < Duration::from_secs(180) {
        control.check()?;
        if failed.load(std::sync::atomic::Ordering::Acquire) {
            return Err(BROWSER_ERROR);
        }
        let Ok((mut stream, _)) = listener.accept() else {
            std::thread::sleep(Duration::from_millis(100));
            continue;
        };
        let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
        let mut line = String::new();
        if BufReader::new((&stream).take(8192))
            .read_line(&mut line)
            .is_err()
        {
            continue;
        }
        let response = callback(&line, state);
        let _=stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nCache-Control: no-store\r\nConnection: close\r\n\r\nReturn to ApplyTrack to check the connection. You can close this tab.");
        if let Some(code) = response {
            return code;
        }
    }
    Err("Google sign-in timed out. Try again.")
}

pub fn connect(client: &Client, control: &Control) -> Result<(Credentials, String, String)> {
    const CONFIG: &str = "Select the downloaded Google OAuth Desktop app JSON file.";
    let path = dialog(&[
        "--file-selection",
        "--title=Choose Google Desktop OAuth client JSON",
        "--file-filter=*.json",
    ])
    .map_err(|_| "Connection cancelled.")?;
    let file = std::fs::File::open(path).map_err(|_| CONFIG)?;
    let app = serde_json::from_reader::<_, Config>(file.take(65536))
        .map_err(|_| CONFIG)?
        .installed;
    if !app.client_id.ends_with(".apps.googleusercontent.com") || app.client_secret.is_empty() {
        return Err(CONFIG);
    }
    let expected=dialog(&["--entry","--title=ApplyTrack test account","--text=Enter the primary Gmail address of your test account. Sign in with that account only."]).map_err(|_|"Connection cancelled.")?;
    if !expected.contains('@') {
        return Err("Enter the test account email address.");
    }
    control.check()?;
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|_| "Unable to start local sign-in callback.")?;
    listener.set_nonblocking(true).map_err(|_| AUTH_ERROR)?;
    let redirect = format!("http://{}/", listener.local_addr().map_err(|_| AUTH_ERROR)?);
    let state = nonce();
    let verifier = nonce();
    let url = authorization(&redirect, &app.client_id, &state, &verifier);
    let mut browser = desktop_opener()
        .arg(url.as_str())
        .spawn()
        .map_err(|_| "Could not open system browser.")?;
    let failed = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let signal = failed.clone();
    std::thread::spawn(move || {
        if !browser.wait().is_ok_and(|status| status.success()) {
            signal.store(true, std::sync::atomic::Ordering::Release);
        }
    });
    let code = wait(&listener, &state, control, &failed)?;
    drop(listener);
    control.check()?;
    let token = exchange(
        client,
        &app,
        vec![
            ("grant_type", "authorization_code"),
            ("code", &code),
            ("code_verifier", &verifier),
            ("redirect_uri", &redirect),
        ],
    )?;
    let refresh = token
        .refresh_token
        .filter(|t| !t.is_empty())
        .ok_or(AUTH_ERROR)?;
    Ok((
        Credentials { app, refresh },
        token.access_token,
        expected.trim().to_string(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn synthetic_token_endpoint_replies() {
        let ok = format!(r#"{{"access_token":"synthetic-access","expires_in":3599,"scope":"{SCOPE}","token_type":"Bearer"}}"#);
        let t = token(200, &ok).unwrap();
        assert_eq!(t.access_token, "synthetic-access");
        assert!(t.refresh_token.is_none());
        let rotated = format!(r#"{{"access_token":"a","refresh_token":"synthetic-rotated","scope":"{SCOPE}"}}"#);
        assert_eq!(token(200, &rotated).unwrap().refresh_token.as_deref(), Some("synthetic-rotated"));
        let expired = r#"{"error":"invalid_grant","error_description":"Token has been expired or revoked."}"#;
        for (status, body, expected) in [
            (400, expired, AUTH_ERROR),
            (401, r#"{"error":"invalid_client"}"#, AUTH_ERROR),
            (429, "", BUSY),
            (503, "", OFFLINE),
            (200, "not json", AUTH_ERROR),
            (200, r#"{"access_token":"","scope":"x"}"#, AUTH_ERROR),
            (200, r#"{"access_token":"a","scope":"https://www.googleapis.com/auth/gmail.modify"}"#, AUTH_ERROR),
        ] {
            let error = token(status, body).err().unwrap();
            assert_eq!(error, expected);
            assert!(!error.contains("invalid_grant") && !error.contains("expired or revoked."));
        }
        assert!(revoked(200, "").is_ok());
        assert!(revoked(400, r#"{"error":"invalid_token"}"#).is_ok());
        assert_eq!(revoked(400, r#"{"error":"invalid_request"}"#), Err(UNCONFIRMED));
        assert_eq!(revoked(503, ""), Err(OFFLINE));
        assert_eq!(revoked(429, ""), Err(BUSY));
    }
    #[test]
    fn authorization_and_callback() {
        let url = authorization(
            "http://127.0.0.1:1234/",
            "test",
            "unique",
            "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
        );
        let pairs = url
            .query_pairs()
            .collect::<std::collections::HashMap<_, _>>();
        assert_eq!(pairs["scope"], SCOPE);
        assert_eq!(
            pairs["code_challenge"],
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
        assert_eq!(pairs["code_challenge_method"], "S256");
        assert!(callback("GET /?state=other&code=test HTTP/1.1", "unique").is_none());
        assert!(
            callback("GET /?state=unique&error=access_denied HTTP/1.1", "unique")
                .unwrap()
                .is_err()
        );
        assert_eq!(
            callback("GET /?state=unique&code=abc%2B HTTP/1.1", "unique")
                .unwrap()
                .unwrap(),
            "abc+"
        );
    }
}

#[cfg(test)]
#[test]
#[ignore = "Requires a private keyring and loopback sockets"]
fn isolated_signin() {
    assert_eq!(
        std::env::var("APPLYTRACK_TEST_KEYRING").as_deref(),
        Ok("isolated")
    );
    let socket = TcpListener::bind(("127.0.0.1", 0)).unwrap();
    socket.set_nonblocking(true).unwrap();
    assert_eq!(
        wait(&socket, "test", &Control::default(), &true.into()),
        Err(BROWSER_ERROR)
    );
    let addr = socket.local_addr().unwrap();
    let browser = std::thread::spawn(move || {
        let mut s = std::net::TcpStream::connect(addr).unwrap();
        s.write_all(b"GET /?state=test&code=synthetic HTTP/1.1\r\nHost: localhost\r\n\r\n")
            .unwrap();
        let mut response = String::new();
        s.read_to_string(&mut response).unwrap();
        assert!(response.contains("200 OK") && !response.contains("synthetic"));
    });
    assert_eq!(
        wait(&socket, "test", &Control::default(), &false.into()).unwrap(),
        "synthetic"
    );
    browser.join().unwrap();
    let key = nonce();
    let cred = Credentials {
        app: Desktop {
            client_id: "dummy".into(),
            client_secret: "fixture".into(),
        },
        refresh: "synthetic token".into(),
    };
    cred.save(&key).unwrap();
    assert_eq!(Credentials::load(&key).unwrap().refresh, cred.refresh);
    remove(&key).unwrap();
    assert!(Credentials::load(&key).is_err());
}
