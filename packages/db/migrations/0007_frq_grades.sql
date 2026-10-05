CREATE TABLE "frq_grades" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "attempt_id" uuid NOT NULL UNIQUE REFERENCES "attempts"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id"),
  "model" text NOT NULL,
  "criteria" jsonb NOT NULL,
  "total" integer NOT NULL,
  "max" integer NOT NULL,
  "summary" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "frq_grades_user_created_idx" ON "frq_grades" USING btree ("user_id", "created_at");
