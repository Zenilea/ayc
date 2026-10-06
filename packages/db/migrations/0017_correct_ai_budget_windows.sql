UPDATE ai_usage_budgets AS budget
   SET window_started_at = grades.first_created_at
  FROM (
    SELECT budget.user_id, min(grade.created_at) AS first_created_at
      FROM ai_usage_budgets AS budget
      JOIN frq_grades AS grade USING (user_id)
     WHERE budget.kind = 'grade'
       AND grade.created_at >= budget.window_started_at - interval '24 hours'
       AND grade.created_at <= budget.window_started_at
     GROUP BY budget.user_id
  ) AS grades
 WHERE budget.user_id = grades.user_id
   AND budget.kind = 'grade';
