# Storage format 1

The initial migration in `src-tauri/migrations/001.sql` runs transactionally in a new encrypted temporary file. The file moves into place only after initialization succeeds. Existing files must match the application ID and schema version and pass SQLite integrity and foreign key checks. Unknown versions fail closed.

Jobs have UUIDs. Each add, status update and trash change appends history in the same transaction. Trash preserves records indefinitely. Local snapshots use the profile key. Portable archives are separate SQLCipher databases created with an independent passphrase. Restore validates the source and copies allowlisted columns into existing tables in one transaction. The source schema never replaces the running schema.

For a future upgrade, add a numbered migration, retain a verified pre-upgrade snapshot, test rollback on interruption and advance user_version in the same transaction. Version 1 has no earlier persistent format to upgrade.

## Storage format 2

Version 0.3.0 runs migration 002 to add optional job fields in a separate table keyed by job UUID and field name. A verified, encrypted format 1 snapshot is created before opening the upgrade transaction. Existing job and history rows remain unchanged. New databases run both migrations during initial setup.

Format 2 snapshots preserve the new details. Restoring a format 1 archive replaces jobs and history and clears any previous details through cascading deletion. A verified local snapshot is created before either restore. Unsupported versions are rejected.

## Storage format 3

Version 0.4.0 creates academics and academic_links. Academic records have UUIDs, type, name, stage, archive flag and a typed JSON body. Links use foreign keys and a unique source and target pair. A PhD application requires one university. A scholarship may have no links. The shared academic configuration defines fields, stages and allowed target types. Treat changes to those persisted names as schema changes.

Existing formats 1 and 2 are verified and copied to an encrypted before-v3 snapshot before the upgrade transaction. Format 1 runs both missing migrations. New snapshots include archived academic records and links. Older backups replace the entire workspace, including removal of current academic records. Restore requires confirmation and creates a pre-restore snapshot.

## Storage format 4

Migration 004 adds a typed planner payload, document content keyed by SHA-256, exact-version record links and a local backup verification timestamp. Formats 1 through 3 receive a verified pre-upgrade snapshot. Restoring older formats clears the planner and documents after confirmation and a safety snapshot. Format 4 archive validation checks each document digest, record references and task data before replacement. The local verification timestamp describes snapshots or exports created here and is excluded from portable archives.

## Storage format 5

Migration 005 adds the single privacy_rules policy row. A verified encrypted snapshot precedes the upgrade. Rules are validated on save, load and archive verification. Format 5 archives replace privacy rules, including a return to defaults if no custom rules were saved. Older archives preserve the current policy because they have no privacy settings. The restore prompt identifies which behavior applies. Simulation inputs, decisions and message contents are never part of this table.
