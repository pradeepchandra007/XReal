-- WhatsApp "register interest" clicks are recorded as inquiries so agents see
-- them alongside calls, but with their own type.
--
-- Deliberately not folded into 'message': a click means the chat was opened,
-- not that anything was sent. Counting those as real inquiries would inflate
-- the numbers agents work from.
alter table public.inquiries
  drop constraint if exists inquiries_type_check;

alter table public.inquiries
  add constraint inquiries_type_check
  check (type in ('message', 'call', 'whatsapp'));
