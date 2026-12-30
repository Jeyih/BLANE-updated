-- Adds a published-source line to the note of Tokwa sa Luya na may Sayote at Karot.
-- Safe to run again: a note that already has the line is left unchanged.
BEGIN;
DO $source$
DECLARE done integer;
BEGIN
  UPDATE public.recipe_steps SET description = 'Similar published recipe for the vegetables only: Sauteed Chayote and Carrot, Low Protein Recipe Book, Newborn Screening Reference Center and PGH Dietary Department. The ingredients and amounts in BLANE are different. ' || description
  WHERE recipe_id = 'rcp-vegetable-tokwa-luya-sayote-karot' AND step_order = 99 AND description NOT LIKE 'Similar published recipe%';
  SELECT count(*) INTO done FROM public.recipe_steps WHERE recipe_id = 'rcp-vegetable-tokwa-luya-sayote-karot' AND step_order = 99 AND description LIKE 'Similar published recipe%';
  IF done <> 1 THEN RAISE EXCEPTION 'Expected 1 source line, found %', done; END IF;
END $source$;
COMMIT;
SELECT recipe_id, left(description, 90) AS note FROM public.recipe_steps WHERE recipe_id = 'rcp-vegetable-tokwa-luya-sayote-karot' AND step_order = 99;
