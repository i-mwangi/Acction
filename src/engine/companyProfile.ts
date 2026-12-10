// Display only supplied public links. Never turn a company name into a guessed URL.
export function publicCompanyUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim() || value.length > 1000) return;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value.trim()) ? value.trim() : `https://${value.trim()}`);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.')) return;
    return url.toString();
  } catch { return; }
}
export function companyLinkedInUrl(value: unknown) {
  const link = publicCompanyUrl(value);
  if (!link) return;
  const url = new URL(link);
  return /^(?:[a-z]{2,3}\.|www\.)?linkedin\.com$/.test(url.hostname) && /^\/company\/[^/]+/.test(url.pathname) ? link : undefined;
}
