// accents and other combining marks dropped: 'Niccolò' -> 'Niccolo', 'Māia' -> 'Maia'
// NFKD also splits compatibility forms (ligatures, full-width letters) into plain ones
export function stripDiacritics(value: string): string {
  return value.normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

// the single source of URL ids: data ids and {@tag} links both use this, so they always match
export function slugify(value: string | null | undefined): string {
  return stripDiacritics(String(value ?? '').replace(/<[^>]*>/g, '')) // strip markup (styled item names), then accents
    .toLowerCase()
    .replace(/['’]/g, '') // apostrophes join words rather than split them
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
