# ApplyTrack 1.0.0 release notes (draft)

Status: built and verified with automated checks. Not tagged or published. Live acceptance in docs/RELEASE.md is pending.

## Changes since 1.0.0-rc.1

- Email classification recognizes rejections and interview invitations that open with "Thank you for applying". It adds more unambiguous rejection, interview and assessment phrasing. PhD confirmations that mention funding are no longer flagged as funding events.
- Short academic application references such as a year no longer link email to a record.
- A scholarship confirmation can no longer move a shortlisted scholarship back to Submitted.
- Reconnect test account renews an expired Google sign-in without losing the sync checkpoint, pending reviews or imports.
- Clearer Google errors for rate limiting. Revoking an already expired token succeeds. Cancelling after consent revokes the unused grant.
- Daily encrypted snapshots are pruned to 30 daily, 12 weekly and 12 monthly copies.
- Overview and the Gmail page show the number of pending email reviews.

## Upgrade

Install `ApplyTrack_1.0.0_amd64.deb` with apt. It upgrades the release candidate package (Debian version 1.0.0~rc.1) in place. The database format is unchanged from rc.1. Upgrades from 0.6.0 and later create an encrypted pre-upgrade snapshot. Export a portable backup first.

## Known limitations

- Gmail matching uses English phrase lists and header heuristics. Sender addresses can be spoofed. Mail without visible recipients is blocked by design.
- Google test projects expire sign-in after about seven days. Use Reconnect.
- Nonempty live Gmail sync and Google-side revocation have been verified only with synthetic providers.
- No tray mode, login startup or AppImage or rpm packages. Tested only on Ubuntu 26.04.1 GNOME Wayland amd64.
- Document preview writes a temporary plaintext file. Crashes or external viewers may leave copies.
