# ApplyTrack 1.0.0-rc.1 acceptance

Use a synthetic Google account and a dedicated local profile. Close previous test windows, run `scripts/launch-test-profile.sh`, and check Settings for 1.0.0-rc.1. The test launcher uses a separate workspace under ~/.local/share/applytrack-test and the normal Secret Service. Never share client JSON, passwords, codes, tokens, message contents or unredacted screenshots.

## Live mailbox

1. Add a sample job with a company, job ID and early stage. Use a test mailbox containing a matching confirmation, a separate unfamiliar portal message, a protected message and a late confirmation. Set a short date range and exclusions in Privacy. Run the simulator and save.
2. Follow the Google test account steps in README. Sync twice. Each sync requests a fresh access token. Confirm that the same pending items appear once and that protected messages are absent. Excluded last sync may change.
3. Inspect an unfamiliar sender. Confirm that the message requires permission before analysis. Use Read once on synthetic mail. Review the event and record link. For a known match, analyze a selection with automatic application disabled. Approve a confirmation. Check its application date, status and Analytics count.
4. Restart in the same test profile. Check that the connection and import survived. Move the job to Interview, then undo the confirmation. The later stage and date should remain. Sync again to check duplicate suppression. Check that a late confirmation cannot reopen a rejection.
5. Test a sync while offline, then reconnect and retry. Expect an error with the previous checkpoint preserved. Revoke and disconnect when finished and confirm removal from the Google account. Verify that a restart stays disconnected. Record only redacted outcomes and counts.

## Interactive desktop

Use Tab and Shift+Tab to move around the app with large text enabled. Try Ctrl+N, Ctrl+Enter, Ctrl+K and Escape. Check focus visibility, scaling and reading order. Use a synthetic text file to check both drag and drop and the native picker, open the copy, then close the viewer. Confirm a due reminder displays generic text only. Export an encrypted backup to a new path and check recovery on a disposable profile. Never restore over a working profile for a test.

## Repeatable checks

Run npm test, npm run build and the locked release Cargo checks in README. Build and prepare the deb before testing. With the compiled Rust test path in TESTS and the prepared installer path in DEB, run the following on Wayland using trusted local builds.

```bash
scripts/check-keyring.sh "$TESTS"
scripts/check-integrations.sh "$TESTS"
scripts/check-package.sh "$DEB"
scripts/check-install.sh "$DEB"
scripts/check-upgrade.sh src-tauri/target/release/bundle/deb/ApplyTrack_0.6.0_amd64.deb "$DEB" "$TESTS"
```

The desktop integration check requires system Python with dbus and gi. It uses notify-send and xdg-open with local test receivers. The install check uses a scratch dpkg root, a copy of the host dependency inventory, and gtk-launch. It does not install into the host, execute package triggers or emulate an entirely different distribution. The upgrade check uses a disposable keyring and verifies the pre-upgrade snapshot.

Keep the stable tag pending until live and interactive checks pass. Rebuild stable packages with version 1.0.0 and skip the prerelease conversion.
