import GroceryItems from '../components/GroceryItems';
import { singleDishRecipeRows, singleDishIngredientRows, singleDishStepRows } from '../lib/single-dish-catalogue.js';
import { COMPLETED_MEALS_KEY, getMealCompletionKey, readCompletionRecords, migrateWeekCompletions } from '../lib/meal-completion.js';
import { philippineClock, weekStartKey, slotOptimizationKey } from '../lib/meal-calendar.js';
import { WEEK_PLANS_KEY, SLOT_OPTIMIZATIONS_KEY, normalizeWeek, newSlotId, readWeekPlan, writeWeekPlan, readSlotOptimizations } from '../lib/week-plans.js';
import { replaceGrocerySources, groceryRows, groceryCost, groceryText } from '../lib/meal-groceries.js';
import useMealClock from '../hooks/useMealClock';
import { assessPlanDay } from '../lib/plan-assessment.js';
import { assignBudgetRecipe } from '../lib/budget-meal-selection.js';
import { createRecipeOrder, groupMealChoices, mealChoicePriceText } from '../lib/meal-choice-groups.js';
import { generateMealPlan, emptyMealPlan, canPlanRecipe, isUnfilledPlan } from '../lib/plan-generation.js';
import { appliedMeal } from '../lib/portions.js';
import { subscribeAccountStorage, localMealStorage as localStorage, sessionMealStorage as sessionStorage, readStoredJson } from '../lib/account-storage.js';
import React from 'react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import Navbar from '../components/Navbar';
import ProfileRequired from '../components/ProfileRequired';
import { isProfileComplete, personalizedCalorieTarget } from '../lib/profile-readiness';
import MealPlanTour from '../components/MealPlanTour';
import WhyButton from '../components/WhyButton';
import { MEAL_REVIEWS_KEY, mealReviewKey, readMealReview, aiReviewBlocksMeal } from '../lib/meal-review';
import PortionOptimizerPanel, { OptimizeButton } from '../components/PortionOptimizerPanel';
import { scoreRecipe } from '../lib/seasonal';
import { SeasonBadge, IngSeasonTag, SeasonalAltBanner } from '../components/SeasonalBadges';
import {
  loadConstraintDefinitions,
  getActiveConstraints,
  getUnmatchedConstraints,
  checkRecipeViolations,
} from '../lib/constraints';
import {
  applyDynamicRecipePrices,
  formatSourcePrice,
  formatEstimatedPrice,
  pricingLabel,
} from '../lib/pricing';
import { isBudgetPriced, isAffordableMeal, isReviewEstimate, mealBudget, cheapestPlannedDay, recipePriceGaps } from '../lib/meal-budget';
import { selectCatalogueRecipe } from '../lib/meal-suggestions';
import PriceEstimateNotice from '../components/PriceEstimateNotice';
import ClinicalReviewNotice from '../components/ClinicalReviewNotice';
import { useIngredientPrices } from '../context/PriceContext';
import { ViolationBadge, ViolationDetail } from '../components/ConstraintWarnings';
import '../styles/mealplan.css';
import '../styles/priceopt.css';
import '../styles/constraints.css';
const SLOT_PRESETS = [
  { type: 'Breakfast', icon: '\u{1F305}', time: '7:00 AM' },
  { type: 'Brunch', icon: '\u{1F373}', time: '10:00 AM' },
  { type: 'Lunch', icon: '\u2600\uFE0F', time: '12:00 PM' },
  { type: 'Snack', icon: '\u{1F34E}', time: '3:00 PM' },
  { type: 'Dinner', icon: '\u{1F319}', time: '6:30 PM' },
  { type: 'Custom', icon: '\u270F\uFE0F', time: 'Your own' },
];
function getCalorieGoal(profile) {
  return personalizedCalorieTarget(profile);
}
function getIngredientQuantityLabel(ingredient, optimizedQuantity) {
  const hasQuantity = ingredient.quantity != null && ingredient.quantity !== '';
  if (!hasQuantity) return '\u2014';
  const quantity =
    optimizedQuantity != null && optimizedQuantity !== '' ? optimizedQuantity : ingredient.quantity;
  return String(quantity);
}
function MealPlan() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [planBudget, setPlanBudget] = useState(200);
  const [savedRecipes, setRecipes] = useState([]);
  const { records: priceRecords, referenceData } = useIngredientPrices();
  const recipes = useMemo(
    () => applyDynamicRecipePrices(savedRecipes, priceRecords, referenceData || {}),
    [savedRecipes, priceRecords, referenceData],
  );
  const [loadingRecipes, setLoadingRecipes] = useState(true);
  const [constraintDefinitions, setConstraintDefinitions] = useState({});
  const [constraintsReady, setConstraintsReady] = useState(false);
  const now = useMealClock();
  const anchorWeek = weekStartKey(now);
  const [planView, setPlanView] = useState(() => ({ offset: 0, anchor: anchorWeek, week: anchorWeek, days: readWeekPlan(localStorage, anchorWeek) || {} }));
  const currentWeekOffset = planView.offset;
  const selectedWeek = planView.week;
  const daySlots = planView.days;
  const [selectedDayIndex, setSelectedDay] = useState(philippineClock(now).dayIndex);
  function setDaySlots(update) {
    setPlanView(previous => ({ ...previous, days: normalizeWeek(typeof update === 'function' ? update(previous.days) : update) }));
  }
  function setWeekOffset(update) {
    setPlanView(previous => {
      const offset = typeof update === 'function' ? update(previous.offset) : update;
      const week = weekStartKey(new Date(), offset);
      return { offset, anchor: weekStartKey(), week, days: readWeekPlan(localStorage, week) || {} };
    });
  }
  useEffect(() => {
    setPlanView(previous => {
      if (previous.anchor === anchorWeek) return previous;
      const week = weekStartKey(now, previous.offset);
      return { ...previous, anchor: anchorWeek, week, days: readWeekPlan(localStorage, week, now) || {} };
    });
  }, [anchorWeek]);
  const [completedMeals, setCompletedMeals] = useState(() => migrateWeekCompletions(readCompletionRecords(localStorage), selectedWeek, daySlots));
  useEffect(() => {
    setCompletedMeals(previous => migrateWeekCompletions(previous, selectedWeek, daySlots));
  }, [selectedWeek, daySlots]);
  const [groceryList, setGroceryList] = useState(() => readStoredJson(sessionStorage, sessionStorage.getItem('blane_grocery_v2') !== null ? 'blane_grocery_v2' : 'blane_grocery', []));
  const groupedGroceryList = useMemo(() => groceryRows(groceryList.map(item => ({ ...item,
    recipeName: item.recipeName || recipes.find(recipe => recipe.id === item.mealId)?.name,
  }))), [groceryList, recipes]);
  const groceryPricing = useMemo(() => groceryCost(groceryList, priceRecords, referenceData || {}), [groceryList, priceRecords, referenceData]);
  const [openOptimizerId, setOpenOptimizerId] = useState(null);
  const [appliedOptimizations, setAppliedOptimizations] = useState(() => readSlotOptimizations(sessionStorage, weekStartKey(), readWeekPlan(localStorage) || {}));
  useEffect(() => {
    const hydrate = () => {
      setCompletedMeals(readCompletionRecords(localStorage));
      setGroceryList(readStoredJson(sessionStorage, 'blane_grocery_v2', []));
      setAppliedOptimizations(readStoredJson(sessionStorage, SLOT_OPTIMIZATIONS_KEY, {}));
    };
    window.addEventListener('blane-account-meals-hydrated', hydrate);
    return () => window.removeEventListener('blane-account-meals-hydrated', hydrate);
  }, []);
  useEffect(() => { sessionStorage.setItem(SLOT_OPTIMIZATIONS_KEY, JSON.stringify(appliedOptimizations)); }, [appliedOptimizations]);
  useEffect(() => { setOpenOptimizerId(null); }, [selectedWeek, selectedDayIndex]);
  const [addSlotOpen, setAddSlotOpen] = useState(false);
  const [slotTypeChoice, setSlotTypeChoice] = useState(null);
  const [customSlotName, setCustomSlotName] = useState('');
  const [selectedRecipeForAdd, setSelectedRecipeForAdd] = useState('');
  const [swapTarget, setSwapTarget] = useState(null);
  const [swapChoice, setSwapChoice] = useState(null);
  const [swapSearch, setSwapSearch] = useState('');
  const swapSearchInput = useRef(null);
  const [swapOrder, setSwapOrder] = useState({});
  const [completionTarget, setCompletionTarget] = useState(null);
  useEffect(() => {
    if (!user?.id) return;
    loadProfile();
    if (recipes.length === 0) loadRecipes();
    loadConstraintDefinitions().then((definitions) => {
      if (definitions) { setConstraintDefinitions(definitions); setConstraintsReady(true); }
    });
  }, [user?.id]);
  useEffect(() => {
    if (!user?.id) return;
    setTourOpen(globalThis.localStorage.getItem(`blane_mealplan_tour_completed_${user.id}`) !== 'true');
  }, [user?.id]);
  useEffect(() => {
    localStorage.setItem('blane_meal_plan_day', String(selectedDayIndex));
    localStorage.setItem('blane_meal_plan_week', selectedWeek);
    window.dispatchEvent(new Event('blane-meal-plan-updated'));
  }, [selectedDayIndex, selectedWeek]);
  useEffect(() => {
    sessionStorage.setItem('blane_grocery_v2', JSON.stringify(groceryList));
  }, [groceryList]);
  useEffect(() => {
    localStorage.setItem(COMPLETED_MEALS_KEY, JSON.stringify(completedMeals));
  }, [completedMeals]);
  async function loadProfile() {
    if (!user) return;
    setProfileLoading(true);
    setProfileError(false);
    try {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
      if (error) throw error;
      setProfile(data || {});
    } catch { setProfileError(true); }
    finally { setProfileLoading(false); }
  }
  async function loadRecipes() {
    setLoadingRecipes(true);
    const { data: recipesData, error: recipesErr } = await supabase
      .from('recipes')
      .select('*')
      .order('name');
    if (recipesErr) {
      console.error('Failed to load recipes:', recipesErr.message);
      setRecipes([]);
      setLoadingRecipes(false);
      return;
    }
    const { data: ingData } = await supabase
      .from('recipe_ingredients')
      .select('*')
      .order('sort_order');
    const linkedFctIds = [...new Set((ingData || []).map((ing) => ing.fct_id).filter(Boolean))];
    let nutrientByFctId = {};
    if (linkedFctIds.length > 0) {
      const { data: nutrientRows, error: nutrientError } = await supabase
        .from('fnri_food_composition')
        .select('fct_id, energy_kcal, protein_g, total_fat_g, available_carbohydrate_g')
        .in('fct_id', linkedFctIds);
      if (!nutrientError && nutrientRows) {
        nutrientByFctId = Object.fromEntries(nutrientRows.map((row) => [row.fct_id, row]));
      }
    }
    const ingByRecipe = {};
    singleDishIngredientRows(ingData).forEach((ing) => {
      if (!ingByRecipe[ing.recipe_id]) ingByRecipe[ing.recipe_id] = [];
      const quantity = ing.quantity ?? '';
      ingByRecipe[ing.recipe_id].push({
        id: ing.id,
        name: ing.name || ing.ingredient_name || ing.food_name,
        fct_id: ing.fct_id,
        ingredient_name: ing.ingredient_name,
        food_name: ing.food_name,
        qty: quantity,
        quantity,
        grams: ing.grams,
        calories: nutrientByFctId[ing.fct_id]
          ? Math.round(
              ((Number(nutrientByFctId[ing.fct_id].energy_kcal) || 0) * (Number(ing.grams) || 0)) /
                100,
            )
          : null,
        status: ing.status || 'avail',
      });
    });
    // Steps can name components missing from ingredient rows, such as powdered milk.
    const { data: stepData, error: stepError } = await supabase.from('recipe_steps').select('*').order('step_order');
    if (stepError) console.error('Failed to load recipe steps:', stepError.message);
    const stepsByRecipe = {};
    singleDishStepRows(stepData || []).forEach((step) => {
      (stepsByRecipe[step.recipe_id] ||= []).push({ title: step.title, desc: step.description });
    });
    const formatted = singleDishRecipeRows(recipesData).map((r) => {
      const servings = Number(r.servings) || 1;
      const recipeIngredients = (ingByRecipe[r.id] || []).map((ing) => {
        const nutrient = nutrientByFctId[ing.fct_id];
        const servingFactor = (Number(ing.grams) || 0) / (100 * servings);
        return {
          ...ing,
          protein: nutrient?.protein_g == null ? null : Number(nutrient.protein_g) * servingFactor,
          carbs:
            nutrient?.available_carbohydrate_g == null
              ? null
              : Number(nutrient.available_carbohydrate_g) * servingFactor,
          fats: nutrient?.total_fat_g == null ? null : Number(nutrient.total_fat_g) * servingFactor,
        };
      });
      return {
        id: r.id,
        emoji: r.emoji || '\u{1F372}',
        name: r.name,
        type: r.type,
        is_dessert: r.is_dessert === true,
        diet: r.diet_tags || [],
        goal: r.goal_tags || [],
        difficulty: r.difficulty || 'medium',
        cookTime: r.cook_time_min || 20,
        prep: `${r.cook_time_min || 20} min`,
        servings: r.servings || 1,
        kcal: r.kcal || 0,
        cost: r.cost || 0,
        protein: r.protein_g || 0,
        carbs: r.carbs_g || 0,
        fats: r.fats_g || 0,
        // Without steps a recipe cannot be fully checked, so treat it as incomplete.
        ingredients: stepError ? [] : recipeIngredients,
        steps: stepsByRecipe[r.id] || [],
      };
    });
    setRecipes(formatted);
    setLoadingRecipes(false);
  }
  useEffect(() => {
    if (Object.keys(daySlots).length) writeWeekPlan(localStorage, selectedWeek, daySlots);
  }, [selectedWeek, daySlots]);
  useEffect(() => {
    const sync = event => {
      if (event?.key && !localStorage.matches(event.key, WEEK_PLANS_KEY) && !localStorage.matches(event.key, 'blane_meal_plan')) return;
      setPlanView(previous => {
        const days = readWeekPlan(localStorage, previous.week);
        return !days || JSON.stringify(days) === JSON.stringify(previous.days) ? previous : { ...previous, days };
      });
    };
    window.addEventListener('storage', sync);
    window.addEventListener('blane-meal-plan-updated', sync);
    return () => { window.removeEventListener('storage', sync); window.removeEventListener('blane-meal-plan-updated', sync); };
  }, []);
  function getMeal(id) {
    if (!id) return null;
    return recipes.find((m) => m.id === id || String(m.id) === String(id)) || null;
  }
  // Saved meals that now conflict stay in the plan but are hidden until replaced.
  const hiddenMealIds = useMemo(() => {
    const active = profile ? getActiveConstraints(profile, constraintDefinitions) : [];
    return new Set(recipes.filter(r => checkRecipeViolations(r, active, true, constraintDefinitions).length).map(r => String(r.id)));
  }, [recipes, profile, constraintDefinitions]);
  const isHiddenMeal = (id) => hiddenMealIds.has(String(id));
  const getVisibleMeal = (id) => (isHiddenMeal(id) ? null : getMeal(id));
  const [reviewRevision, setReviewRevision] = useState(0);
  useEffect(() => subscribeAccountStorage(event => {
    if (event.key === MEAL_REVIEWS_KEY) setReviewRevision(value => value + 1);
  }), []);
  const eligibleRecipes = useMemo(
    () => recipes.filter(r => canPlanRecipe(r, profile, constraintDefinitions, constraintsReady)),
    [recipes, profile, constraintDefinitions, constraintsReady, reviewRevision],
  );
  useEffect(() => {
    if (!profile || !constraintsReady || loadingRecipes) return;
    const unfilled = isUnfilledPlan(daySlots);
    if (Object.keys(daySlots).length && !unfilled) return;
    const generated = isProfileComplete(profile) ? generateMealPlan(recipes, profile, constraintDefinitions, { ready: constraintsReady, calorieTarget: getCalorieGoal(profile), dailyBudget: planBudget, slotsByDay: unfilled ? daySlots : null }) : {};
    // Keep an unfilled week as it is when there is still nothing suitable to add.
    if (unfilled && (!Object.keys(generated).length || isUnfilledPlan(generated))) return;
    setDaySlots(Object.keys(generated).length ? generated : emptyMealPlan());
  }, [profile, constraintsReady, loadingRecipes, recipes, constraintDefinitions, selectedWeek, daySlots]);
  function regeneratePlan() {
    if (!isProfileComplete(profile)) return;
    if (eligibleRecipes.length === 0) { alert('No recipes can be selected with the available dietary rules and ingredient data.'); return; }
    const newSlots = generateMealPlan(recipes, profile, constraintDefinitions, { ready: constraintsReady, random: true, calorieTarget: getCalorieGoal(profile), dailyBudget: planBudget, slotsByDay: daySlots });
    setDaySlots(normalizeWeek(newSlots, true));
  }
  const slots = daySlots[selectedDayIndex] || [];
  const activeConstraints = getActiveConstraints(profile, constraintDefinitions);
  const today = new Date(philippineClock(now).dateKey + 'T12:00:00');
  const base = new Date(selectedWeek + 'T12:00:00');
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const weekEnd = new Date(base);
  weekEnd.setDate(base.getDate() + 6);
  const weekLabel =
    months[base.getMonth()] +
    ' ' +
    base.getDate() +
    ' \u2013 ' +
    months[weekEnd.getMonth()] +
    ' ' +
    weekEnd.getDate() +
    ', ' +
    weekEnd.getFullYear();
  const selectedDate = new Date(base);
  selectedDate.setDate(base.getDate() + ((selectedDayIndex + 6) % 7));
  const getDisplayedMeal = (id, slot, day = selectedDayIndex) => appliedMeal(getVisibleMeal(id), appliedOptimizations[slotOptimizationKey(selectedWeek, day, slot)]);
  function exportWeekPlan() {
    const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const lines = ['=== BLANE WEEKLY MEAL PLAN ===', `Week of ${weekLabel}`, '', 'Prices are estimates in Philippine pesos. Actual store totals may vary.', ''];
    [1, 2, 3, 4, 5, 6, 0].forEach((dayIndex, index) => {
      lines.push(`--- ${dayNames[index]} ---`);
      const planned = daySlots[dayIndex] || [];
      if (!planned.length) lines.push('  No meals planned.');
      planned.forEach(slot => {
        const meal = getDisplayedMeal(slot.mealId, slot, dayIndex);
        lines.push(meal
          ? `  [${slot.type} - ${slot.time || 'Meal'}] ${meal.name} (${meal.kcal} kcal, ${meal.protein}g P, ${formatEstimatedPrice(meal.cost)} · ${pricingLabel(meal)})`
          : `  [${slot.type}] No meal assigned`);
      });
      lines.push('');
    });
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    const date = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
    link.download = `BLANE_MealPlan_${date}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const totalKcal = slots.reduce((s, slot) => s + (getDisplayedMeal(slot.mealId, slot)?.kcal || 0), 0);
  const totalCost = Math.round(slots.reduce((s, slot) => s + (getDisplayedMeal(slot.mealId, slot)?.cost || 0), 0));
  const missingCosts = slots.some(
    (slot) => !getDisplayedMeal(slot.mealId, slot) || getDisplayedMeal(slot.mealId, slot).priceIncomplete,
  );
  const totalProtein = Math.round(
    slots.reduce((s, slot) => s + (getDisplayedMeal(slot.mealId, slot)?.protein || 0), 0),
  );
  const calGoal = getCalorieGoal(profile);
  const dayAssessment = assessPlanDay(slots, slot => getDisplayedMeal(slot.mealId, slot), calGoal, planBudget);
  const weekAssessments = [1, 2, 3, 4, 5, 6, 0].map(day => ({ day, ...assessPlanDay(daySlots[day] || [], slot => getDisplayedMeal(slot.mealId, slot, day), calGoal, planBudget) }));
  const dayPct = calGoal ? Math.min(Math.round((totalKcal / calGoal) * 100), 100) : 0;
  function removeSlot(idx) {
    setDaySlots((prev) => {
      const next = { ...prev };
      next[selectedDayIndex] = [...(next[selectedDayIndex] || [])];
      next[selectedDayIndex].splice(idx, 1);
      return next;
    });
  }
  function confirmAddSlot() {
    if (!slotTypeChoice) {
      alert('Please select a meal type.');
      return;
    }
    if (selectedRecipeForAdd && !canPlanRecipe(getMeal(selectedRecipeForAdd), profile, constraintDefinitions, constraintsReady)) { alert('This recipe cannot be checked against your dietary profile.'); return; }
    let type = slotTypeChoice;
    let time = SLOT_PRESETS.find((p) => p.type === type)?.time || '12:00 PM';
    if (type === 'Custom') {
      if (!customSlotName.trim()) {
        alert('Please enter a custom slot name.');
        return;
      }
      type = customSlotName.trim();
      time = 'Your own';
    }
    setDaySlots((prev) => {
      const next = { ...prev };
      next[selectedDayIndex] = [
        ...(next[selectedDayIndex] || []),
        { id: newSlotId(), type, time, mealId: selectedRecipeForAdd || null },
      ];
      return next;
    });
    setAddSlotOpen(false);
    setSlotTypeChoice(null);
    setCustomSlotName('');
    setSelectedRecipeForAdd('');
  }
  function openSwap(mealOrSlot, slotIdx) {
    setSwapTarget({ meal: mealOrSlot, slotIdx, type: slots[slotIdx]?.type || mealOrSlot.type || 'Meal' });
    setSwapOrder(createRecipeOrder(eligibleRecipes));
    setSwapChoice(null);
    setSwapSearch('');
  }
  function confirmSwap() {
    if (!swapChoice) {
      alert('Please select a recipe.');
      return;
    }
    if (!canPlanRecipe(getMeal(swapChoice), profile, constraintDefinitions, constraintsReady)) { alert('This recipe conflicts with your profile or cannot be fully checked.'); return; }
    setDaySlots((prev) => {
      const next = { ...prev };
      const arr = [...(next[selectedDayIndex] || [])];
      arr[swapTarget.slotIdx] = { ...arr[swapTarget.slotIdx], mealId: swapChoice };
      next[selectedDayIndex] = arr;
      return next;
    });
    setSwapTarget(null);
  }
  function confirmMealCompletion() {
    if (!completionTarget) return;
    setCompletedMeals((previous) => {
      const next = { ...previous };
      if (completionTarget.action === 'undo') delete next[completionTarget.key];
      else next[completionTarget.key] = true;
      return next;
    });
    setCompletionTarget(null);
  }
  function useBudgetRecipe(recipeId) {
    const recipe = getMeal(recipeId);
    if (!recipe || !canPlanRecipe(recipe, profile, constraintDefinitions, constraintsReady)) {
      throw new Error('This recipe conflicts with your profile or cannot be fully checked.');
    }
    const result = assignBudgetRecipe(slots, recipe, newSlotId);
    if (result.changed) setDaySlots(previous => ({ ...previous, [selectedDayIndex]: result.slots }));
    return `${recipe.name} ${result.changed ? 'added to' : 'is already in'} ${selectedDate.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })} ${recipe.type.toLowerCase()}.`;
  }
  function grocerySource(slot) {
    const meal = getDisplayedMeal(slot.mealId, slot);
    return meal ? { key: slotOptimizationKey(selectedWeek, selectedDayIndex, slot), label: selectedDate.toLocaleDateString('en-CA') + ' ' + slot.type, meal, baseMeal: getMeal(slot.mealId) } : null;
  }
  function addMealToGrocery(slot) {
    const source = grocerySource(slot);
    if (source) setGroceryList(previous => replaceGrocerySources(previous, [source]));
  }
  function addAllTodayToGrocery() {
    const sources = slots.map(grocerySource).filter(Boolean);
    setGroceryList(previous => replaceGrocerySources(previous, sources));
  }
  function toggleGroceryChecked(row) {
    const indices = new Set(row.indices);
    setGroceryList(previous => previous.map((item, index) => indices.has(index) ? { ...item, checked: !row.checked } : item));
  }
  function removeGroceryItem(indices) {
    const removed = new Set(indices);
    setGroceryList(previous => previous.filter((_, index) => !removed.has(index)));
  }
  function closeTour() {
    if (user?.id) {
      globalThis.localStorage.setItem(`blane_mealplan_tour_completed_${user.id}`, 'true');
    }
    setTourOpen(false);
  }
  const availableRecipesForAdd = slotTypeChoice
    ? eligibleRecipes.filter(
        (r) =>
          r.type === slotTypeChoice || slotTypeChoice === 'Custom' || slotTypeChoice === 'Brunch',
      )
    : eligibleRecipes;
  const filteredSwapRecipes = eligibleRecipes.filter((recipe) => {
    if (swapTarget?.meal?.id && recipe.id === swapTarget.meal.id) return false;
    const query = swapSearch.trim().toLowerCase();
    if (!query) return true;
    return [
      recipe.name,
      recipe.type,
      ...(recipe.ingredients || []).map((ingredient) => ingredient.name),
    ].some((value) => value?.toLowerCase().includes(query));
  });
  const swapMealBudget = mealBudget(planBudget, slots);
  const swapGroups = groupMealChoices(filteredSwapRecipes, {
    mealType: swapTarget?.type || 'Meal', budget: swapMealBudget, order: swapOrder,
  });
  if (profileLoading || profileError) {
    return React.createElement(React.Fragment, null,
      React.createElement(Navbar, null),
      React.createElement(ProfileRequired, { loading: profileLoading, error: profileError, onRetry: loadProfile }));
  }
  return React.createElement(
    React.Fragment,
    null,
    React.createElement(Navbar, null),
    React.createElement(MealPlanTour, { isOpen: tourOpen, onClose: closeTour }),
    React.createElement(
      'main',
      { className: 'mp-main' },
      React.createElement(
        'div',
        { className: 'mp-content' },
        React.createElement(
          'div',
          { className: 'mp-page-header', 'data-mealplan-tour': 'header' },
          React.createElement(
            'div',
            null,
            React.createElement('h1', { className: 'mp-page-title' }, 'Meal Plan'),
          ),
          React.createElement(
            'div',
            { className: 'mp-header-actions' },
            React.createElement(
              'button',
              { className: 'mp-tour-trigger', type: 'button', onClick: () => setTourOpen(true) },
              React.createElement('span', { 'aria-hidden': 'true' }, '\u24D8'),
              ' Take a tour',
            ),
            React.createElement(
              'button',
              { className: 'mp-btn mp-btn-outline', type: 'button', onClick: exportWeekPlan, disabled: loadingRecipes || !profile },
              'Export Week',
            ),
            isProfileComplete(profile)
              ? React.createElement('button', { className: 'mp-btn mp-btn-primary', onClick: regeneratePlan }, 'Regenerate Plan')
              : React.createElement(Link, { to: '/profile', className: 'mp-btn mp-btn-primary' }, 'Update profile for planning'),
          ),
        ),
        React.createElement(
          'div',
          { className: 'week-nav', 'data-mealplan-tour': 'week' },
          React.createElement(
            'button',
            { className: 'week-arrow', onClick: () => setWeekOffset((o) => o - 1) },
            '\u2039',
          ),
          React.createElement('span', { className: 'week-label' }, weekLabel),
          React.createElement(
            'div',
            { className: 'week-days' },
            Array.from({ length: 7 }, (_, i) => {
              const d = new Date(base);
              d.setDate(base.getDate() + i);
              const jsDay = d.getDay();
              const isToday = d.toDateString() === today.toDateString();
              const isActive = jsDay === selectedDayIndex;
              const dayMeals = daySlots[jsDay] || [];
              const hasMeals = dayMeals.some((s) => s.mealId);
              const hasCompletedMeals = dayMeals.some(
                (slot, slotIdx) => completedMeals[getMealCompletionKey(d, slot, slotIdx)],
              );
              return React.createElement(
                'button',
                {
                  key: i,
                  className:
                    'week-day-btn' +
                    (isActive ? ' active' : '') +
                    (isToday ? ' today' : '') +
                    (hasMeals ? ' has-meals' : '') +
                    (hasCompletedMeals ? ' has-completed' : ''),
                  onClick: () => setSelectedDay(jsDay),
                },
                React.createElement('span', { className: 'day-name' }, days[i]),
                React.createElement('span', { className: 'day-num' }, d.getDate()),
                React.createElement('span', { className: 'day-dot' }),
              );
            }),
          ),
          React.createElement(
            'button',
            { className: 'week-arrow', onClick: () => setWeekOffset((o) => o + 1) },
            '\u203A',
          ),
        ),
        React.createElement(
          'div',
          { className: 'day-view' },
          React.createElement(
            'div',
            { className: 'meal-slots-col' },
            React.createElement(
              'div',
              { className: 'day-summary-bar', 'data-mealplan-tour': 'summary' },
              React.createElement(
                'div',
                { className: 'day-summary-item' },
                React.createElement('span', { className: 'day-summary-label' }, 'Calories'),
                React.createElement(
                  'span',
                  { className: 'day-summary-value green' },
                  totalKcal,
                  ' ',
                  React.createElement(
                    'small',
                    { style: { fontSize: 13, color: '#4d6e5a', fontWeight: 400 } },
                    calGoal ? `/ ${calGoal} kcal` : 'kcal · Profile needed for target',
                  ),
                ),
              ),
              React.createElement('div', { className: 'day-summary-divider' }),
              React.createElement(
                'div',
                { className: 'day-summary-item' },
                React.createElement('span', { className: 'day-summary-label' }, 'Protein'),
                React.createElement(
                  'span',
                  { className: 'day-summary-value' },
                  totalProtein,
                  React.createElement(
                    'small',
                    { style: { fontSize: 12, color: '#4d6e5a', fontWeight: 400 } },
                    'g',
                  ),
                ),
              ),
              React.createElement('div', { className: 'day-summary-divider' }),
              React.createElement(
                'div',
                { className: 'day-summary-item' },
                React.createElement('span', { className: 'day-summary-label' }, 'Est. Cost'),
                React.createElement(
                  'span',
                  { className: 'day-summary-value yellow' },
                  '\u20B1',
                  totalCost,
                ),
              ),
              React.createElement('div', { className: 'day-summary-divider' }),
              React.createElement(
                'div',
                { className: 'day-cal-bar-wrap' },
                React.createElement(
                  'div',
                  { className: 'day-cal-bar-label' },
                  React.createElement('span', null, 'Progress'),
                  React.createElement('span', null, calGoal ? `${dayPct}%` : 'Profile needed'),
                ),
                React.createElement(
                  'div',
                  { className: 'day-cal-bar-bg' },
                  React.createElement('div', {
                    className: 'day-cal-bar-fill',
                    style: { width: dayPct + '%' },
                  }),
                ),
              ),
            ),
            React.createElement('section', { className: 'plan-check', 'aria-label': 'Plan target checks' },
              React.createElement('strong', null, 'Daily plan check'),
              React.createElement('p', null, `Budget: ₱${planBudget} · Calorie range: ${calGoal ? `${Math.round(calGoal * 0.9)}–${Math.round(calGoal * 1.1)} kcal` : 'not personalized'}. The 10% range is a planning guide.`),
              dayAssessment.issues.length ? React.createElement('ul', null, dayAssessment.issues.map(issue => React.createElement('li', { key: issue }, issue))) : React.createElement('p', null, 'This day meets the checked calorie and budget targets.'),
              React.createElement('details', null, React.createElement('summary', null, 'Review all seven days'),
                React.createElement('ul', null, weekAssessments.map(result => React.createElement('li', { key: result.day }, `${days[(result.day + 6) % 7]}: ${result.issues.join(' ') || 'Checked targets met.'}`)))),
              React.createElement('p', null, 'Generation aims for these targets using eligible recipes. Review unmet targets and adjust meals or portions. These checks do not certify medical suitability.')),
            React.createElement(
              'div',
              { className: 'meal-slots-list', 'data-mealplan-tour': 'meal-slots' },
              loadingRecipes
                ? React.createElement(
                    'div',
                    { className: 'empty-slot' },
                    'Loading recipes from database\u2026',
                  )
                : slots.length === 0
                  ? React.createElement(
                      'div',
                      { className: 'empty-slot' },
                      React.createElement(
                        'span',
                        { className: 'empty-slot-icon' },
                        '\u{1F37D}\uFE0F',
                      ),
                      'No meals planned yet. Add a slot below!',
                    )
                  : slots.map((slot, idx) =>
                      React.createElement(SlotCard, {
                        key: slotOptimizationKey(selectedWeek, selectedDayIndex, slot),
                        optimizationKey: slotOptimizationKey(selectedWeek, selectedDayIndex, slot),
                        slot,
                        idx,
                        completed: Boolean(
                          completedMeals[getMealCompletionKey(selectedDate, slot, idx)],
                        ),
                        onToggleComplete: () => {
                          const key = getMealCompletionKey(selectedDate, slot, idx);
                          setCompletionTarget({
                            key,
                            action: completedMeals[key] ? 'undo' : 'complete',
                            mealName: getMeal(slot.mealId)?.name || slot.type,
                          });
                        },
                        profile,
                        appliedOptimization: appliedOptimizations[slotOptimizationKey(selectedWeek, selectedDayIndex, slot)],
                        onPortionApplied: (mealId, result) =>
                          setAppliedOptimizations((prev) => ({
                            ...prev,
                            [slotOptimizationKey(selectedWeek, selectedDayIndex, slot)]: {
                              scaleFactor: result.scaleFactor,
                              ingredients: result.ingredients,
                              optimizedKcal: result.optimizedKcal,
                            },
                          })),
                        onOriginalMeal: (mealId) =>
                          setAppliedOptimizations((prev) => {
                            const next = { ...prev };
                            delete next[slotOptimizationKey(selectedWeek, selectedDayIndex, slot)];
                            return next;
                          }),
                        activeConstraints,
                        constraintDefinitions,
                        getMeal: getVisibleMeal,
                        hiddenMeal: isHiddenMeal(slot.mealId),
                        checksReady: constraintsReady,
                        totalMealsToday: slots.length,
                        groceryList,
                        openOptimizerId,
                        onSetOpenOptimizer: setOpenOptimizerId,
                        onRemove: () => removeSlot(idx),
                        onSwap: openSwap,
                        onAddGrocery: () => addMealToGrocery(slot),
                      }),
                    ),
            ),
            React.createElement(
              'button',
              {
                className: 'add-slot-btn',
                'data-mealplan-tour': 'add-slot',
                onClick: () => setAddSlotOpen(true),
              },
              React.createElement(
                'svg',
                {
                  width: '16',
                  height: '16',
                  viewBox: '0 0 24 24',
                  fill: 'none',
                  stroke: 'currentColor',
                  strokeWidth: '2.5',
                  strokeLinecap: 'round',
                },
                React.createElement('line', { x1: '12', y1: '5', x2: '12', y2: '19' }),
                React.createElement('line', { x1: '5', y1: '12', x2: '19', y2: '12' }),
              ),
              'Add meal slot',
            ),
            React.createElement(PriceOptimizerPanel, { meals: eligibleRecipes, profile, slots, onBudgetChange: setPlanBudget,
              onUseExistingRecipe: useBudgetRecipe, selectionKey: `${selectedWeek}:${selectedDayIndex}` }),
          ),
          React.createElement(
            'div',
            { className: 'grocery-panel', 'data-mealplan-tour': 'grocery-list' },
            React.createElement(
              'div',
              { className: 'grocery-panel-header' },
              React.createElement(
                'div',
                { className: 'grocery-panel-title-row' },
                React.createElement('div', { className: 'grocery-panel-icon' }, '\u{1F6D2}'),
                React.createElement('span', { className: 'grocery-panel-title' }, 'Grocery List'),
                React.createElement(
                  'span',
                  { className: 'grocery-count-badge' },
                  groupedGroceryList.length,
                ),
              ),
              React.createElement(
                'button',
                { className: 'grocery-clear-btn', onClick: () => setGroceryList([]) },
                'Clear all',
              ),
            ),
            React.createElement(
              'div',
              { style: { marginBottom: 12 } },
              React.createElement(
                'button',
                {
                  className: 'mp-btn mp-btn-outline',
                  style: {
                    width: '100%',
                    justifyContent: 'center',
                    fontSize: 13,
                    padding: '8px 12px',
                  },
                  onClick: addAllTodayToGrocery,
                },
                "+ Add all today's meals to list",
              ),
            ),
            React.createElement(GroceryItems, { items: groceryList, rows: groupedGroceryList, recipes, onToggle: toggleGroceryChecked, onRemove: removeGroceryItem }),
            React.createElement(
              'div',
              { className: 'grocery-cost-total' },
              React.createElement(
                'span',
                { className: 'grocery-cost-label' },
                groceryPricing.incomplete ? 'Grocery subtotal · needs verification' : 'Estimated grocery total',
              ),
              React.createElement(
                'span',
                { className: 'grocery-cost-value' },
                groceryList.length ? formatEstimatedPrice(groceryPricing.cost) : 'No grocery items',
              ),
            ),
            React.createElement(
              'button',
              {
                className: 'mp-btn mp-btn-primary',
                style: { width: '100%', justifyContent: 'center' },
                onClick: () => {
                  if (groceryList.length === 0) {
                    alert('Grocery list is empty.');
                    return;
                  }
                  const text = groceryText(groceryList, recipes);
                  const blob = new Blob(
                    [
                      `BLANE GROCERY LIST

