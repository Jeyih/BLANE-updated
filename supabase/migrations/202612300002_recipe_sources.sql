-- Adds a published-source line to the note of nine recipes and sets the potato boiling time to the source's 20 minutes.
-- Source lines name no extra foods, because the allergy and condition rules read step text.
-- Safe to run again: notes that already have a source line are left unchanged.
BEGIN;
DO $sources$
DECLARE done integer;
BEGIN
  UPDATE public.recipe_steps AS s SET description = v.line || ' ' || s.description
  FROM (VALUES
    ('rcp-snack-hinog-na-papaya', 'Source: served ripe and plain in the DOST-FNRI Menu Guide Calendars 2024, 2025 and 2026. The portion was set for BLANE.'),
    ('rcp-snack-nilagang-kamote', 'Source: served boiled as a snack in the DOST-FNRI Menu Guide Calendars 2024, 2025 and 2026. The portion and cooking time were set for BLANE.'),
    ('rcp-snack-nilagang-saba', 'Source: served boiled in the DOST-FNRI Menu Guide Calendar 2024. The portion and cooking time were set for BLANE.'),
    ('rcp-snack-nilagang-patatas', 'Source for the boiling method: Academy of Nutrition and Dietetics, Cooking for Beginners: Potatoes, 2012. The gram portion was set for BLANE.'),
    ('rcp-snack-nilagang-kalabasa', 'Source for the steaming method: Utah State University Extension, Winter Squash guide, 2022. The portion and cooking time were set for BLANE.'),
    ('rcp-snack-tokwa-sa-luya', 'Similar published recipe: steamed tokwa in the DOST-FNRI Menu Guide Calendar 2026. The ingredients, amounts and cooking time in BLANE are different.'),
    ('rcp-vegetable-pancit-bihon-gulay-tokwa', 'Similar published recipe: Vegetable Pancit with Tofu by Sharon Palmer, registered dietitian, 2024. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-sinigang-tokwa', 'Similar published recipe: Sinigang by DaVita. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-ginataang-munggo-kalabasa', 'Similar published recipe: munggo and kalabasa in the National Nutrition Council Menu Guide Calendar for Kids 2020. The ingredients and amounts in BLANE are different.')
  ) AS v(recipe_id, line)
  WHERE s.recipe_id = v.recipe_id AND s.step_order = 99 AND s.description NOT LIKE '%Source%:%' AND s.description NOT LIKE 'Similar published recipe:%';

  UPDATE public.recipe_steps SET description = 'Wash and peel the potatoes, then cut into chunks. Cover with water and bring to a boil. Lower the heat and simmer for 20 minutes or until a fork goes in easily.'
  WHERE recipe_id = 'rcp-snack-nilagang-patatas' AND step_order = 1;

  SELECT count(*) INTO done FROM public.recipe_steps WHERE step_order = 99 AND (description LIKE 'Source%:%' OR description LIKE 'Similar published recipe:%');
  IF done <> 9 THEN RAISE EXCEPTION 'Expected 9 source lines, found %', done; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.recipe_steps WHERE recipe_id = 'rcp-snack-nilagang-patatas' AND step_order = 1 AND description LIKE '%20 minutes%') THEN RAISE EXCEPTION 'Potato time was not updated'; END IF;
END $sources$;
COMMIT;
SELECT recipe_id, left(description, 70) AS note FROM public.recipe_steps WHERE step_order = 99 AND (description LIKE 'Source%:%' OR description LIKE 'Similar published recipe:%') ORDER BY 1;
