ALTER TABLE mock_exams
ADD COLUMN answer_sequences jsonb NOT NULL DEFAULT '{}'::jsonb;
