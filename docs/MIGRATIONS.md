# Storage format 1

The initial migration in `src-tauri/migrations/001.sql` runs transactionally in a new encrypted temporary file. The file moves into place only after initialization succeeds. Existing files must match the application ID and schema version and pass SQLite integrity and foreign key checks. Unknown versions fail closed.

Jobs have UUIDs. Each add, status update and trash change appends history in the same transaction. Trash preserves records indefinitely. Local snapshots use the profile key. Portable archives are separate SQLCipher databases created with an independent passphrase. Restore validates the source and copies allowlisted columns into existing tables in one transaction. The source schema never replaces the running schema.

For a future upgrade, add a numbered migration, retain a verified pre-upgrade snapshot, test rollback on interruption and advance user_version in the same transaction. Version 1 has no earlier persistent format to upgrade.

## Storage format 2

Version 0.3.0 runs migration 002 to add optional job fields in a separate table keyed by job UUID and field name. A verified, encrypted format 1 snapshot is created before opening the upgrade transaction. Existing job and history rows remain unchanged. New databases run both migrations during initial setup.

Format 2 snapshots preserve the new details. Restoring a format 1 archive replaces jobs and history and clears any previous details through cascading deletion. A verified local snapshot is created before either restore. Unsupported versions are rejected.
