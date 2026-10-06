ALTER TABLE "flashcard_progress"
ADD COLUMN "first_reviewed_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "flashcard_progress"
SET "first_reviewed_at" = "reviewed_at";
--> statement-breakpoint
ALTER TABLE "flashcard_progress"
ALTER COLUMN "first_reviewed_at" SET NOT NULL;
