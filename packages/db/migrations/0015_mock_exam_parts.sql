ALTER TABLE mock_exams
  ADD COLUMN part_index integer NOT NULL DEFAULT 0,
  ADD COLUMN exam_plan jsonb;
