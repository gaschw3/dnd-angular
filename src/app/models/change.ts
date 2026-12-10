export type ChangeType = 'buff' | 'nerf' | 'change';

export function normalizeChangeType(value: unknown): ChangeType | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === 'buff' || normalized === 'nerf' || normalized === 'change') {
    return normalized;
  }
  return undefined;
}
