import { allergyCopy } from './allergy-copy.js';
import { medicalConditionCopy } from './medical-condition-copy.js';
export const normalized = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function asList(value) {
  if (Array.isArray(value)) return value.flatMap(asList);
  if (value && typeof value === 'object') return [value.key || value.label].filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  try { const parsed = JSON.parse(value); if (Array.isArray(parsed)) return parsed.flatMap(asList); } catch {}
  return value.replace(/^\{|\}$/g, '').split(',').map(x => x.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}
const GROUPS = {
  meat: ['beef', 'pork', 'chicken', 'duck', 'quail', 'pugo', 'rabbit', 'venison', 'bacon', 'ham', 'sausage', 'meat', 'liver', 'gizzard', 'gelatin', 'lard'],
  seafood: ['fish', 'milkfish', 'bangus', 'tilapia', 'tuna', 'sardine', 'salmon', 'shrimp', 'prawn', 'crab', 'shellfish', 'clam', 'oyster', 'mussel', 'squid', 'anchovy', 'bagoong', 'patis', 'seafood'],
  egg: ['egg', 'eggs', 'mayonnaise', 'mayonnaise dressing'],
  dairy: ['milk', 'dairy', 'butter', 'cheese', 'cream', 'yogurt', 'yoghurt', 'whey', 'casein', 'margarine'],
  'finned fish': ['fish', 'milkfish', 'bangus', 'tilapia', 'tuna', 'sardine', 'salmon', 'mackerel', 'cod', 'halibut', 'catfish', 'hito', 'galunggong', 'tulingan', 'tamban', 'tawilis', 'tuyo', 'tinapa', 'daing', 'dilis', 'anchovy', 'anchovies', 'bagoong', 'patis'],
  'shellfish only': ['shellfish', 'shrimp', 'prawn', 'crab', 'lobster', 'clam', 'halaan', 'oyster', 'mussel', 'tahong', 'scallop', 'squid', 'pusit', 'octopus', 'alamang'],
  'pork products': ['pork', 'bacon', 'ham', 'sausage', 'hotdog', 'longganisa', 'tocino', 'lard'],
};
// Stored rules often list specific products ("chicken breast", "standard bread").
// These add the plain ingredient names so catalogue foods cannot slip past them.
const BASE_TOKENS = [
  [/\bfish allergy\b/, ['finned fish']],
  [/\bshellfish allergy\b/, ['shellfish only']],
  [/\bchicken\b.*\ballergy\b/, ['chicken', 'sausage', 'hotdog']],
  [/\bbeef allergy\b/, ['beef', 'sausage', 'hotdog', 'dairy']],
  [/\bwheat allergy\b|\bcoeliac\b|\bceliac\b|\bgluten\b/, ['wheat', 'bread', 'pandesal', 'cookies', 'polvoron', 'soy sauce', 'sausage', 'hotdog']],
  [/\bpork cat syndrome\b/, ['pork products']],
  [/\balpha gal\b/, ['pork products', 'beef', 'dairy']],
  [/\bhalal/, ['pork products', 'gelatin']],
  [/\bkosher\b/, ['pork products', 'shellfish only']],
  [/\bibs\b|\blow fodmap\b|\blow fiber\b|\blow residue\b/, ['chickpea', 'garbanzo', 'pigeon pea', 'kadyos']],
];
// Medical rules are stored as general advice ("table salt", "fried foods") that
// catalogue names rarely repeat. These are the matching catalogue foods, based on
// general NIDDK, NHLBI and FDA diet guidance. They are screening rules, not
// prescriptions, and need confirmation by a nutritionist-dietitian.
const CURED = ['bacon', 'ham', 'sausage', 'hotdog', 'longganisa', 'tocino', 'corned beef', 'sweet cured', 'tapa'];
const SALTY = [...CURED, 'salt', 'salted', 'seasoned', 'soy sauce', 'fish sauce', 'oyster sauce', 'oyster paste', 'patis', 'shrimp paste', 'bagoong', 'alamang', 'sardine', 'tomato sauce', 'tuyo', 'daing', 'tinapa'];
const DEEP_FRIED = ['fried', 'fritter', 'banana chips'];
const FATTY = [...DEEP_FRIED, 'bacon', 'sausage', 'hotdog', 'longganisa', 'corned beef', 'liver', 'gizzard', 'coconut milk', 'coconut cream', 'cocomilk', 'butter', 'margarine', 'polvoron', 'lard', 'chicharon', 'liempo'];
const SUGARY = ['sugar', 'sweetn', 'sweetened', 'sweet cured', 'cake', 'suman', 'fritter', 'cookies', 'polvoron', 'puto', 'bibingka', 'candy', 'glutinous rice', 'pan de sal', 'pandesal'];
const ACIDIC = ['tomato', 'calamansi', 'tamarind', 'vinegar', 'chili', 'chocolate', 'tablea', 'coffee'];
const CONDITION_FOODS = [
  [/\bhypertension\b|\blow sodium\b/, SALTY],
  [/\bcardiac\b|\bhigh cholesterol\b/, FATTY],
  [/\bdiabet/, SUGARY],
  [/\bgerd\b|\bacid reflux\b/, [...ACIDIC, ...DEEP_FRIED, 'bacon', 'sausage', 'hotdog', 'corned beef', 'peanut', 'coconut milk', 'coconut cream', 'cocomilk']],
  [/\bkidney stones\b/, [...SALTY, 'peanut', 'taro', 'tablea', 'wheat bran']],
  [/\bgout\b/, [...CURED, 'beef', 'pork', 'liver', 'gizzard', 'duck', 'quail', 'pugo']],
  [/\bhistamine\b/, [...CURED, 'soy sauce', 'fish sauce', 'patis', 'shrimp paste', 'bagoong', 'alamang', 'vinegar', 'sardine']],
  [/\btyramine\b/, [...CURED, 'soy sauce', 'fish sauce', 'patis', 'shrimp paste', 'bagoong', 'alamang']],
  [/\bbland\b/, [...ACIDIC, ...DEEP_FRIED]],
  [/\blow fiber\b|\blow residue\b/, ['peanut', 'corn fried', 'sweet potato']],
  [/\bibs\b|\blow fodmap\b/, ['saba', 'banana chips', 'mango']],
];
// Ready-made foods whose ingredients are not itemised in the catalogue. They stay
// hidden from anyone avoiding a component that common versions may contain.
const PREPARED_FOODS = [
  [/polvoron|3[ -]?in[ -]?1|three in one/i, ['milk']],
  [/bibingka|\bputo\b|cassava cake/i, ['milk', 'egg', 'wheat']],
  [/pan ?de ?sal/i, ['milk', 'egg']],
  [/\bturon\b|, wrapped\b/i, ['wheat', 'egg']],
  [/hotdog|sausage/i, ['milk', 'soy sauce']],
  [/oyster (sauce|paste)/i, ['wheat', 'soy sauce']],
  [/cooking oil/i, ['vegetable oil']],
];
export function conditionFoods(key, definition) {
  const label = normalized(`${key} ${definition.label}`);
  return [...new Set(CONDITION_FOODS.flatMap(([pattern, foods]) => pattern.test(label) ? foods : []))];
}
function words(name, token) {
  const text = ` ${normalized(name)} `;
  const parts = normalized(token).split(' '), last = parts.pop();
  if (!last) return false;
  const forms = new Set([last, last + 's', last + 'es']);
  if (last.endsWith('oes')) forms.add(last.slice(0, -2));
  if (last.endsWith('s') && !last.endsWith('ss')) forms.add(last.slice(0, -1));
  return [...forms].some(word => text.includes(` ${[...parts, word].join(' ')} `));
}
function ingredientText(value) {
  return normalized(value).replace(/\brice well milled\b/g, 'white rice').replace(/\beggs? (chicken|duck|quail)\b/g, 'egg').replace(/\b(chicken|duck|quail) eggs?\b/g, 'egg').replace(/\b(coconut|soy|soya|oat|almond|rice) (milk|cream)\b/g, '$1 beverage').replace(/\bpeanut butter\b/g, 'peanut spread').replace(/\boyster mushroom\b/g, 'mushroom');
}
export function ingredientMatches(name, blocked) {
  const token = normalized(blocked).replace(/^coconut (milk|cream)$/, 'coconut beverage'), text = ingredientText(name);
  const group = GROUPS[token] && token.includes(' ') ? token : /^(meat|meats|poultry)$/.test(token) ? 'meat' : /^(seafood|fish|shellfish)$/.test(token) ? 'seafood' : /^(egg|eggs)$/.test(token) ? 'egg' : /^(dairy|milk|dairy products|milk products)$/.test(token) ? 'dairy' : null;
  return group ? GROUPS[group].some(t => words(text, t)) : words(text, token);
}
export function constraintTokens(key, definition) {
  const label = normalized(`${key} ${definition.label}`);
  const tokens = [...asList(definition.blocked)];
  if (/\bvegan\b/.test(label)) tokens.push('meat', 'seafood', 'egg', 'dairy', 'honey');
  else if (/\bvegetarian\b/.test(label)) tokens.push('meat', 'seafood');
  if (/dairy free|milk allergy|dairy allergy|lactose/.test(label)) tokens.push('dairy');
  if (/egg allergy|allergy egg/.test(label)) tokens.push('egg');
  for (const [pattern, extra] of BASE_TOKENS) if (pattern.test(label)) tokens.push(...extra);
  // Catalogue names cannot establish gluten-free certification for oats.
  if (/celiac|coeliac/.test(label)) tokens.push('oats');
  if (/five pungent roots/.test(label)) tokens.push('meat', 'seafood', 'garlic', 'onion', 'leek', 'chive', 'scallion');
  return [...new Set(tokens)];
}
export function activeConstraintKeys(profile, definitions) {
  return [...asList(profile?.dietary_restrictions), ...asList(profile?.medical_conditions), ...asList(profile?.allergies)].map(v => resolveConstraintKey(v, definitions)).filter((v,i,a) => v && a.indexOf(v) === i);
}
export function unmatchedConstraints(profile, definitions) {
  return [...asList(profile?.dietary_restrictions), ...asList(profile?.medical_conditions), ...asList(profile?.allergies)].filter(v => !resolveConstraintKey(v, definitions));
}
export function resolveConstraintKey(value, definitions) {
  const matches = Object.keys(definitions).filter(key => {
    const option = { key, ...definitions[key] };
    return [key, option.label, allergyCopy(option).label, medicalConditionCopy(option).label]
      .some(label => normalized(label) === normalized(value));
  });
  // Ambiguous matches require review; never guess from a partial name.
  return matches.length === 1 ? matches[0] : null;
}
export function recipeViolations(recipe, active, filterOn = true, definitions = {}) {
  if (!filterOn || !active.length) return [];
  const violations = [];
  for (const key of active) {
    const def = definitions[key];
    if (!def) {
      violations.push({ constraintKey: key, constraintLabel: 'Rules unavailable', severity: 'dietary', icon: '\u26A0', ingredient: key.replace('unmatched:', ''), reason: 'This profile restriction has no loaded rule. Selection is disabled until it can be checked.' });
      continue;
    }
    const tokens = constraintTokens(key, def);
    const add = (ingredient, reason = def.reason || 'Conflicts with your recorded dietary rules.') => {
      if (!violations.some(v => v.constraintKey === key && v.ingredient === ingredient)) violations.push({ constraintKey: key, constraintLabel: def.label || key, severity: def.severity || 'dietary', icon: def.icon || '\u26A0', ingredient, reason });
    };
    const reviewTags = [...asList(recipe.diet_tags), ...asList(recipe.diet)];
    const review = clinicalReviewRequirements([key])[0];
    // Fail closed: a missing review tag is not evidence that a recipe was reviewed.
    if (review && !reviewTags.includes(clinicalApprovalTag(key))) {
      add('Qualified recipe review pending', review.reason);
    }
    const ingredients = recipe.ingredients || [];
    if (!ingredients.length || ingredients.some(i => !normalized(typeof i === 'string' ? i : i.name || i.ingredient_name || i.food_name))) add('Ingredient data incomplete', 'This recipe cannot be checked until its ingredient records are complete.');
    const components = ingredients.map(i => typeof i === 'string' ? i : [i.name, i.ingredient_name, i.food_name].filter(Boolean).join(' '));
    // Titles and preparation steps can expose components absent from catalogue names.
    components.push(recipe.name || '', ...(recipe.steps || []).map(s => `${s.title || ''} ${s.desc || s.description || ''}`));
    for (const name of components) if (tokens.some(t => ingredientMatches(name, t))) add(name);
    // Dish names and ingredients only: steps may say "no salt" or describe stir-frying.
    const foods = conditionFoods(key, def);
    if (foods.length) for (const name of [recipe.name || '', ...components.slice(0, ingredients.length)]) if (foods.some(t => ingredientMatches(name, t))) add(name);
    if (foods.includes('salted') && components.some(name => /\b(?:in|with) salted water\b|\bseason with salt\b/i.test(name))) add('Salt added while cooking');
    for (const [pattern, parts] of PREPARED_FOODS) {
      const part = parts.find(item => tokens.some(t => ingredientMatches(item, t)));
      if (part && pattern.test(components.slice(0, ingredients.length).concat(recipe.name || '').join(', '))) add('Prepared-food composition needs review', `This prepared food may include ${part === 'soy sauce' ? 'soy' : part}. Verify its component ingredients before selecting it.`);
    }
    for (const [macro, flag, threshold] of [['carbs','warnHighCarb','carbThreshold'],['fats','warnHighFat','fatThreshold'],['protein','warnHighProtein','proteinThreshold']]) {
      if (def[flag] && Number.isFinite(Number(def[threshold])) && Number(recipe[macro]) > Number(def[threshold])) add(`Total ${macro} (${recipe[macro]} g)`, `Exceeds the configured ${def[threshold]} g ${macro} threshold.`);
    }
  }
  return violations;
}
// Add this diet tag to a recipe only after a qualified professional has reviewed
// it for the named condition and that review is on record.
export const clinicalApprovalTag = key => `clinical_reviewed:${key}`;
const CLINICAL_REVIEW_REQUIREMENTS = {
  phenylketonuria_pku: {
    label: 'PKU',
    reason: 'Phenylalanine amounts per portion and the prescribed allowance have not been validated. This research recipe is excluded until a qualified dietitian reviews them.',
  },
  chronic_kidney_disease_ckd_renal_diet: {
    label: 'Kidney disease (CKD)',
    reason: 'Potassium, phosphorus, sodium and individual protein or fluid limits have not been validated. This research recipe is excluded until a qualified dietitian reviews them.',
  },
  dysphagia_diet_pureed_thickened_liquids: {
    label: 'Swallowing difficulties',
    reason: 'The prescribed food texture and liquid thickness have not been assessed. This research recipe is excluded until a qualified clinician reviews them.',
  },
};
export function clinicalReviewRequirements(active = []) {
  return [...new Set(active)].flatMap(key => CLINICAL_REVIEW_REQUIREMENTS[key] ? [{ key, ...CLINICAL_REVIEW_REQUIREMENTS[key] }] : []);
}
export function recipeEligible(recipe, profile, definitions, ready = true) {
  return Boolean(recipe && profile && ready && !unmatchedConstraints(profile, definitions).length && recipeViolations(recipe, activeConstraintKeys(profile, definitions), true, definitions).length === 0);
}
