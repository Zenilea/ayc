ALTER TABLE "mock_exams"
ADD COLUMN "flags" jsonb DEFAULT '[]'::jsonb NOT NULL;
