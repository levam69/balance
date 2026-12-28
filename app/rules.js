// A rule only applies on the next purchase. Keep the original bank information.
export const sellerKey = name => String(name || '').toLocaleLowerCase('ru').trim().replace(/\s+/gu, ' ');
export function categoryRule(s, name) {
  const key = sellerKey(name);
  return s.merchantRules?.find(r => sellerKey(r.name) === key)?.category || '';
}
export function learn(s, name, category) {
  if (!name.trim() || !category.trim()) return;
  s.merchantRules = (s.merchantRules || []).filter(r => sellerKey(r.name) !== sellerKey(name));
  s.merchantRules.push({name: name.trim(), category: category.trim()});
}
export const rememberBox = '<label class="remember wide"><input type="checkbox" name="remember">Запомнить категорию для новых покупок с этим названием</label>';
