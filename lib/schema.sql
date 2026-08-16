-- XReal Commercial Real Estate App — Supabase Schema
-- Run this in your Supabase SQL editor: https://supabase.com/dashboard > SQL Editor

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";  -- for geo queries (optional)

-- ─── Profiles (extends Supabase auth.users) ────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  avatar      TEXT,
  role        TEXT NOT NULL DEFAULT 'buyer' CHECK (role IN ('buyer', 'agent', 'admin')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO profiles (id, name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ─── Agents ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS agents (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id          UUID REFERENCES profiles(id) ON DELETE SET NULL,
  name             TEXT NOT NULL,
  email            TEXT NOT NULL UNIQUE,
  phone            TEXT NOT NULL,
  avatar           TEXT,
  company          TEXT NOT NULL,
  bio              TEXT,
  license_number   TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Properties ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS properties (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title           TEXT NOT NULL,
  description     TEXT NOT NULL,
  -- NOTE: this file is a stale original scaffold; the live DB's actual type
  -- values (residential-focused) diverge from what's below. See
  -- supabase/migrations/*.sql for the real, tracked evolution of this constraint.
  type            TEXT NOT NULL CHECK (type IN ('apartment', 'house', 'villa', 'land', 'orr_plot', 'commercial')),
  listing_type    TEXT NOT NULL CHECK (listing_type IN ('sale', 'lease')),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'sold', 'leased')),
  featured        BOOLEAN NOT NULL DEFAULT FALSE,
  price           NUMERIC(15,2) NOT NULL,
  price_unit      TEXT NOT NULL DEFAULT 'total' CHECK (price_unit IN ('total', 'sqft', 'month')),
  size            NUMERIC(12,2) NOT NULL,    -- sq ft
  address         TEXT NOT NULL,
  city            TEXT NOT NULL,
  state           TEXT NOT NULL,
  zip             TEXT NOT NULL,
  latitude        DOUBLE PRECISION NOT NULL,
  longitude       DOUBLE PRECISION NOT NULL,
  images          TEXT[] NOT NULL DEFAULT '{}',
  features        TEXT[] NOT NULL DEFAULT '{}',
  parking_spaces  INTEGER,
  year_built      INTEGER,
  zoning          TEXT,
  agent_id        UUID NOT NULL REFERENCES agents(id) ON DELETE RESTRICT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_properties_type        ON properties(type);
CREATE INDEX idx_properties_listing_type ON properties(listing_type);
CREATE INDEX idx_properties_status      ON properties(status);
CREATE INDEX idx_properties_city        ON properties(city);
CREATE INDEX idx_properties_price       ON properties(price);
CREATE INDEX idx_properties_size        ON properties(size);
CREATE INDEX idx_properties_geo         ON properties(latitude, longitude);

-- ─── Saved Properties ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS saved_properties (
  user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  saved_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, property_id)
);

-- ─── Inquiries ─────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inquiries (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  agent_id    UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  message     TEXT NOT NULL,
  phone       TEXT,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'replied', 'closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inquiries_user  ON inquiries(user_id);
CREATE INDEX idx_inquiries_agent ON inquiries(agent_id);

-- ─── Row Level Security ────────────────────────────────────────────────────────
ALTER TABLE profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE agents            ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties        ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_properties  ENABLE ROW LEVEL SECURITY;
ALTER TABLE inquiries         ENABLE ROW LEVEL SECURITY;

-- Profiles: users can read all, update only their own
CREATE POLICY "profiles_select_all" ON profiles FOR SELECT USING (true);
CREATE POLICY "profiles_update_own" ON profiles FOR UPDATE USING (auth.uid() = id);

-- Agents: publicly readable
CREATE POLICY "agents_select_all" ON agents FOR SELECT USING (true);

-- Properties: publicly readable, only agents can insert/update
CREATE POLICY "properties_select_all" ON properties FOR SELECT USING (true);
CREATE POLICY "properties_insert_agent" ON properties FOR INSERT
  WITH CHECK (EXISTS (SELECT 1 FROM agents WHERE user_id = auth.uid()));
CREATE POLICY "properties_update_own_agent" ON properties FOR UPDATE
  USING (agent_id IN (SELECT id FROM agents WHERE user_id = auth.uid()));

-- Saved properties: users manage their own
CREATE POLICY "saved_select_own"  ON saved_properties FOR SELECT  USING (user_id = auth.uid());
CREATE POLICY "saved_insert_own"  ON saved_properties FOR INSERT  WITH CHECK (user_id = auth.uid());
CREATE POLICY "saved_delete_own"  ON saved_properties FOR DELETE  USING (user_id = auth.uid());

-- Inquiries: users see their own, agents see inquiries for their properties
CREATE POLICY "inquiries_select_own" ON inquiries FOR SELECT
  USING (user_id = auth.uid() OR agent_id IN (SELECT id FROM agents WHERE user_id = auth.uid()));
CREATE POLICY "inquiries_insert_auth" ON inquiries FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "inquiries_update_agent" ON inquiries FOR UPDATE
  USING (agent_id IN (SELECT id FROM agents WHERE user_id = auth.uid()));

-- ─── Seed sample data ──────────────────────────────────────────────────────────
-- Insert a sample agent (run after creating an auth user with that email)
-- INSERT INTO agents (name, email, phone, company, license_number)
-- VALUES ('Jane Smith', 'jane@xreal.com', '555-0100', 'XReal Brokerage', 'CA-DRE-12345');
