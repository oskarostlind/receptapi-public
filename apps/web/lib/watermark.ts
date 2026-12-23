/**
 * Per-key fingerprint in API responses.
 *
 * The implementation is not published, because knowing how the fingerprint is
 * applied makes it easy to remove. This version returns every recipe unchanged,
 * which is also what production does when no secret is configured.
 */
export function watermarkListItem<T>(item: T, keyId: number | null): T {
  void keyId;
  return item;
}

export function watermarkRecipe<T>(recipe: T, keyId: number | null): T {
  void keyId;
  return recipe;
}
