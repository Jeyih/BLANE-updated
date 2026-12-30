-- Adds published-source lines to the notes of the last four drafted dishes.
-- Safe to run again: notes that already have a line are left unchanged.
BEGIN;
DO $source$
DECLARE done integer;
BEGIN
  UPDATE public.recipe_steps AS s SET description = v.line || ' ' || s.description
  FROM (VALUES
    ('rcp-vegetable-pinakbet-tokwa', 'Similar published recipe: Pinakbet, Hawaii Nutrition Center, University of Hawaii. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-ginisang-garbanzos-patatas', 'Similar published recipe: Chickpea and Kale Stew, University of Maryland Extension. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-adobong-puso-saging-tokwa', 'Similar published recipe: Adobong Puso ng Saging, Agricultural Training Institute, Department of Agriculture. The ingredients and amounts in BLANE are different.'),
    ('rcp-vegetable-ginataang-langka-kadyos', 'Related published dishes: Ginataang Langka and Ginataang Kadyos, listed as two separate dishes in the DOST-FNRI Menu Guide Calendar 2012. The combined recipe and amounts were written for BLANE.')
  ) AS v(recipe_id, line)
  WHERE s.recipe_id = v.recipe_id AND s.step_order = 99 AND s.description LIKE 'Draft recipe%';
  SELECT count(*) INTO done FROM public.recipe_steps WHERE step_order = 99 AND (description LIKE 'Source%:%' OR description LIKE 'Similar published recipe%' OR description LIKE 'Related published dishes:%');
  IF done <> 14 THEN RAISE EXCEPTION 'Expected 14 source lines, found %', done; END IF;
END $source$;
COMMIT;
SELECT recipe_id, left(description, 90) AS note FROM public.recipe_steps WHERE step_order = 99 AND (description LIKE 'Source%:%' OR description LIKE 'Similar published recipe%' OR description LIKE 'Related published dishes:%') ORDER BY 1;
