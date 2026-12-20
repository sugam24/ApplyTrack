//! Test-only HTTP bridge so a browser can drive the real React UI against the
//! real Rust storage in a throwaway folder. Never compiled into the app.
use crate::storage::{self, Storage};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;

fn reply(stream: &mut std::net::TcpStream, ok: bool, body: &str) {
    let status = if ok { "200 OK" } else { "400 Bad Request" };
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: *\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
}

#[test]
#[ignore = "Started by scripts/ui-bridge.sh for hands-on UI checks"]
fn ui_bridge() {
    let root = PathBuf::from(std::env::var("APPLYTRACK_BRIDGE_ROOT").unwrap());
    assert!(root.starts_with("/tmp"), "bridge data must live in /tmp");
    let port = std::env::var("APPLYTRACK_BRIDGE_PORT").unwrap_or("5199".into());
    let listener = TcpListener::bind(format!("127.0.0.1:{port}")).unwrap();
    let state = Storage::default();
    println!("bridge ready");
    for stream in listener.incoming() {
        let Ok(mut stream) = stream else { continue };
        let mut reader = BufReader::new(stream.try_clone().unwrap());
        let mut line = String::new();
        if reader.read_line(&mut line).is_err() {
            continue;
        }
        let path = line.split_whitespace().nth(1).unwrap_or("/").to_owned();
        let mut length = 0;
        loop {
            let mut header = String::new();
            if reader.read_line(&mut header).is_err() || header.trim().is_empty() {
                break;
            }
            if let Some(v) = header.to_ascii_lowercase().strip_prefix("content-length:") {
                length = v.trim().parse().unwrap_or(0);
            }
        }
        if line.starts_with("OPTIONS") {
            reply(&mut stream, true, "null");
            continue;
        }
        let mut body = vec![0; length];
        let _ = reader.read_exact(&mut body);
        let args: serde_json::Value = serde_json::from_slice(&body).unwrap_or_default();
        let (ok, out) = storage::bridge_call(&state, &root, path.trim_start_matches('/'), args);
        reply(&mut stream, ok, &out);
        if path == "/quit" {
            break;
        }
    }
}
