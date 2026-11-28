/**
 * Generates a unique identifier (UUID v4).
 * Works in both main and renderer processes.
 */
export function generateId(): string {
  return crypto.randomUUID();
}
