ALTER TABLE mock_exams
  ADD COLUMN section text NOT NULL DEFAULT 'mcq',
  ADD COLUMN frq_question_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN frq_answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN frq_answer_sequences jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN frq_deadline_at timestamptz,
  ADD COLUMN frq_minutes integer,
  ADD COLUMN frq_grades jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD CONSTRAINT mock_exams_section_check CHECK (section IN ('mcq', 'frq'));