${text}`,
                    ],
                    { type: 'text/plain' },
                  );
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'BLANE_Grocery_List.txt';
                  a.click();
                  URL.revokeObjectURL(url);
                },
              },
              'Download List',
            ),
          ),
        ),
      ),
    ),
    addSlotOpen &&
      React.createElement(
        'div',
        {
          className: 'slot-modal-overlay active',
          onClick: (e) => {
            if (e.target === e.currentTarget) setAddSlotOpen(false);
          },
        },
        React.createElement(
          'div',
          { className: 'slot-modal', style: { maxWidth: 440 } },
          React.createElement(
            'button',
            { className: 'slot-modal-close', onClick: () => setAddSlotOpen(false) },
            '\u2715',
          ),
          React.createElement('div', { className: 'slot-modal-title' }, 'Add Meal Slot'),
          React.createElement(
            'div',
            { className: 'slot-type-grid' },
            SLOT_PRESETS.map((p) =>
              React.createElement(
                'div',
                {
                  key: p.type,
                  className: 'slot-type-option' + (slotTypeChoice === p.type ? ' selected' : ''),
                  onClick: () => setSlotTypeChoice(p.type),
                },
                React.createElement('span', { className: 'slot-type-option-icon' }, p.icon),
                React.createElement('span', { className: 'slot-type-option-label' }, p.type),
                React.createElement('span', { className: 'slot-type-option-time' }, p.time),
              ),
            ),
          ),
          slotTypeChoice === 'Custom' &&
            React.createElement(
              'div',
              { className: 'slot-custom-input-wrap show' },
              React.createElement('label', { className: 'form-label' }, 'Custom slot name'),
              React.createElement('input', {
                className: 'form-input',
                value: customSlotName,
                onChange: (e) => setCustomSlotName(e.target.value),
                placeholder: 'e.g. Pre-workout, Late night...',
              }),
            ),
          slotTypeChoice &&
            React.createElement(
              'div',
              { style: { marginTop: 14, marginBottom: 14 } },
              React.createElement(
                'label',
                {
                  className: 'form-label',
                  style: { fontSize: 12, color: '#8aab96', marginBottom: 6, display: 'block' },
                },
                'Assign Recipe (Optional)',
              ),
              React.createElement(
                'select',
                {
                  className: 'form-input',
                  style: {
                    width: '100%',
                    background: '#111f16',
                    color: '#e8f5ee',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid rgba(45, 220, 122, 0.2)',
                  },
                  value: selectedRecipeForAdd,
                  onChange: (e) => setSelectedRecipeForAdd(e.target.value),
                },
                React.createElement('option', { value: '' }, '-- Choose a recipe from database --'),
                (availableRecipesForAdd.length > 0 ? availableRecipesForAdd : recipes).map((r) =>
                  React.createElement(
                    'option',
                    { key: r.id, value: r.id },
                    r.emoji,
                    ' ',
                    r.name,
                    ' (',
                    r.kcal,
                    ' kcal \xB7 ',
                    formatEstimatedPrice(r.cost),
                    ')',
                  ),
                ),
              ),
            ),
          React.createElement(
            'button',
            {
              className: 'mp-btn mp-btn-primary',
              style: { width: '100%', justifyContent: 'center', marginTop: 8 },
              onClick: confirmAddSlot,
            },
            'Add Slot',
          ),
        ),
      ),
    swapTarget &&
      React.createElement(
        'div',
        {
          className: 'swap-modal-overlay active',
          onClick: (e) => {
            if (e.target === e.currentTarget) setSwapTarget(null);
          },
        },
        React.createElement(
          'div',
          { className: 'swap-modal', style: { maxWidth: 520 } },
          React.createElement(
            'button',
            { className: 'swap-close', type: 'button', 'aria-label': 'Close recipe picker', onClick: () => setSwapTarget(null) },
            '\u2715',
          ),
          React.createElement('div', { className: 'swap-modal-label' }, 'Choose Recipe'),
          React.createElement(
            'div',
            { className: 'swap-modal-title' },
            swapTarget.meal?.name
              ? `Swapping: ${swapTarget.meal.name}`
              : `Select recipe for ${swapTarget.meal?.type || 'slot'}`,
          ),
          React.createElement('p', { className: 'swap-picker-context' }, `${swapTarget.type} · ${selectedDate.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}. Matching meals appear first; other meal types are alternatives. Dietary checks apply to every option.`),
          React.createElement(
            'div',
            { className: 'swap-search-wrap' },
            React.createElement(
              'span',
              { className: 'swap-search-icon', 'aria-hidden': 'true' },
              '\u{1F50D}',
            ),
            React.createElement('input', {
              ref: swapSearchInput,
              className: 'swap-search-input',
              type: 'search',
              'aria-label': 'Search recipes',
              placeholder: 'Search by recipe, meal type, or ingredient...',
              value: swapSearch,
              onChange: (event) => setSwapSearch(event.target.value),
            }),
            swapSearch && React.createElement('button', {
              className: 'swap-search-clear', type: 'button', 'aria-label': 'Clear recipe search',
              onClick: () => { setSwapSearch(''); swapSearchInput.current?.focus(); },
            }, React.createElement('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': 'true' },
              React.createElement('path', { d: 'M6 6l12 12M18 6L6 18' }))),
          ),
          React.createElement(
            'div',
            { className: 'swap-options', style: { maxHeight: 360, overflowY: 'auto' } },
            filteredSwapRecipes.length > 0
              ? swapGroups.map(group => React.createElement('section', { key: group.key, className: 'swap-recipe-group', 'aria-label': group.title },
                  React.createElement('h3', { className: 'swap-group-heading' }, group.title, ` (${group.recipes.length})`),
                  group.recipes.length ? group.recipes.map((alt) =>
                  React.createElement(
                    'div',
                    {
                      key: alt.id,
                      className: 'swap-option-card' + (swapChoice === alt.id ? ' selected' : ''),
                      onClick: () => setSwapChoice(alt.id),
                      style: {
                        cursor: 'pointer',
                        padding: 12,
                        borderRadius: 12,
                        marginBottom: 8,
                        background: swapChoice === alt.id ? 'rgba(45, 220, 122, 0.12)' : '#111f16',
                        border:
                          swapChoice === alt.id
                            ? '1px solid #2ddc7a'
                            : '1px solid rgba(45, 220, 122, 0.1)',
                      },
                    },
                    React.createElement(
                      'div',
                      { style: { display: 'flex', alignItems: 'center', gap: 12 } },
                      React.createElement(
                        'div',
                        { className: 'swap-option-emoji', style: { fontSize: 24 } },
                        alt.emoji,
                      ),
                      React.createElement(
                        'div',
                        { className: 'swap-option-info', style: { flex: 1 } },
                        React.createElement(
                          'div',
                          {
                            className: 'swap-option-name',
                            style: { fontWeight: 600, color: '#e8f5ee' },
                          },
                          alt.name,
                        ),
                        React.createElement(
                          'div',
                          {
                            className: 'swap-option-meta',
                            style: { fontSize: 12, color: '#8aab96' },
                          },
                          React.createElement('span', null, alt.type),
                          ' \xA0\xB7\xA0 ',
                          React.createElement('span', null, alt.kcal, ' kcal'),
                          ' \xA0\xB7\xA0 ',
                          alt.protein,
                          'g protein \xA0\xB7\xA0 ',
                          alt.prep,
                          React.createElement('div', { className: 'swap-price-fit' }, mealChoicePriceText(alt, swapMealBudget).detail),
                        ),
                      ),
                      React.createElement(
                        'div',
                        {
                          className: 'swap-option-cost',
                          style: { color: '#fbbf24', fontWeight: 600 },
                        },
                        mealChoicePriceText(alt, swapMealBudget).amount,
                      ),
                    ),
                  ),
                ) : React.createElement('p', { className: 'swap-empty-state' }, `No matching ${swapTarget.type.toLowerCase()} recipes. Review the alternatives below or change your search.`)))
              : React.createElement(
                  'p',
                  { className: 'swap-empty-state', role: 'status' },
                  'No recipes match your search.',
                ),
          ),
          React.createElement(
            'button',
            {
              className: 'mp-btn mp-btn-primary swap-confirm-btn',
              style: { width: '100%', justifyContent: 'center', marginTop: 12 },
              onClick: confirmSwap,
            },
            'Confirm Selection',
          ),
        ),
      ),
    completionTarget &&
      React.createElement(
        'div',
        {
          className: 'completion-modal-overlay',
          onClick: (event) => {
            if (event.target === event.currentTarget) setCompletionTarget(null);
          },
        },
        React.createElement(
          'div',
          {
            className: 'completion-modal',
            role: 'dialog',
            'aria-modal': 'true',
            'aria-labelledby': 'completion-modal-title',
          },
          React.createElement(
            'div',
            { className: 'completion-modal-icon', 'aria-hidden': 'true' },
            React.createElement(
              'svg',
              {
                viewBox: '0 0 24 24',
                fill: 'none',
                stroke: 'currentColor',
                strokeWidth: '2.5',
                strokeLinecap: 'round',
                strokeLinejoin: 'round',
              },
              React.createElement('path', { d: 'M5 12l4 4L19 6' }),
            ),
          ),
          React.createElement(
            'div',
            { className: 'completion-modal-title', id: 'completion-modal-title' },
            completionTarget.action === 'undo' ? 'Undo finished meal?' : 'Mark meal as finished?',
          ),
          React.createElement(
            'p',
            { className: 'completion-modal-copy' },
            completionTarget.action === 'undo'
              ? 'Remove the finished status from'
              : 'Did you finish eating',
            ' ',
            React.createElement('strong', null, completionTarget.mealName),
            '?',
          ),
          React.createElement(
            'div',
            { className: 'completion-modal-actions' },
            React.createElement(
              'button',
              {
                className: 'mp-btn mp-btn-outline',
                type: 'button',
                onClick: () => setCompletionTarget(null),
              },
              'Cancel',
            ),
            React.createElement(
              'button',
              {
                className: 'mp-btn mp-btn-primary',
                type: 'button',
                onClick: confirmMealCompletion,
              },
              completionTarget.action === 'undo' ? 'Yes, undo' : 'Yes, I finished',
            ),
          ),
        ),
      ),
  );
}
function PriceOptimizerPanel({ meals = [], profile, slots = [], onBudgetChange, onUseExistingRecipe, selectionKey }) {
  const { records: priceRecords, referenceData } = useIngredientPrices();
  const [includeEstimates, setIncludeEstimates] = useState(false);
  const priceFitsMode = meal => includeEstimates ? isReviewEstimate(meal) : isBudgetPriced(meal);
  const affordableForMode = (meal, budget) => Number.isFinite(budget) && budget >= 0 && priceFitsMode(meal) && meal.cost <= budget;
  const [dailyBudget, setDailyBudget] = useState('200');
  const [budgetError, setBudgetError] = useState('');
  const [appliedBudget, setAppliedBudget] = useState(200);
  const budgetPending = !dailyBudget.trim() || !Number.isFinite(Number(dailyBudget)) || Number(dailyBudget) !== appliedBudget;
  const [sortMode, setSortMode] = useState('cost');
  const [filterOver, setFilterOver] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [suggestionType, setSuggestionType] = useState('Lunch');
  const [suggestion, setSuggestion] = useState(null);
  const [suggestionLoading, setSuggestionLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState('');
  const [suggestionNotice, setSuggestionNotice] = useState('');
  const suggestionRequest = useRef(0);
  const previousSuggestions = useRef(new Map());
  const useExistingRecipeRef = useRef(onUseExistingRecipe);
  useExistingRecipeRef.current = onUseExistingRecipe;
  useEffect(() => {
    suggestionRequest.current += 1;
    setSuggestion(null);
    setSuggestionNotice('');
    setSuggestionError('');
    setSuggestionLoading(false);
    return () => {
      suggestionRequest.current += 1;
    };
  }, [profile, appliedBudget, suggestionType, slots.length, includeEstimates, selectionKey]);
  const liveSuggestion = useMemo(
    () =>
      suggestion
        ? applyDynamicRecipePrices([suggestion], priceRecords, referenceData || {})[0]
        : null,
    [suggestion, priceRecords, referenceData],
  );
  const perMeal = mealBudget(appliedBudget, slots);
  const cheapestResult = cheapestPlannedDay(meals, slots, { includeEstimates });
  useEffect(() => { onBudgetChange?.(appliedBudget); }, [appliedBudget, onBudgetChange]);
  const sortedMeals = useMemo(() => {
    const list = [...meals];
    if (sortMode === 'cost') {
      return list.sort(
        (a, b) => (priceFitsMode(a) ? a.cost : Infinity) - (priceFitsMode(b) ? b.cost : Infinity),
      );
    }
    return list.sort(
      (a, b) =>
        (priceFitsMode(b) && b.cost > 0 ? b.kcal / b.cost : 0) -
        (priceFitsMode(a) && a.cost > 0 ? a.kcal / a.cost : 0),
    );
  }, [sortMode, meals, includeEstimates]);
  const visibleMeals = filterOver
    ? sortedMeals.filter((meal) => affordableForMode(meal, perMeal))
    : sortedMeals;
  const mealGroups = [...new Set(['Breakfast', 'Lunch', 'Dinner', 'Snack', ...sortedMeals.map(meal => meal.type || 'Other')])]
    .map(type => ({ type, meals: visibleMeals.filter(meal => (meal.type || 'Other') === type) }));
  const affordableCount = sortedMeals.filter((meal) => affordableForMode(meal, perMeal)).length;
  const alternativeTypes = [...new Set(sortedMeals.filter(meal => affordableForMode(meal, perMeal)).map(meal => meal.type))]
    .filter(type => ['Breakfast', 'Lunch', 'Dinner', 'Snack'].includes(type));
  const hasExistingType = sortedMeals.some(meal => meal.type === suggestionType && affordableForMode(meal, perMeal));
  const unverifiedCount = sortedMeals.filter((meal) => !priceFitsMode(meal)).length;
  const cheapestDay = cheapestResult.cost;
  const dayCostDisplay = cheapestDay ?? cheapestResult.subtotal;
  const incompleteDay = cheapestDay === null;
  async function suggestMeal({ applyToPlan = false } = {}) {
    if (budgetPending) { setSuggestionError('Click Apply Budget before suggesting a meal.'); return; }
    if (perMeal === null) { setSuggestionError('Add a meal slot before requesting a budgeted suggestion.'); return; }
    if (!isProfileComplete(profile)) { setSuggestionError('Complete your profile to receive personalized meal suggestions.'); return; }
    const requestId = ++suggestionRequest.current;
    const recipeToApply = applyToPlan ? suggestion : null;
    setSuggestion(null);
    setSuggestionLoading(true);
    setSuggestionError('');
    setSuggestionNotice('');
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error('Sign in to get a personalized FNRI meal suggestion.');
      const definitions = await loadConstraintDefinitions();
      if (!definitions || getUnmatchedConstraints(profile, definitions).length) {
        throw new Error(
          'Your dietary preferences could not be fully checked. Please check your health profile before requesting a suggestion.',
        );
      }
      const isAllowed = (meal) =>
        canPlanRecipe(meal, profile, definitions);
      const priceMeal = (meal) =>
        applyDynamicRecipePrices([meal], priceRecords, referenceData || {})[0];
      const validate = (meal) =>
        meal.type === suggestionType &&
        affordableForMode(priceMeal(meal), perMeal) &&
        isAllowed(meal);
      const historyKey = `${session.user.id}:${suggestionType}`;
      const currentRecipe = meals.find(meal => slots.some(slot => slot.type === suggestionType && slot.mealId === meal.id));
      const previousName = previousSuggestions.current.get(historyKey) || currentRecipe?.name;
      const isRepeat = meal => Boolean(previousName) && meal.name?.trim().toLowerCase() === previousName.trim().toLowerCase();
      const selected = recipeToApply ? priceMeal(recipeToApply) : selectCatalogueRecipe(
        applyDynamicRecipePrices(meals, priceRecords, referenceData || {}),
        { mealType: suggestionType, includeEstimates, budget: perMeal, isAllowed, previousName },
      );
      if (!selected || !validate(selected)) {
        throw new Error('No catalogue recipe matches this meal type, budget and dietary checks. Try another meal type or review the price details.');
      }
      const result = { meal: {
        ...selected,
        mealType: suggestionType,
        source: 'Recipe catalogue',
        reason: 'Selected from the recipe catalogue using your dietary preferences and budget. Review ingredient quantities and price details before shopping.',
      } };
      if (requestId !== suggestionRequest.current) return;
      const priced = priceMeal(result.meal);
      if (applyToPlan) {
        if (!validate(priced)) throw new Error('The recipe no longer meets the current budget or dietary checks.');
        if (!useExistingRecipeRef.current) throw new Error('Meal selection is unavailable. Please reload the meal plan.');
        const confirmation = useExistingRecipeRef.current(priced.id);
        previousSuggestions.current.set(historyKey, priced.name);
        setSuggestion({ ...result.meal, ...priced });
        setSuggestionNotice(confirmation + ' Review your updated meal plan above.');
        return;
      }
      previousSuggestions.current.set(historyKey, priced.name);
      setSuggestion({ ...result.meal, ...priced });
      setSuggestionNotice(
        isRepeat(priced)
          ? 'Only one matching recipe is currently available for this meal type and budget.'
          : 'Recipe selected from the catalogue to match your dietary preferences and budget.',
      );
    } catch (error) {
      if (requestId === suggestionRequest.current) setSuggestionError(error.message);
    } finally {
      if (requestId === suggestionRequest.current) setSuggestionLoading(false);
    }
  }
  function applyBudget() {
    const enteredBudget = Number(dailyBudget);
    if (!dailyBudget.trim() || !Number.isFinite(enteredBudget) || enteredBudget < 150 || enteredBudget > 2000) {
      setBudgetError('Enter a daily budget from ₱150 to ₱2,000.');
      return;
    }
    const nextBudget = Math.round(enteredBudget * 100) / 100;
    setDailyBudget(String(nextBudget));
    setBudgetError('');
    setAppliedBudget(nextBudget);
    setFilterOver(true);
    setSuggestion(null);
    setSuggestionError('');
  }
  function toggleExpand(id) {
    setExpandedId((prev) => (prev === id ? null : id));
  }
  function buildSubSuggestion(meal) {
    const ingredients = meal.ingredients || [];
    if (!ingredients.length) {
      return React.createElement(
        'div',
        { className: 'po-sub-suggestion' },
        React.createElement('span', { className: 'po-sub-suggestion-icon' }, '\u{1F4CD}'),
        React.createElement(
          'div',
          { className: 'po-sub-suggestion-text' },
          'Shop at local palengke or talipapa for better value on this meal.',
        ),
      );
    }
    const expensiveIngredient = ingredients
      .filter((ing) => ing.cost !== null)
      .sort((a, b) => b.cost - a.cost)[0];
    if (!expensiveIngredient) {
      return React.createElement(
        'div',
        { className: 'po-sub-suggestion' },
        React.createElement('span', { className: 'po-sub-suggestion-icon' }, '\u{1F4CD}'),
        React.createElement(
          'div',
          { className: 'po-sub-suggestion-text' },
          'Shop at local palengke or talipapa for better value on this meal.',
        ),
      );
    }
    return React.createElement(
      'div',
      { className: 'po-sub-suggestion' },
      React.createElement('span', { className: 'po-sub-suggestion-icon' }, '\u{1F4A1}'),
      React.createElement(
        'div',
        { className: 'po-sub-suggestion-text' },
        'Keep this meal under budget by using a local substitute for ',
        React.createElement('strong', null, expensiveIngredient.name),
        ' when it is cheaper at nearby markets.',
      ),
      React.createElement('div', { className: 'po-sub-saving' }, 'Save on local pricing'),
    );
  }
  return React.createElement(
    'div',
    { className: 'po-panel', 'data-mealplan-tour': 'price-optimizer' },
    React.createElement(
      'div',
      { className: 'po-header' },
      React.createElement(
        'div',
        { className: 'po-header-left' },
        React.createElement('div', { className: 'po-header-icon' }, '\u{1F4B8}'),
        React.createElement(
          'div',
          null,
          React.createElement('div', { className: 'po-title' }, 'Price-Aware Meal Optimizer'),
          React.createElement(
            'div',
            { className: 'po-sub' },
            'Shows sourced meal estimates within your budget. Prices update automatically.',
          ),
        ),
      ),
    ),
    React.createElement(
      'div',
      { style: { padding: '0 24px' } },
      React.createElement(PriceEstimateNotice, null),
      React.createElement(
        'p',
        { className: 'price-estimate-note' },
        'Meal estimates are per serving. Raw estimates exclude cooking yield and preparation costs. Base-only subtotals and missing prices are excluded from affordability results.',
      ),
      unverifiedCount > 0 &&
        React.createElement(
          'p',
          { className: 'price-estimate-note' },
          unverifiedCount,
          ' meals are excluded by the current price checks. View all meals to inspect missing sources or quantities. Estimates needing review can be included separately below.',
        ),
    ),
    React.createElement('label', { className: 'po-estimate-toggle' },
      React.createElement('input', { type: 'checkbox', checked: includeEstimates, onChange: event => setIncludeEstimates(event.target.checked) }),
      ' Include estimates needing review'),
    includeEstimates && React.createElement('p', { className: 'price-estimate-note', role: 'status', style: { padding: '0 24px' } },
      'Provisional planning only: raw/cooked, quantity and product-match assumptions may affect totals. Missing prices and partial-food subtotals remain excluded. These totals do not confirm that a meal is affordable.'),
    React.createElement(ClinicalReviewNotice, { active: getActiveConstraints(profile) }),
    cheapestResult.missing.length > 0 && React.createElement('details', { className: 'plan-check' },
      React.createElement('summary', null, 'What is missing from the day estimate?'),
      React.createElement('ul', null, cheapestResult.missing.map(entry => React.createElement('li', { key: entry.index },
        `${entry.type}: `, entry.recipes.length ? 'Recipes need complete price and quantity evidence.' : 'No eligible recipe matches this slot.')))),
    React.createElement(
      'div',
      { className: 'po-budget-row' },
      React.createElement(
        'div',
        { className: 'po-budget-input-wrap' },
        React.createElement('span', { className: 'po-currency-prefix' }, '\u20B1'),
        React.createElement('input', {
          className: 'po-budget-input',
          type: 'number',
          'aria-label': 'Daily meal budget in pesos',
          'aria-invalid': Boolean(budgetError),
          'aria-describedby': budgetError ? 'po-budget-error' : budgetPending ? 'po-budget-pending' : undefined,
          value: dailyBudget,
          min: 150,
          max: 2e3,
          step: 0.01,
          onChange: (event) => {
            suggestionRequest.current += 1;
            setDailyBudget(event.target.value);
            setBudgetError('');
            setSuggestion(null);
            setSuggestionNotice('');
            setSuggestionError('');
            setSuggestionLoading(false);
          },
          onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); applyBudget(); } },
        }),
      ),
      React.createElement('span', { className: 'po-budget-label' }, 'Budget'),
      React.createElement(
        'div',
        { className: 'po-per-meal-chip' },
        React.createElement('strong', null, '\u20B1', perMeal === null ? '—' : perMeal.toFixed(2)),
        ` / meal · ${slots.length} slots`,
      ),
      React.createElement(
        'button',
        { className: 'po-apply-btn', type: 'button', onClick: applyBudget },
        'Apply Budget',
      ),
    ),
    budgetError && React.createElement('p', { id: 'po-budget-error', role: 'alert', className: 'po-budget-error' }, budgetError),
    budgetPending && React.createElement('p', { id: 'po-budget-pending', role: 'status', className: 'po-budget-pending' }, 'Click Apply Budget before suggesting a meal.'),
    React.createElement(
      'div',
      { className: 'po-ai-suggest-row' },
      React.createElement(
        'div',
        null,
        React.createElement(
          'div',
          { className: 'po-ai-suggest-title' },
          includeEstimates ? 'Suggest a meal using provisional estimates' : 'Suggest an affordable meal',
        ),
        React.createElement(
          'div',
          { className: 'po-ai-suggest-sub' },
      'Suggestions vary within your dietary and budget checks. Use existing recipe adds a meal to the selected day. Suggest a meal shows an option to review.',
        ),
      ),
      React.createElement(
        'select',
        {
          value: suggestionType,
          onChange: (event) => setSuggestionType(event.target.value),
          'aria-label': 'Suggested meal type',
        },
        React.createElement('option', null, 'Breakfast'),
        React.createElement('option', null, 'Lunch'),
        React.createElement('option', null, 'Dinner'),
        React.createElement('option', null, 'Snack'),
      ),
      isProfileComplete(profile)
        ? React.createElement('button', { className: 'po-apply-btn', type: 'button', onClick: suggestMeal, disabled: suggestionLoading || budgetPending, 'aria-describedby': budgetPending ? 'po-budget-pending' : undefined }, suggestionLoading ? 'Finding a meal...' : 'Suggest a meal')
        : React.createElement(Link, { className: 'po-apply-btn', to: '/profile' }, 'Update profile for suggestions'),
      isProfileComplete(profile) && React.createElement('button', { className: 'mp-btn mp-btn-outline', type: 'button', disabled: suggestionLoading || budgetPending, 'aria-describedby': budgetPending ? 'po-budget-pending' : undefined, onClick: () => suggestMeal({ applyToPlan: true }) }, 'Use existing recipe'),
    ),
    !hasExistingType && React.createElement('div', { className: 'po-ai-suggest-error', role: 'status' },
      `No existing ${suggestionType.toLowerCase()} recipe passes your dietary and current price checks. `,
      alternativeTypes.length ? 'Available meal types: ' : 'Review the price gaps below; no eligible alternative is available yet.',
      alternativeTypes.map(type => React.createElement('button', {
        key: type, type: 'button', className: 'mp-btn mp-btn-outline',
        onClick: () => setSuggestionType(type),
      }, `Try ${type}`))),
    suggestionError &&
      React.createElement('div', { className: 'po-ai-suggest-error' }, suggestionError),
    suggestionNotice &&
      React.createElement(
        'p',
        { className: 'meal-action-status', role: 'status' },
        suggestionNotice,
      ),
    liveSuggestion &&
      !affordableForMode(liveSuggestion, perMeal) &&
      React.createElement(
        'div',
        { className: 'po-ai-suggest-error', role: 'status' },
        'The suggestion no longer has a complete sourced estimate within your current budget. Choose an affordable meal below or request another suggestion.',
      ),
    liveSuggestion &&
      affordableForMode(liveSuggestion, perMeal) &&
      React.createElement(
        'div',
        { className: 'po-ai-suggestion' },
        React.createElement(
          'div',
          { className: 'po-ai-suggestion-heading' },
          React.createElement(
            'div',
            null,
            React.createElement('strong', null, suggestion.name),
            React.createElement(
              'span',
              null,
              suggestion.mealType,
              ' \xB7 ',
              formatEstimatedPrice(liveSuggestion.cost),
              ' (',
              pricingLabel(liveSuggestion),
              ') \xB7 ',
              suggestion.kcal,
              ' kcal',
            ),
          ),
          React.createElement('span', { className: 'po-ai-source' }, suggestion.source),
        ),
        React.createElement('p', null, suggestion.reason),
        React.createElement(
          'div',
          { className: 'po-ai-macros' },
          suggestion.protein,
          'g protein \xB7 ',
          suggestion.carbs,
          'g carbs \xB7 ',
          suggestion.fats,
          'g fat',
        ),
        React.createElement(
          'div',
          { className: 'po-ai-ingredients' },
          (suggestion.ingredients || []).map((ingredient, index) =>
            React.createElement(
              'span',
              { key: `${ingredient.fct_id || ingredient.name}-${index}` },
              ingredient.quantity,
              ' ',
              ingredient.name,
            ),
          ),
        ),
      ),
    React.createElement(
      'div',
      { className: 'po-summary-bar' },
      React.createElement(
        'div',
        { className: 'po-summary-item' },
        React.createElement('div', { className: 'po-summary-label' }, 'Daily Budget'),
        React.createElement(
          'div',
          { className: 'po-summary-value yellow' },
          '\u20B1',
          appliedBudget,
        ),
      ),
      React.createElement('div', { className: 'po-summary-divider' }),
      React.createElement(
        'div',
        { className: 'po-summary-item' },
        React.createElement('div', { className: 'po-summary-label' }, 'Per Meal'),
        React.createElement(
          'div',
          { className: 'po-summary-value yellow' },
          '\u20B1',
          (perMeal === null ? '—' : perMeal.toFixed(2)),
        ),
      ),
      React.createElement('div', { className: 'po-summary-divider' }),
      React.createElement(
        'div',
        { className: 'po-summary-item' },
        React.createElement('div', { className: 'po-summary-label' }, includeEstimates ? 'Meals within estimated budget' : 'Affordable Meals'),
        React.createElement(
          'div',
          { className: 'po-summary-value green' },
          affordableCount,
          ' / ',
          meals.length,
        ),
      ),
      React.createElement('div', { className: 'po-summary-divider' }),
      React.createElement(
        'div',
        { className: 'po-summary-item' },
        React.createElement('div', { className: 'po-summary-label' }, incompleteDay ? 'Priced slots subtotal' : includeEstimates ? 'Lowest provisional day estimate' : 'Cheapest Planned Day'),
        React.createElement(
          'div',
          {
            className: `po-summary-value ${incompleteDay ? 'yellow' : cheapestDay <= appliedBudget ? 'green' : 'red'}`,
          },
          dayCostDisplay === null ? 'No priced slots' : formatEstimatedPrice(dayCostDisplay),
        ),
        incompleteDay && React.createElement('div', { className: 'price-estimate-note' },
          `${cheapestResult.pricedSlots} of ${cheapestResult.totalSlots} slots priced. Not a full-day total.`),
      ),
      React.createElement('div', { className: 'po-summary-divider' }),
      React.createElement(
        'div',
        { className: 'po-budget-progress' },
        React.createElement(
          'div',
          { className: 'po-budget-bar-labels' },
          React.createElement('span', null, incompleteDay ? 'Pricing coverage' : 'Cheapest day cost'),
          React.createElement(
            'span',
            null,
            incompleteDay
              ? `${cheapestResult.pricedSlots}/${cheapestResult.totalSlots} slots`
              : `${Math.round((cheapestDay / appliedBudget) * 100)}%`,
          ),
        ),
        React.createElement(
          'div',
          { className: 'po-budget-bar-bg' },
          React.createElement('div', {
            className: 'po-budget-bar-fill',
            style: {
              width: `${incompleteDay ? (cheapestResult.totalSlots ? Math.round(cheapestResult.pricedSlots / cheapestResult.totalSlots * 100) : 0) : Math.min(Math.round((cheapestDay / appliedBudget) * 100), 100)}%`,
              background: incompleteDay ? '#fbbf24' : cheapestDay <= appliedBudget ? '#2ddc7a' : '#f87171',
            },
          }),
        ),
      ),
    ),
    React.createElement(
      'div',
      { className: 'po-controls' },
      incompleteDay && React.createElement('p', { className: 'price-estimate-note', role: 'status', style: { flexBasis: '100%' } },
        cheapestResult.totalSlots ? `Still needed: ${[...new Set(cheapestResult.missing.map(entry => entry.type))].join(', ')}. These slots are excluded from the subtotal until an eligible priced recipe is available.` : 'Add meal slots to calculate a day estimate.'),
      React.createElement('span', { className: 'po-sort-label' }, 'Sort by:'),
      React.createElement(
        'button',
        {
          type: 'button',
          className: `po-sort-btn ${sortMode === 'cost' ? 'active' : ''}`,
          onClick: () => setSortMode('cost'),
        },
        '\u20B1 Price',
      ),
      React.createElement(
        'button',
        {
          type: 'button',
          className: `po-sort-btn ${sortMode === 'kcal_per_peso' ? 'active' : ''}`,
          onClick: () => setSortMode('kcal_per_peso'),
        },
        '\u26A1 Best Value',
      ),
      React.createElement(
        'span',
        { className: 'po-count-badge' },
        React.createElement('span', null, visibleMeals.length),
        ' meals',
      ),
      React.createElement(
        'button',
        {
          type: 'button',
          className: `po-filter-toggle ${filterOver ? 'active' : ''}`,
          onClick: () => setFilterOver((prev) => !prev),
        },
        filterOver ? 'View all meals' : 'Affordable meals only',
      ),
    ),
    React.createElement(
      'div',
      { className: 'po-meals-list' },
      !visibleMeals.length &&
        React.createElement(
          'div',
          { className: 'po-ai-suggest-error', role: 'status' },
          'No meals pass the current price checks within your \u20B1',
          (perMeal === null ? '—' : perMeal.toFixed(2)),
          ' per-meal budget. View all meals to inspect price gaps, or include estimates needing review. Missing price evidence cannot be resolved by raising the budget alone.',
        ),
      mealGroups.map(group => React.createElement(
        'section',
        { key: group.type, className: 'po-meal-group', 'aria-label': `${group.type} recipes` },
        React.createElement('h3', { className: 'po-meal-group-title' },
          group.type,
          React.createElement('span', null, `${group.meals.length} ${group.meals.length === 1 ? 'meal' : 'meals'}`)),
        !group.meals.length && React.createElement('p', { className: 'po-meal-group-empty' },
          filterOver ? 'No meals match the current budget and price checks. Select “View all meals” to see other options.' : 'No recipes match your saved dietary rules in this category.'),
        group.meals.map((meal) => {
        const isOver = perMeal !== null && priceFitsMode(meal) && meal.cost > perMeal;
        const affordClass = perMeal === null || !priceFitsMode(meal)
          ? 'unknown'
          : meal.cost <= perMeal * 0.6
            ? 'cheap'
            : meal.cost <= perMeal
              ? 'okay'
              : meal.cost <= perMeal * 1.3
                ? 'pricey'
                : 'over';
        const valueScore =
          priceFitsMode(meal) && meal.cost > 0
            ? Math.round((meal.kcal / meal.cost) * 10) / 10
            : '\u2014';
        const maxIngredientCost = Math.max(
          ...(meal.ingredients || []).map((ingredient) => ingredient.cost || 0),
          0,
        );
        return React.createElement(
          'div',
          { key: meal.id, className: `po-meal-row ${isOver ? 'over-budget' : ''}` },
          React.createElement(
            'div',
            { className: 'po-meal-main', onClick: () => toggleExpand(meal.id) },
            React.createElement('div', { className: 'po-meal-emoji' }, meal.emoji),
            React.createElement(
              'div',
              { className: 'po-meal-info' },
              React.createElement('div', { className: 'po-meal-name' }, meal.name),
              React.createElement(
                'div',
                { className: 'po-meal-meta' },
                React.createElement('span', null, meal.type),
                React.createElement('span', null, '\xB7 ', meal.kcal, ' kcal'),
                React.createElement('span', null, '\xB7 \u26A1 ', valueScore, ' kcal/\u20B1'),
              ),
            ),
            React.createElement(
              'div',
              { className: 'po-meal-cost-wrap' },
              React.createElement(
                'div',
                { className: 'po-meal-cost' },
                formatEstimatedPrice(meal.cost),
              ),
              React.createElement(
                'span',
                { className: `po-price-source ${meal.pricingSource === 'market' ? 'market' : ''}` },
                pricingLabel(meal),
              ),
              React.createElement(
                'span',
                { className: `po-afford-badge ${affordClass}` },
                !isBudgetPriced(meal) && priceFitsMode(meal) ? 'Estimate — review needed' : affordClass === 'unknown'
                  ? 'Needs verification'
                  : affordClass === 'cheap'
                    ? 'Budget-Friendly'
                    : affordClass === 'okay'
                      ? 'Affordable'
                      : affordClass === 'pricey'
                        ? 'Slightly Over'
                        : 'Over Budget',
              ),
            ),
            React.createElement(
              'button',
              {
                className: `po-expand-btn ${expandedId === meal.id ? 'open' : ''}`,
                type: 'button',
                onClick: (event) => {
                  event.stopPropagation();
                  toggleExpand(meal.id);
                },
              },
              React.createElement(
                'svg',
                {
                  width: '14',
                  height: '14',
                  viewBox: '0 0 24 24',
                  fill: 'none',
                  stroke: 'currentColor',
                  strokeWidth: '2.5',
                  strokeLinecap: 'round',
                  strokeLinejoin: 'round',
                },
                React.createElement('path', { d: 'M6 9l6 6 6-6' }),
              ),
            ),
          ),
          React.createElement(
            'div',
            { className: `po-meal-detail ${expandedId === meal.id ? 'open' : ''}` },
            React.createElement(
              'div',
              { className: 'po-detail-inner' },
              !isBudgetPriced(meal) && React.createElement('ul', { className: 'price-gap-list' }, recipePriceGaps(meal).map((gap, index) => React.createElement('li', { key: index }, gap))),
              React.createElement(
                'div',
                {
                  style: {
                    fontSize: 11,
                    color: '#4d6e5a',
                    textTransform: 'uppercase',
                    letterSpacing: 0.7,
                    marginBottom: 8,
                  },
                },
                'Ingredient Cost Breakdown',
              ),
              React.createElement(
                'div',
                { className: 'po-ing-cost-table-wrap' },
                React.createElement(
                  'table',
                  { className: 'po-ing-cost-table' },
                  React.createElement(
                    'thead',
                    null,
                    React.createElement(
                      'tr',
                      null,
                      React.createElement('th', { scope: 'col' }, 'Ingredient'),
                      React.createElement('th', { scope: 'col' }, 'Quantity'),
                      React.createElement('th', { scope: 'col' }, 'Grams'),
                      React.createElement('th', { scope: 'col' }, 'Calories'),
                      React.createElement('th', { scope: 'col' }, 'Cost'),
                    ),
                  ),
                  React.createElement(
                    'tbody',
                    null,
                    (meal.ingredients || []).map((ing) => {
                      const barPct =
                        maxIngredientCost > 0
                          ? Math.round(((ing.cost || 0) / maxIngredientCost) * 100)
                          : 0;
                      return React.createElement(
                        'tr',
                        { key: ing.name },
                        React.createElement(
                          'td',
                          null,
                          React.createElement(
                            'span',
                            { className: 'po-ing-cost-name' },
                            React.createElement('span', { className: 'po-ing-dot' }),
                            ing.name,
                          ),
                          React.createElement(
                            'div',
                            { className: 'price-estimate-note' },
                            ing.evidence?.label,
                            React.createElement('br', null),
                            ing.priceRecords?.length
                              ? ing.priceRecords.map((p) =>
                                  React.createElement(
                                    'div',
                                    { key: p.sourceUrl },
                                    React.createElement(
                                      'a',
                                      { href: p.sourceUrl, target: '_blank', rel: 'noreferrer' },
                                      p.source,
                                    ),
                                    ' \xB7 ',
                                    p.observedAt,
                                    React.createElement('br', null),
                                    p.description,
                                    ' \xB7 ',
                                    formatSourcePrice(p),
                                    React.createElement('br', null),
                                    p.notes,
                                    p.conversionNote &&
                                      React.createElement('div', null, p.conversionNote),
                                    p.conversionSourceUrl &&
                                      React.createElement(
                                        'div',
                                        null,
                                        React.createElement(
                                          'a',
                                          {
                                            href: p.conversionSourceUrl,
                                            target: '_blank',
                                            rel: 'noreferrer',
                                          },
                                          'View quantity conversion reference',
                                        ),
                                      ),
                                    ing.cost === null &&
                                      React.createElement(
                                        'div',
                                        null,
                                        'Needs a compatible volume or piece count.',
                                      ),
                                  ),
                                )
                              : 'No matching sourced price',
                          ),
                        ),
                        React.createElement('td', null, ing.quantity || '\u2014'),
                        React.createElement('td', null, ing.grams ? `${ing.grams} g` : '\u2014'),
                        React.createElement(
                          'td',
                          null,
                          ing.calories == null ? '\u2014' : `${ing.calories} kcal`,
                        ),
                        React.createElement(
                          'td',
                          null,
                          React.createElement(
                            'div',
                            { className: 'po-ing-cost-cell' },
                            React.createElement(
                              'span',
                              { className: 'po-cost-bar-bg' },
                              React.createElement('span', {
                                className: 'po-cost-bar-fill',
                                style: { width: `${barPct}%` },
                              }),
                            ),
                            React.createElement(
                              'span',
                              { className: 'po-ing-cost-price' },
                              formatEstimatedPrice(ing.cost),
                            ),
                          ),
                        ),
                      );
                    }),
                  ),
                ),
              ),
              buildSubSuggestion(meal),
            ),
          ),
        );
      }))),
    ),
  );
}
function SlotCard({
  optimizationKey,
  slot,
  idx,
  completed,
  onToggleComplete,
  profile,
  appliedOptimization,
  onPortionApplied,
  onOriginalMeal,
  activeConstraints,
  constraintDefinitions,
  getMeal,
  hiddenMeal = false,
  checksReady = true,
  totalMealsToday,
  groceryList,
  openOptimizerId,
  onSetOpenOptimizer,
  onRemove,
  onSwap,
  onAddGrocery,
}) {
  const meal = getMeal(slot.mealId);
  const displayedMeal = appliedMeal(meal, appliedOptimization);
  const [ingredientsOpen, setIngredientsOpen] = useState(false);
  const [aiReview, setAiReview] = useState(null);
  const alreadyAdded = meal && groceryList.some((g) => g.sourceKey === optimizationKey);
  const seasonScore = meal ? scoreRecipe(meal.ingredients) : null;
  const violations = meal
    ? checkRecipeViolations(meal, activeConstraints, true, constraintDefinitions)
    : [];
  const reviewKey = mealReviewKey(displayedMeal || {}, profile || {}, violations);
  const currentAiVerdict = aiReview?.key === reviewKey ? aiReview.verdict : readMealReview(displayedMeal || {}, profile || {}, violations);
  const portionBlocked = violations.length > 0 || aiReviewBlocksMeal(currentAiVerdict) || !(Number(meal?.kcal) > 0);
  return React.createElement(
    'div',
    null,
    React.createElement(
      'div',
      { className: 'slot-header' },
      React.createElement(
        'div',
        { className: 'slot-time-pill' },
        '\u23F0 ',
        slot.time || (meal ? meal.prep : '--:--'),
      ),
      React.createElement('span', { className: 'slot-type-label' }, slot.type),
      React.createElement(
        'button',
        { className: 'slot-remove-btn', title: 'Remove slot', onClick: onRemove },
        '\u2715',
      ),
    ),
    !meal
      ? React.createElement(
          'div',
          {
            className: 'empty-slot',
            style: {
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              padding: '24px',
            },
          },
          React.createElement('span', { className: 'empty-slot-icon' }, '\u{1F37D}\uFE0F'),
          React.createElement('span', { role: hiddenMeal ? 'status' : undefined },
            !hiddenMeal ? `No recipe assigned to this ${slot.type} slot.`
              : checksReady ? 'Your saved meal is hidden because it conflicts with your profile or cannot be fully checked. Choose another recipe.'
              : 'Checking your saved meal against your profile…'),
          React.createElement(
            'button',
            {
              className: 'mp-btn mp-btn-outline',
              style: { fontSize: 13, marginTop: 4 },
              onClick: () => onSwap({ type: slot.type }, idx),
            },
            '+ Select Recipe',
          ),
        )
      : React.createElement(
          React.Fragment,
          null,
          React.createElement(
            'div',
            { className: 'meal-card', 'data-meal-id': meal.id },
            React.createElement(
              'div',
              { className: 'meal-card-top' },
              React.createElement('div', { className: 'meal-card-emoji' }, meal.emoji),
              React.createElement(
                'div',
                { className: 'meal-card-info' },
                React.createElement(
                  'div',
                  { className: 'meal-card-name-row' },
                  React.createElement('div', { className: 'meal-card-name' }, meal.name),
                  appliedOptimization &&
                    React.createElement(
                      'span',
                      { className: 'meal-optimized-badge' },
                      'Your chosen portion',
                    ),
                  completed &&
                    React.createElement('span', { className: 'meal-completed-badge' }, 'Finished'),
                ),
                React.createElement(
                  'div',
                  { className: 'meal-card-meta' },
                  slot.time || 'Meal',
                  ' \xA0\xB7\xA0 ',
                  meal.prep,
                  ' prep',
                ),
                React.createElement(
                  'div',
                  { className: 'meal-macro-chips' },
                  React.createElement(
                    'div',
                    { className: 'macro-chip' },
                    React.createElement('b', null, displayedMeal.protein, 'g'),
                    ' Protein',
                  ),
                  React.createElement(
                    'div',
                    { className: 'macro-chip' },
                    React.createElement('b', null, displayedMeal.carbs, 'g'),
                    ' Carbs',
                  ),
                  React.createElement(
                    'div',
                    { className: 'macro-chip' },
                    React.createElement('b', null, displayedMeal.fats, 'g'),
                    ' Fats',
                  ),
                  seasonScore && React.createElement(SeasonBadge, { scoreResult: seasonScore }),
                  React.createElement(ViolationBadge, { violations, aiVerdict: currentAiVerdict }),
                ),
              ),
              React.createElement(
                'div',
                { className: 'meal-card-right' },
                React.createElement(
                  'div',
                  { className: 'meal-kcal-badge' },
                  React.createElement('span', null, displayedMeal.kcal),
                  React.createElement('small', null, 'kcal'),
                ),
                React.createElement(
                  'div',
                  {
                    className: `meal-cost-badge${!meal.cost ? ' meal-cost-badge--zero' : ''}`,
                    title: pricingLabel(meal),
                  },
                  formatEstimatedPrice(displayedMeal.cost),
                ),
                React.createElement(
                  'div',
                  { className: 'price-estimate-note' },
                  pricingLabel(meal),
                ),
              ),
            ),
            React.createElement(ViolationDetail, { violations }),
            React.createElement(
              'div',
              { className: 'meal-card-ingredients' + (ingredientsOpen ? ' open' : '') },
              React.createElement(
                'div',
                { className: 'ingredient-table-wrap' },
                React.createElement(
                  'table',
                  { className: 'ingredient-table' },
                  React.createElement(
                    'thead',
                    null,
                    React.createElement(
                      'tr',
                      null,
                      React.createElement('th', { scope: 'col' }, 'Ingredient'),
                      React.createElement('th', { scope: 'col' }, 'Quantity'),
                      React.createElement('th', { scope: 'col' }, 'Grams'),
                      React.createElement('th', { scope: 'col' }, 'Calories'),
                    ),
                  ),
                  React.createElement(
                    'tbody',
                    null,
                    meal.ingredients.map((ing) => {
                      const optimizedIngredient = appliedOptimization?.ingredients?.find(
                        (item) => item.name === ing.name,
                      );
                      const scaleFactor = appliedOptimization?.scaleFactor ?? 1;
                      const grams = Number(ing.grams) || 0;
                      const displayedGrams = grams ? Math.round(grams * scaleFactor) : null;
                      const quantityLabel = getIngredientQuantityLabel(
                        ing,
                        optimizedIngredient?.optimized,
                      );
                      const calories =
                        ing.calories == null ? null : Math.round(ing.calories * scaleFactor);
                      return React.createElement(
                        Fragment,
                        { key: ing.name },
                        React.createElement(
                          'tr',
                          null,
                          React.createElement(
                            'td',
                            null,
                            React.createElement(
                              'div',
                              { className: 'ingredient-table-name' },
                              React.createElement('div', { className: 'ingredient-dot' }),
                              React.createElement(
                                'span',
                                { className: 'ingredient-name' },
                                ing.name,
                              ),
                            ),
                          ),
                          React.createElement('td', null, quantityLabel),
                          React.createElement(
                            'td',
                            null,
                            displayedGrams == null ? '\u2014' : `${displayedGrams} g`,
                          ),
                          React.createElement(
                            'td',
                            null,
                            calories == null ? '\u2014' : `${calories} kcal`,
                          ),
                        ),
                        React.createElement(
                          'tr',
                          { className: 'ingredient-seasonal-row' },
                          React.createElement(
                            'td',
                            { colSpan: '4' },
                            React.createElement(SeasonalAltBanner, { ingredientName: ing.name }),
                          ),
                        ),
                      );
                    }),
                  ),
                ),
              ),
            ),
            React.createElement(
              'div',
              { className: 'meal-card-actions' },
              React.createElement(
                'button',
                {
                  className: 'meal-action-btn complete' + (completed ? ' completed' : ''),
                  'aria-pressed': completed,
                  onClick: onToggleComplete,
                },
                React.createElement(
                  'svg',
                  {
                    viewBox: '0 0 24 24',
                    fill: 'none',
                    stroke: 'currentColor',
                    strokeWidth: '2.5',
                    strokeLinecap: 'round',
                    strokeLinejoin: 'round',
                  },
                  React.createElement('path', { d: 'M5 12l4 4L19 6' }),
                ),
                completed ? 'Undo finished' : 'Mark as eaten',
              ),
              React.createElement(
                'button',
                { className: 'meal-action-btn swap', onClick: () => onSwap(meal, idx) },
                React.createElement(
                  'svg',
                  {
                    viewBox: '0 0 24 24',
                    fill: 'none',
                    stroke: 'currentColor',
                    strokeWidth: '2',
                    strokeLinecap: 'round',
                    strokeLinejoin: 'round',
                  },
                  React.createElement('path', { d: 'M8 3L4 7l4 4' }),
                  React.createElement('path', { d: 'M4 7h16' }),
                  React.createElement('path', { d: 'M16 21l4-4-4-4' }),
                  React.createElement('path', { d: 'M20 17H4' }),
                ),
                'Swap meal',
              ),
              React.createElement(
                'button',
                {
                  className: 'meal-action-btn grocery' + (alreadyAdded ? ' added' : ''),
                  onClick: () => onAddGrocery(meal),
                },
                React.createElement(
                  'svg',
                  {
                    viewBox: '0 0 24 24',
                    fill: 'none',
                    stroke: 'currentColor',
                    strokeWidth: '2',
                    strokeLinecap: 'round',
                    strokeLinejoin: 'round',
                  },
                  React.createElement('path', {
                    d: 'M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z',
                  }),
                  React.createElement('line', { x1: '3', y1: '6', x2: '21', y2: '6' }),
                  React.createElement('path', { d: 'M16 10a4 4 0 0 1-8 0' }),
                ),
                alreadyAdded ? 'Added \u2713' : 'Add to grocery',
              ),
              isProfileComplete(profile) ? React.createElement(OptimizeButton, {
                disabled: portionBlocked,
                disabledReason: aiReviewBlocksMeal(currentAiVerdict) ? 'AI review says Avoid. Choose another meal before adjusting portions.' : undefined,
                onToggle: () => onSetOpenOptimizer(openOptimizerId === optimizationKey ? null : optimizationKey),
              }) : React.createElement(Link, { to: '/profile', className: 'meal-action-btn' }, 'Update profile for portions'),
              isProfileComplete(profile) && React.createElement(WhyButton, {
                key: reviewKey,
                meal: displayedMeal,
                profile,
                violations,
                onReview: verdict => setAiReview({ key: reviewKey, verdict }),
              }),
              React.createElement(
                'button',
                {
                  type: 'button',
                  className: 'toggle-ingredients-btn' + (ingredientsOpen ? ' open' : ''),
                  'aria-expanded': ingredientsOpen,
                  onClick: () => setIngredientsOpen((v) => !v),
                },
                'Ingredients ',
                React.createElement(
                  'svg',
                  {
                    viewBox: '0 0 24 24',
                    fill: 'none',
                    stroke: 'currentColor',
                    strokeWidth: '2.5',
                    strokeLinecap: 'round',
                  },
                  React.createElement('path', { d: 'M6 9l6 6 6-6' }),
                ),
              ),
            ),
          ),
          React.createElement(PortionOptimizerPanel, {
            optimizationKey,
            meal,
            profile,
            totalMealsToday,
            open: isProfileComplete(profile) && openOptimizerId === optimizationKey && !portionBlocked,
            blocked: portionBlocked,
            onClose: () => onSetOpenOptimizer(null),
            onApplied: onPortionApplied,
            onOriginalMeal,
          }),
        ),
  );
}
export { MealPlan as default };
