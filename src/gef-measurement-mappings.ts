/**
 * Generate a translation key from a description string
 * Converts "End depth of penetration test" → "endDepthOfPenetrationTest"
 */
export function descriptionToKey(description: string): string {
  return description
    .split(/[\s,()/-]+/) // Split on spaces, commas, parentheses, slashes, hyphens
    .filter((word) => word.length > 0)
    .map((word, index) => {
      // Lowercase first word, capitalize rest
      if (index === 0) {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join("");
}

/**
 * Get translation key for a MEASUREMENTVAR ID
 * Uses the English description from metadata to generate a camelCase key
 */
export function getMeasurementVarKey(
  id: number,
  metadata: Record<number, { description: string }>,
): string | null {
  const item = metadata[id];
  if (!item) {
    return null;
  }
  return descriptionToKey(item.description);
}

/**
 * Get translation key for a MEASUREMENTTEXT ID
 * Uses the English description from metadata to generate a camelCase key
 *
 * The spec gives some descriptions to several ids: 22 and 23 are both "remarks".
 * The first has the plain key, the next ones are numbered: "remarks2".
 */
export function getMeasurementTextKey(
  id: number,
  metadata: Record<number, { description: string }>,
): string | null {
  const item = metadata[id];
  if (!item) {
    return null;
  }
  // Integer keys are in ascending order
  const sameDescription = Object.keys(metadata).filter(
    (other) => metadata[Number(other)]?.description === item.description,
  );
  const position = sameDescription.indexOf(String(id));
  const key = descriptionToKey(item.description);
  return position > 0 ? `${key}${position + 1}` : key;
}
