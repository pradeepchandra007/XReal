-- Add BHK and property condition columns to properties table
ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS bhk TEXT,
  ADD COLUMN IF NOT EXISTS property_condition TEXT DEFAULT 'new';

COMMENT ON COLUMN properties.bhk IS '1 BHK, 2 BHK, 3 BHK, 4 BHK, 4+ BHK, Studio — null for land';
COMMENT ON COLUMN properties.property_condition IS 'new or resale';
