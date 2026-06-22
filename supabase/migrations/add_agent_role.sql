-- Run this in Supabase SQL editor
-- Adds 'agent' as a valid role in the profiles table

-- If you have a check constraint on profiles.role, update it:
-- ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
-- ALTER TABLE profiles ADD CONSTRAINT profiles_role_check
--   CHECK (role IN ('admin', 'employee', 'agent', 'user'));

-- Allow agents to read their own properties (RLS)
-- Agents log in via the admin panel, so they use the authenticated role.
-- The filter is applied in code (user_id = agent's id), but if you want
-- RLS to enforce it too, add this policy:

-- Allow agents to select only their own properties
CREATE POLICY IF NOT EXISTS "agents_own_properties_select"
  ON properties FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'employee')
    )
  );

-- Allow agents to insert properties tagged with their own user_id
CREATE POLICY IF NOT EXISTS "agents_own_properties_insert"
  ON properties FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'employee')
    )
  );

-- Allow agents to update only their own properties
CREATE POLICY IF NOT EXISTS "agents_own_properties_update"
  ON properties FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role IN ('admin', 'employee')
    )
  );
