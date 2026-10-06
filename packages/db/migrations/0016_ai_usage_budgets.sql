CREATE TABLE ai_usage_budgets (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('grade', 'tutor')),
  window_started_at timestamptz NOT NULL,
  used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
  PRIMARY KEY (user_id, kind)
);

--> statement-breakpoint

INSERT INTO ai_usage_budgets (user_id, kind, window_started_at, used)
SELECT user_id, 'grade', min(created_at), count(*)::integer
  FROM frq_grades
 WHERE created_at >= now() - interval '24 hours'
 GROUP BY user_id;
