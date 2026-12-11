ALTER TABLE mail_jobs DROP CONSTRAINT mail_jobs_link_id_fkey;
ALTER TABLE mail_jobs ADD FOREIGN KEY (link_id) REFERENCES email_links ON DELETE SET NULL;

DROP INDEX mail_jobs_recipient_idx;
CREATE INDEX mail_jobs_recipient_idx ON mail_jobs (recipient, created_at) WHERE kind IN ('confirm', 'manage');
