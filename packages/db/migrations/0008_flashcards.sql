CREATE TABLE "flashcard_progress" (
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "course" text NOT NULL,
  "card_id" text NOT NULL,
  "box" smallint DEFAULT 1 NOT NULL,
  "due_at" timestamptz NOT NULL,
  "reviewed_at" timestamptz NOT NULL,
  "lapses" integer DEFAULT 0 NOT NULL,
  CONSTRAINT "flashcard_progress_box_check" CHECK ("box" BETWEEN 1 AND 5),
  CONSTRAINT "flashcard_progress_user_id_course_card_id_pk" PRIMARY KEY("user_id", "course", "card_id")
);
--> statement-breakpoint
CREATE INDEX "flashcard_progress_user_course_due_idx" ON "flashcard_progress" USING btree ("user_id", "course", "due_at");
