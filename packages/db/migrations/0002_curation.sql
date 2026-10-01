CREATE TABLE "curation_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course" text NOT NULL,
	"topic_id" text NOT NULL,
	"kind" text DEFAULT 'video' NOT NULL,
	"payload" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	CONSTRAINT "curation_queue_kind_check" CHECK ("kind" in ('video')),
	CONSTRAINT "curation_queue_status_check" CHECK ("status" in ('pending', 'approved', 'rejected'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "curation_queue_course_topic_kind_youtube_unique" ON "curation_queue" USING btree ("course", "topic_id", "kind", ("payload"->>'youtubeId'));
--> statement-breakpoint
CREATE INDEX "curation_queue_status_course_idx" ON "curation_queue" USING btree ("status", "course");
--> statement-breakpoint
CREATE TABLE "content_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course" text NOT NULL,
	"topic_id" text NOT NULL,
	"question_id" text,
	"youtube_id" text,
	"reason" text NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "content_flags_unresolved_video_idx" ON "content_flags" USING btree ("course", "topic_id", "youtube_id", "resolved_at");
