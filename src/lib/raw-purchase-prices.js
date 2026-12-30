// These mappings apply only to the uncooked FNRI ingredient names below.
// They never convert a cooked portion into a raw purchase weight.
const RAW_PURCHASES = {
  'Rice, well-milled': {
    name: 'White rice',
    matches: record => record.sourceType !== 'retailer' && /^Well Milled\b/i.test(record.description || ''),
  },
  'Oats, quick-cooking': {
    name: 'Oats, quick-cooking, ckd',
    matches: record => record.sourceUrl === 'https://shopmetro.ph/product/quaker-quick-cooking-oats-800g/' && /quick.?cooking oats/i.test(record.description || ''),
  },
  'Cabbage, green': {
    name: 'Cabbage, green, boiled',
    matches: record => record.sourceUrl === 'https://shopmetro.ph/product/lvd-cb-cabbage-1kg/' && /cabbage/i.test(record.description || ''),
  },
  'Chicken breast': {
    name: 'Chicken, white meat, boiled',
    matches: record => record.sourceUrl === 'https://shopmetro.ph/product/q-chicken-breast-fillet-1kg/' && /breast fillet/i.test(record.description || ''),
  },
  'Chayote fruit': {
    name: 'Chayote',
    matches: record => record.sourceType !== 'retailer' && /^Chayote\b/i.test(record.description || ''),
  },
  'Squash fruit': {
    name: 'Squash',
    matches: record => record.sourceType !== 'retailer' && /^Squash\b/i.test(record.description || ''),
  },
  'Banana, saba': {
    name: 'Banana saba',
    matches: record => record.sourceType !== 'retailer' && /^Banana \(Saba\)/i.test(record.description || ''),
    notes: 'Priced by whole fruit weight; peel is not deducted.',
  },
  'Papaya fruit, ripe': {
    name: 'Papaya',
    matches: record => record.sourceType !== 'retailer' && /^Papaya\b.*Ripe/i.test(record.description || ''),
    notes: 'Priced by whole fruit weight; peel and seeds are not deducted.',
  },
  'Sweet potato, yellow': {
    name: 'Sweet potato, w/ sugar, fried',
    matches: record => /\bcamote\b.*1\s?kg/i.test(record.description || ''),
    // Partial only for the fried version, where sugar and oil are missing.
    plainItem: true,
    notes: 'Sweet potato colour is not specified by the retailer.',
  },
  Okra: {
    name: 'Okra, boiled',
    matches: record => /okra/i.test(record.description || ''),
  },
  'Kangkong leaves': {
    name: 'Swamp cabbage lvs, boiled',
    matches: record => /kangkong/i.test(record.description || ''),
  },
  'Banana heart': {
    name: 'Banana heart, butuan, boiled',
    matches: record => /puso ng saging/i.test(record.description || ''),
    notes: 'Banana variety is not specified by the retailer.',
  },
  'Tamarind, unripe': {
    name: 'Tamarind, unripe, boiled',
    matches: record => /tamarind/i.test(record.description || ''),
    notes: 'Ripeness is not specified by the retailer.',
  },
};

export function rawPurchaseReferences(name, records) {
  const mapping = RAW_PURCHASES[name];
  if (!mapping) return [];
  return records.filter(record => record.name === mapping.name && record.unit === 'kg' && (!record.partial || mapping.plainItem) && mapping.matches(record)).map(record => ({
    ...record, name, partial: false, estimateType: 'raw purchase reference', notes: mapping.notes || '',
    conversionNote: 'Price matched to the listed uncooked ingredient. Quantities are raw purchase inputs; no cooked-to-raw yield conversion is used. Cooking water, fuel and preparation costs are excluded.',
  }));
}
