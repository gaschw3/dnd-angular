// Single source of URL ids: data ids and {@tag} links both use this, so they always match.
export function slugify(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '') // strip markup, e.g. styled item names
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // drop accents
    .toLowerCase()
    .replace(/['’]/g, '') // apostrophes join words rather than split them
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

