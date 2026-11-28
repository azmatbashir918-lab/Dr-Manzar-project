// Only allow return paths within the current language on this website.
export function returnPath(search, lang) {
  const value = new URLSearchParams(search).get('next');
  if (!value || value.includes('\\') || /[\u0000-\u001f]/.test(value)) return null;
  try {
    const url = new URL(value, 'https://reader.invalid');
    if (url.origin !== 'https://reader.invalid' || !value.startsWith(`/${lang}/`) || !url.pathname.startsWith(`/${lang}/`)) return null;
    if (/^\/(en|ur)\/(admin|login|sign-in|sign-up|forgot-password|reset-password|verify-email)(\/|$)/.test(url.pathname)) return null;
    return url.pathname + url.search + url.hash;
  } catch { return null; }
}
export function journeyLink(page, destination) {
  return page + (destination ? `?next=${encodeURIComponent(destination)}` : '');
}
