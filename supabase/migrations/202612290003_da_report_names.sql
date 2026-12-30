-- Match both the older and the current commodity names in DA weekly reports.
-- White onion uses the listed imported price only when no local price is reported.
begin;
update public.price_reference_data as p
set data = jsonb_set(p.data, '{pattern}', to_jsonb(v.new_pattern)), updated_at = now()
from (values
('Bangus', '^Bangus, Medium\b', '^(?:Bangus, Medium|Milkfish \(Bangus\) Medium)\b'),
('Galunggong', '^Galunggong, Local\b', '^(?:Galunggong|Roundscad \(Galunggong\)), Local\b'),
('Whole chicken', '^Whole Chicken, Local\b', '^Whole Chicken, (?:Local|Unbranded)\b'),
('Pork belly', '^Pork Belly.*Local\b', '^(?:Pork Belly.*|Belly \(Liempo\), )Local\b'),
('Pork shoulder', '^Pork Picnic Shoulder.*Local\b', '^(?:Pork Picnic Shoulder.*|Picnic Shoulder \(Kasim\), )Local\b'),
('Ampalaya', '^Ampalaya\b', '^(?:Ampalaya\b|Bitter Gourd \(Ampalaya\))'),
('White onion', '^White Onion, Local\b', '^White Onion, (?:Local|Imported)\b')
) as v(entry_key, old_pattern, new_pattern)
where p.catalogue = 'da_catalog' and p.entry_key = v.entry_key and p.data->>'pattern' = v.old_pattern;
-- Pinakbet na may Tokwa now uses the shared Ampalaya entry; its separate entry is left unused.
insert into public.price_reference_data (catalogue, entry_key, data) values
('price_alias', 'bitter melon ampalaya', '{"target":"ampalaya"}'::jsonb)
on conflict (catalogue, entry_key) do nothing;
commit;
