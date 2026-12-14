ALTER TABLE publishers
  ADD COLUMN manual_publications integer NOT NULL DEFAULT 0 CHECK (manual_publications >= 0),
  ADD COLUMN verification text NOT NULL DEFAULT 'unverified'
    CHECK (verification IN ('unverified', 'verified', 'revoked'));

WITH approvals AS (
  SELECT e.publisher_id, count(*) AS total
  FROM events e JOIN applications a ON a.id = e.id AND a.event_id = e.id
  JOIN moderation_decisions d ON d.application_id = a.id
  WHERE d.outcome = 'published' AND d.actor = 'local-admin'
  GROUP BY e.publisher_id
)
UPDATE publishers p SET manual_publications = approvals.total,
  verification = CASE WHEN approvals.total >= 5 THEN 'verified' ELSE 'unverified' END
FROM approvals WHERE p.id = approvals.publisher_id;
