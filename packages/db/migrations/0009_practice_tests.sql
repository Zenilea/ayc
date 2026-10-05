ALTER TABLE mock_exams ADD COLUMN kind text NOT NULL DEFAULT 'mock';
--> statement-breakpoint
ALTER TABLE mock_exams ADD COLUMN unit integer;
--> statement-breakpoint
ALTER TABLE mock_exams ALTER COLUMN deadline_at DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE mock_exams ADD CONSTRAINT mock_exams_kind_check CHECK (kind IN ('mock', 'unit', 'challenge'));
--> statement-breakpoint
ALTER TABLE mock_exams ADD CONSTRAINT mock_exams_kind_unit_check CHECK ((kind = 'unit' AND unit IS NOT NULL) OR (kind <> 'unit' AND unit IS NULL));
--> statement-breakpoint
DROP INDEX mock_exams_one_open_per_course;
--> statement-breakpoint
CREATE UNIQUE INDEX mock_exams_one_open_per_scope ON mock_exams (user_id, course, kind, (coalesce(unit, -1))) WHERE submitted_at IS NULL;
