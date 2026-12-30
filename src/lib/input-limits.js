// Limits for values being entered now. Saved profiles are still read with
// validateMeasurements, so an older account is never sent back to setup.
export const NAME_MIN = 2;
export const NAME_MAX = 80;
export const ENTRY_MIN = 2;
export const ENTRY_MAX = 60;
export const EMAIL_MAX = 254;
export const AGE_MIN = 18;
export const AGE_MAX = 120;
export const HEIGHT_MIN = 50;
export const HEIGHT_MAX = 250;
export const WEIGHT_MIN = 10;
export const WEIGHT_MAX = 500;

const outside = (value, min, max) => !Number.isFinite(value) || value < min || value > max;
const blank = value => value == null || String(value).trim() === '';

export function nameError(value) {
  const name = String(value ?? '').trim();
  if (!name) return 'Please enter your full name.';
  if (name.length < NAME_MIN || (name.match(/\p{L}/gu) || []).length < NAME_MIN) return `Full name must have at least ${NAME_MIN} letters.`;
  if (name.length > NAME_MAX) return `Full name must be ${NAME_MAX} characters or fewer.`;
  return '';
}

export function emailError(value) {
  const email = String(value ?? '').trim();
  if (!email) return 'Please enter your email address.';
  if (email.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'Please enter a valid email address.';
  return '';
}

export function measurementInputError({ age, height_cm, weight_kg }) {
  if (blank(age)) return 'Please enter your age.';
  if (!Number.isInteger(Number(age)) || outside(Number(age), AGE_MIN, AGE_MAX)) return `Age must be a whole number from ${AGE_MIN} to ${AGE_MAX}. BLANE is for adults.`;
  if (blank(height_cm)) return 'Please enter your height.';
  if (outside(Number(height_cm), HEIGHT_MIN, HEIGHT_MAX)) return `Height must be from ${HEIGHT_MIN} to ${HEIGHT_MAX} cm.`;
  if (blank(weight_kg)) return 'Please enter your weight.';
  if (outside(Number(weight_kg), WEIGHT_MIN, WEIGHT_MAX)) return `Weight must be from ${WEIGHT_MIN} to ${WEIGHT_MAX} kg.`;
  return '';
}

// Optional "Other" entries: blank is allowed, a single stray character is not.
export function entryError(value) {
  const entry = String(value ?? '').trim();
  if (!entry) return '';
  if (entry.length < ENTRY_MIN) return `Entries must have at least ${ENTRY_MIN} characters.`;
  if (entry.length > ENTRY_MAX) return `Entries must be ${ENTRY_MAX} characters or fewer.`;
  return '';
}
