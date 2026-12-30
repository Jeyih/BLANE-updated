import { recipeViolations } from './constraint-rules.js';

// Published references follow the same dietary rules as catalogue recipes:
// anything that conflicts, or cannot be fully checked, is not shown.
export function safeRecipeReferences(references, active, definitions) {
  return references.filter(reference => !recipeViolations({
    name: reference.name,
    ingredients: reference.ingredients.map(([name]) => ({ name })),
    steps: reference.preparation.map(desc => ({ title: '', desc })),
    protein: reference.nutrients.protein,
    carbs: reference.nutrients.carbs,
    fats: reference.nutrients.fat,
  }, active, true, definitions).length);
}
