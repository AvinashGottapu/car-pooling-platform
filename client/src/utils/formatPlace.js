export function shortPlace(name) {
  if (typeof name !== 'string') return '';
  return name.split(',')[0].trim();
}
