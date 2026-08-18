-- Per-image focal points, for Facebook-cover-style framing.
--
-- Listing photos are displayed with object-fit: cover in fixed-ratio frames,
-- so the browser centre-crops them. That routinely cuts the head off a
-- building or centres on a blank wall. This stores where the interesting part
-- of each photo is, so every surface crops to the same chosen point.
--
-- Shape: { "<image url>": "50% 30%", ... }
--
-- Keyed by URL rather than array index on purpose — reordering images (which
-- the "set as cover" button does) would silently reassign positions if we
-- keyed by index. URLs are unique per upload, so they survive reordering,
-- and entries for deleted images are simply never read.
--
-- Absent key = "50% 50%", so existing listings need no backfill.
alter table public.properties
  add column if not exists image_positions jsonb not null default '{}'::jsonb;

comment on column public.properties.image_positions is
  'Map of image URL to a CSS object-position value, e.g. {"https://…/a.webp": "50% 30%"}. Missing entries default to centre.';
