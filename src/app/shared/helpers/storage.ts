// localStorage can throw (privacy modes, blocked storage, full quota).
// These helpers swallow that, so saved settings just last for the session instead.

export function readString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

// undefined when missing or unparseable; callers still validate the shape
export function readJson(key: string): unknown {
  const raw = readString(key);
  if (!raw) {
    return undefined;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function writeJson(key: string, value: unknown): void {
  writeString(key, JSON.stringify(value));
}
