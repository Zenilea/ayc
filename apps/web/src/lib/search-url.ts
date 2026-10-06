export function searchUrl(query: string): string {
  const value = query.trim();
  if (!value) return '/search';
  return `/search?q=${encodeURIComponent(value)}`;
}
