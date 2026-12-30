-- Rewrites seven source lines so the cited sources together cover every ingredient in the dish name.
-- Only the source line changes; the rest of each note is kept. Safe to run again.
BEGIN;
DO $source$
DECLARE done integer;
BEGIN
  UPDATE public.recipe_steps AS s SET description = v.line || ' ' || substr(s.description, strpos(s.description, 'Draft recipe awaiting'))
  FROM (VALUES
    ('rcp-snack-tokwa-sa-luya', 'Similar published recipes: steamed tokwa, DOST-FNRI Menu Guide Calendar 2026; and tofu with ginger, US Department of Veterans Affairs, 2021. The ingredients, amounts and cooking time in BLANE are different.'),
    ('rcp-vegetable-tokwa-luya-sayote-karot', 'Similar published recipes: Sauteed Chayote and Carrot, Low Protein Recipe Book, Newborn Screening Reference Center and PGH Dietary Department; and chayote with tofu and ginger, Flavor and Fortune magazine, 2014. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-adobong-puso-saging-tokwa', 'Similar published dishes: Adobong Puso ng Saging, Agricultural Training Institute, Department of Agriculture; and an adobo with tokwa listed in the DOST-FNRI Menu Guide Calendar 2025. The combined recipe and amounts were written for BLANE.'),
    ('rcp-vegetable-sinigang-tokwa', 'Similar published recipes: Sinigang by DaVita; and tofu sinigang by The Vegan Planet Kitchen, a food website. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-pinakbet-tokwa', 'Similar published recipes: Pinakbet, Hawaii Nutrition Center, University of Hawaii; and tofu pinakbet by Pepper.ph, a food website. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-ginisang-garbanzos-patatas', 'Similar published recipe: a chickpea, potato and tomato stew, University of Maryland Extension. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-ginataang-langka-kadyos', 'Related published dishes: kadyos and langka cooked together in a soup, Slow Food Foundation; and Ginataang Langka and Ginataang Kadyos, listed separately in the DOST-FNRI Menu Guide Calendar 2012. The coconut milk version with both was written for BLANE.')
  ) AS v(recipe_id, line)
  WHERE s.recipe_id = v.recipe_id AND s.step_order = 99 AND strpos(s.description, 'Draft recipe awaiting') > 1;
  GET DIAGNOSTICS done = ROW_COUNT;
  IF done <> 7 THEN RAISE EXCEPTION 'Expected 7 source lines, changed %', done; END IF;
END $source$;
COMMIT;
SELECT recipe_id, left(description, 90) AS note FROM public.recipe_steps WHERE step_order = 99 AND (description LIKE 'Source%:%' OR description LIKE 'Similar published%' OR description LIKE 'Related published dishes:%') ORDER BY 1;
