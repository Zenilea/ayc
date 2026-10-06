/** Use a singular noun for one item and a plural noun for every other count. */
export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function matchingCardsLabel(count: number): string {
  return pluralize(count, 'matching card');
}
