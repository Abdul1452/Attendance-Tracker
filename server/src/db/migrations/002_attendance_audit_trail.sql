-- 002: correction reasons and an append-only attendance audit trail.
--
-- The audit trail is written by triggers, so it is complete no matter which
-- code path changes attendance:
--   * inserting an attendance record writes a 'Created' audit row;
--   * changing a record's status requires a new change_reason and a newer
--     updated_at, and writes a 'StatusChanged' audit row with old/new status;
--   * audit rows can never be updated or deleted, and records that have audit
--     rows cannot be deleted (foreign key RESTRICT).

ALTER TABLE attendance_records ADD COLUMN change_reason TEXT
  CHECK (change_reason IS NULL OR length(trim(change_reason)) BETWEEN 3 AND 500);

CREATE TABLE attendance_audit (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  record_id   TEXT NOT NULL REFERENCES attendance_records(id) ON DELETE RESTRICT,
  session_id  TEXT NOT NULL,
  student_id  TEXT NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('Created', 'StatusChanged')),
  old_status  TEXT CHECK (old_status IS NULL OR old_status IN ('Present', 'Absent', 'Late', 'Excused')),
  new_status  TEXT NOT NULL CHECK (new_status IN ('Present', 'Absent', 'Late', 'Excused')),
  reason      TEXT CHECK (reason IS NULL OR length(trim(reason)) BETWEEN 3 AND 500),
  source      TEXT NOT NULL CHECK (source IN ('CheckIn', 'Manual', 'Migration')),
  changed_by  TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  changed_at  TEXT NOT NULL,
  CHECK ((action = 'Created' AND old_status IS NULL)
      OR (action = 'StatusChanged' AND old_status IS NOT NULL AND old_status <> new_status AND reason IS NOT NULL))
) STRICT;
CREATE INDEX idx_attendance_audit_record ON attendance_audit(record_id, id);
CREATE INDEX idx_attendance_audit_session ON attendance_audit(session_id, id);

-- Records that existed before this migration get a 'Created' entry so every record has history.
INSERT INTO attendance_audit (record_id, session_id, student_id, action, old_status, new_status, reason, source, changed_by, changed_at)
SELECT id, session_id, student_id, 'Created', NULL, status, 'Recorded before the audit trail was enabled', 'Migration', updated_by, updated_at
FROM attendance_records ORDER BY recorded_at, id;

CREATE TRIGGER trg_attendance_audit_on_insert AFTER INSERT ON attendance_records
BEGIN
  INSERT INTO attendance_audit (record_id, session_id, student_id, action, old_status, new_status, reason, source, changed_by, changed_at)
  VALUES (NEW.id, NEW.session_id, NEW.student_id, 'Created', NULL, NEW.status, NEW.change_reason, NEW.source, NEW.updated_by, NEW.updated_at);
END;

CREATE TRIGGER trg_attendance_reason_required BEFORE UPDATE OF status ON attendance_records
WHEN NEW.status IS NOT OLD.status AND (NEW.change_reason IS NULL OR NEW.updated_at <= OLD.updated_at)
BEGIN SELECT RAISE(ABORT, 'A correction reason and a new updated_at are required to change attendance status'); END;

CREATE TRIGGER trg_attendance_audit_on_status_change AFTER UPDATE OF status ON attendance_records
WHEN NEW.status IS NOT OLD.status
BEGIN
  INSERT INTO attendance_audit (record_id, session_id, student_id, action, old_status, new_status, reason, source, changed_by, changed_at)
  VALUES (NEW.id, NEW.session_id, NEW.student_id, 'StatusChanged', OLD.status, NEW.status, NEW.change_reason, NEW.source, NEW.updated_by, NEW.updated_at);
END;

CREATE TRIGGER trg_attendance_audit_no_update BEFORE UPDATE ON attendance_audit
BEGIN SELECT RAISE(ABORT, 'attendance_audit is append-only'); END;

CREATE TRIGGER trg_attendance_audit_no_delete BEFORE DELETE ON attendance_audit
BEGIN SELECT RAISE(ABORT, 'attendance_audit is append-only'); END;
