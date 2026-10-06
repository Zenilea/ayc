ALTER TABLE attempts
  ADD COLUMN source text NOT NULL DEFAULT 'practice'
  CHECK (source IN ('practice', 'tutor'));
