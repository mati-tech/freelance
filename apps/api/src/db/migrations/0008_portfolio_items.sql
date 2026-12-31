-- T-12: freelancer portfolio entries with owner-managed, public-read visibility.
BEGIN;

CREATE TABLE portfolio_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title varchar(100) NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 100),
  description varchar(1200) NOT NULL DEFAULT '' CHECK (length(description) <= 1200),
  project_url varchar(500),
  sort_order smallint NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (project_url IS NULL OR project_url ~ '^https://[^[:space:]]+$')
);

CREATE INDEX portfolio_items_profile_order_idx
  ON portfolio_items (profile_id, sort_order, created_at DESC);

ALTER TABLE portfolio_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY portfolio_items_read_public_or_owner ON portfolio_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = profile_id
        AND (
          (p.visibility = 'public' AND p.kind IN ('freelancer', 'both'))
          OR p.user_id = app_current_user_id()
        )
    )
  );
CREATE POLICY portfolio_items_insert_owner ON portfolio_items FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = profile_id AND p.user_id = app_current_user_id()
        AND p.kind IN ('freelancer', 'both')
    )
  );
CREATE POLICY portfolio_items_update_owner ON portfolio_items FOR UPDATE
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = profile_id AND p.user_id = app_current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM profiles p WHERE p.id = profile_id AND p.user_id = app_current_user_id()));
CREATE POLICY portfolio_items_delete_owner ON portfolio_items FOR DELETE
  USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = profile_id AND p.user_id = app_current_user_id()));

COMMENT ON TABLE portfolio_items IS
  'Freelancer portfolio project summaries. Publicly readable only for public freelancer profiles; mutations are owner-only.';
COMMIT;
