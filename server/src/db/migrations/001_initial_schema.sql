-- 001: core attendance schema
-- Users, auth tokens, courses, enrollments, class sessions and attendance records.
-- Timestamps are ISO-8601 UTC strings (e.g. 2026-12-09T10:15:00.000Z).

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(email) BETWEEN 3 AND 254 AND email LIKE '%_@_%'),
  name          TEXT NOT NULL CHECK (length(trim(name)) > 0),
  role          TEXT NOT NULL CHECK (role IN ('Teacher', 'Student')),
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
) STRICT;

CREATE TABLE auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL CHECK (expires_at > created_at)
) STRICT;
CREATE INDEX idx_auth_tokens_user ON auth_tokens(user_id);
CREATE INDEX idx_auth_tokens_expires ON auth_tokens(expires_at);

CREATE TABLE courses (
  id           TEXT PRIMARY KEY,
  code         TEXT NOT NULL CHECK (length(trim(code)) > 0),
  name         TEXT NOT NULL CHECK (length(trim(name)) > 0),
  term         TEXT NOT NULL CHECK (length(trim(term)) > 0),
  default_room TEXT NOT NULL DEFAULT '',
  teacher_id   TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at   TEXT NOT NULL,
  UNIQUE (code, term)
) STRICT;
CREATE INDEX idx_courses_teacher ON courses(teacher_id);

CREATE TABLE enrollments (
  course_id   TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  enrolled_at TEXT NOT NULL,
  PRIMARY KEY (course_id, student_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_enrollments_student ON enrollments(student_id);

CREATE TABLE class_sessions (
  id              TEXT PRIMARY KEY,
  course_id       TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  room            TEXT NOT NULL DEFAULT '',
  starts_at       TEXT NOT NULL,
  ends_at         TEXT CHECK (ends_at IS NULL OR ends_at >= starts_at),
  is_open         INTEGER NOT NULL DEFAULT 1 CHECK (is_open IN (0, 1)),
  check_in_code   TEXT CHECK (check_in_code IS NULL OR (length(check_in_code) = 6 AND check_in_code NOT GLOB '*[^0-9]*')),
  code_expires_at TEXT,
  created_by      TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at      TEXT NOT NULL,
  -- An open session always has a code; a closed session always has an end time.
  CHECK ((is_open = 1 AND check_in_code IS NOT NULL AND code_expires_at IS NOT NULL AND ends_at IS NULL)
      OR (is_open = 0 AND ends_at IS NOT NULL))
) STRICT;
CREATE INDEX idx_class_sessions_course_start ON class_sessions(course_id, starts_at DESC);
-- At most one open check-in session per course.
CREATE UNIQUE INDEX ux_class_sessions_one_open_per_course ON class_sessions(course_id) WHERE is_open = 1;

CREATE TABLE attendance_records (
  id          TEXT PRIMARY KEY,
  session_id  TEXT NOT NULL REFERENCES class_sessions(id) ON DELETE CASCADE,
  student_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Late', 'Excused')),
  source      TEXT NOT NULL CHECK (source IN ('CheckIn', 'Manual')),
  recorded_at TEXT NOT NULL,
  updated_at  TEXT NOT NULL CHECK (updated_at >= recorded_at),
  updated_by  TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  UNIQUE (session_id, student_id)
) STRICT;
CREATE INDEX idx_attendance_student ON attendance_records(student_id);

-- Integrity rules that need to look at other tables.

CREATE TRIGGER trg_courses_teacher_role_insert BEFORE INSERT ON courses
WHEN (SELECT role FROM users WHERE id = NEW.teacher_id) IS NOT 'Teacher'
BEGIN SELECT RAISE(ABORT, 'courses.teacher_id must reference a Teacher'); END;

CREATE TRIGGER trg_courses_teacher_role_update BEFORE UPDATE OF teacher_id ON courses
WHEN (SELECT role FROM users WHERE id = NEW.teacher_id) IS NOT 'Teacher'
BEGIN SELECT RAISE(ABORT, 'courses.teacher_id must reference a Teacher'); END;

CREATE TRIGGER trg_enrollments_student_role BEFORE INSERT ON enrollments
WHEN (SELECT role FROM users WHERE id = NEW.student_id) IS NOT 'Student'
BEGIN SELECT RAISE(ABORT, 'enrollments.student_id must reference a Student'); END;

CREATE TRIGGER trg_attendance_requires_enrollment BEFORE INSERT ON attendance_records
WHEN NOT EXISTS (
  SELECT 1 FROM enrollments e JOIN class_sessions s ON s.course_id = e.course_id
  WHERE s.id = NEW.session_id AND e.student_id = NEW.student_id
)
BEGIN SELECT RAISE(ABORT, 'attendance student must be enrolled in the session course'); END;

CREATE TRIGGER trg_attendance_identity_immutable BEFORE UPDATE OF session_id, student_id, recorded_at ON attendance_records
WHEN NEW.session_id IS NOT OLD.session_id OR NEW.student_id IS NOT OLD.student_id OR NEW.recorded_at IS NOT OLD.recorded_at
BEGIN SELECT RAISE(ABORT, 'attendance record identity cannot change'); END;
