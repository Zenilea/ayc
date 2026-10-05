CREATE TABLE "mock_exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course" text NOT NULL,
	"length" text NOT NULL,
	"question_ids" jsonb NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deadline_at" timestamp with time zone NOT NULL,
	"submitted_at" timestamp with time zone,
	"correct" integer,
	"total" integer NOT NULL,
	CONSTRAINT "mock_exams_length_check" CHECK ("length" in ('full', 'half'))
);
--> statement-breakpoint
ALTER TABLE "mock_exams" ADD CONSTRAINT "mock_exams_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "mock_exams_user_course_started_idx" ON "mock_exams" USING btree ("user_id", "course", "started_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "mock_exams_one_open_per_course" ON "mock_exams" USING btree ("user_id", "course") WHERE "submitted_at" IS NULL;
