CREATE TABLE "review_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"course" text NOT NULL,
	"topic_id" text NOT NULL,
	"question_id" text NOT NULL,
	"state" text DEFAULT 'new' NOT NULL,
	"stability" double precision DEFAULT 1 NOT NULL,
	"difficulty" double precision DEFAULT 5 NOT NULL,
	"reps" integer DEFAULT 0 NOT NULL,
	"lapses" integer DEFAULT 0 NOT NULL,
	"due_at" timestamp with time zone,
	"last_reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_cards_state_check" CHECK ("state" in ('new', 'learning', 'review', 'relearning')),
	CONSTRAINT "review_cards_difficulty_check" CHECK ("difficulty" >= 1 AND "difficulty" <= 10),
	CONSTRAINT "review_cards_stability_check" CHECK ("stability" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "review_cards_user_question_unique" ON "review_cards" USING btree ("user_id", "question_id");
--> statement-breakpoint
CREATE INDEX "review_cards_due_idx" ON "review_cards" USING btree ("user_id", "due_at");