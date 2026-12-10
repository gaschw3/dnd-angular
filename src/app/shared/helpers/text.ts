// accents and other combining marks dropped: 'Niccolò' -> 'Niccolo', 'Māia' -> 'Maia'
// NFKD also splits compatibility forms (ligatures, full-width letters) into plain ones
export function stripDiacritics(value: string): string {
  return value.normalize('NFKD').replace(/[̀-ͯ]/g, '');
}
