# Initial decisions

Target Ubuntu deb first. Use Tauri 2 and React with local CSS and Lucide icons. Browser preview supports UI development independently of Rust. The only persisted preference is the theme. Keep practice records in memory until encrypted storage is available. No mailbox integration or remote services are configured.

## 0.2.0

Desktop storage now uses bundled SQLCipher with a random key in Linux Secret Service. Debug and release keys and directories are separate. Zenity handles native file selection, passphrases and confirmation outside React. Unsupported or unavailable encryption stops desktop writes. Browser preview retains in-memory data only. Archive format 1 covers jobs and history. See MIGRATIONS.md.
