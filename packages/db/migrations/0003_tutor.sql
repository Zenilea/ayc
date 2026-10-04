CREATE TABLE "tutor_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course" text NOT NULL,
	"topic_id" text NOT NULL,
	"mode" text DEFAULT 'explain' NOT NULL,
	"title" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_threads_mode_check" CHECK ("mode" in ('explain', 'quiz', 'walkthrough', 'check_frq', 'teach_back'))
);
--> statement-breakpoint
CREATE INDEX "tutor_threads_user_updated_idx" ON "tutor_threads" USING btree ("user_id", "updated_at" DESC);
--> statement-breakpoint
CREATE TABLE "tutor_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"tool_calls" jsonb,
	"tool_results" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_messages_role_check" CHECK ("role" in ('user', 'assistant', 'tool')),
	CONSTRAINT "tutor_messages_thread_fk" FOREIGN KEY ("thread_id") REFERENCES "tutor_threads" ("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX "tutor_messages_thread_created_idx" ON "tutor_messages" USING btree ("thread_id", "created_at");
--> statement-breakpoint
CREATE TABLE "misconceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course" text NOT NULL,
	"topic_id" text NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "misconceptions_user_topic_idx" ON "misconceptions" USING btree ("user_id", "course", "topic_id");