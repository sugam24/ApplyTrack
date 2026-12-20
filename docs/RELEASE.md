# ApplyTrack 1.0.0 acceptance

Use a synthetic Google account and a dedicated local profile. Close previous test windows, run `scripts/launch-test-profile.sh`, and check Settings for 1.0.0. The test launcher uses a separate workspace under ~/.local/share/applytrack-test and the normal Secret Service. Never share client JSON, passwords, codes, tokens, message contents or unredacted screenshots.

Legend: **[auto]** passed in automated or isolated checks on the build machine. **[you]** needs the owner on the real desktop or live test account.

## Automated (passed 2026-12-20, see PROGRESS.md)

- [x] [auto] 28 frontend tests and production build
- [x] [auto] 35 standard Rust tests: privacy gate, sync pagination, expired history, interruption and resume, offline retry, five replays, synthetic classification corpus, matching, transitions, undo, token endpoint replies, snapshot retention, 10,000-record storage
- [x] [auto] Disposable keyring, loopback sign-in and desktop integration receivers
- [x] [auto] Package inspection and smoke launch, scratch dpkg install, GTK launcher, purge, apt simulation
- [x] [auto] Upgrade 0.6.0 to 1.0.0 and 1.0.0-rc.1 to 1.0.0 in disposable profiles, with snapshot or portable recovery

## Live mailbox [you]

1. Add a sample job with a company, job ID and early stage. Use the test mailbox with a matching confirmation, an unfamiliar portal message, a protected message and a rejection that begins with "Thank you for applying". Set a short date range and exclusions in Privacy, then save.
2. Sync twice. Confirm that the same pending items appear once, that protected messages are absent and that Overview shows the pending count.
3. Inspect the unfamiliar sender and use Read once. Analyze the known match with automatic application off. Approve the confirmation. Check its date, status and Analytics count. Check that the rejection is classified as Rejected, not Uncertain.
4. Restart. Move the job to Interview, undo the confirmation, and check that the later stage and date remain. Sync again to check duplicate suppression.
5. Sync while offline, reconnect the network and retry. Expect an error with the checkpoint preserved.
6. After Google's seven-day expiry (or after removing access in Google Account connections), sync, expect the authorization message, then choose **Reconnect test account** with the same address. Pending items should remain.
7. When finished, Revoke and disconnect, confirm removal in Google Account connections and check that a restart stays disconnected.

## Interactive desktop [you]

Tab and Shift+Tab through every page with large text enabled. Try Ctrl+N, Ctrl+Enter, Ctrl+K and Escape. Check focus visibility and reading order. Drop a synthetic text file and use the native picker, open the copy, then close the viewer. Confirm a due reminder displays generic text only. Export an encrypted backup to a new path and restore it on a disposable profile, never over a working profile.

## Repeatable checks

Run npm test, npm run build and the locked release Cargo checks in README. Build the stable deb with `CARGO_NET_OFFLINE=true npm run tauri build`. Do not run `scripts/prepare-rc.sh` on it. With the compiled Rust test path in TESTS and the deb path in DEB, run on Wayland using trusted local builds:

```bash
scripts/check-keyring.sh "$TESTS"
scripts/check-integrations.sh "$TESTS"
scripts/check-package.sh "$DEB"
scripts/check-install.sh "$DEB"
scripts/check-upgrade.sh src-tauri/target/release/bundle/deb/ApplyTrack_0.6.0_amd64.deb "$DEB" "$TESTS"
scripts/check-upgrade.sh src-tauri/target/release/bundle/deb/ApplyTrack_1.0.0-rc.1_amd64.deb "$DEB" "$TESTS" same-schema
```

The desktop integration check requires system Python with dbus and gi. The install check uses a scratch dpkg root and does not install into the host. The upgrade checks use a disposable keyring.

Tag v1.0.0 only after the live and interactive items pass and the owner asks for the tag.
