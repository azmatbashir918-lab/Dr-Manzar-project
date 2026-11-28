export const blankContent = () => ({ slug: '', status: 'draft', category: '', digitalAvailable: false, featured: false, paid: false,
  translations: { en: { title: '', summary: '', body: '', audioUrl: '' }, ur: { title: '', summary: '', body: '', audioUrl: '' } } });

export function contentPayload(item) {
  const { id, kind, createdAt, updatedAt, ...data } = item;
  return { ...data, translations: { ...blankContent().translations, ...data.translations } };
}

export function normalizeSlug(value, finish = true) {
  const slug = value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/(^|-)\p{M}+/gu, '$1').replace(/^-+/, '');
  const limited = slug.slice(0, 120).replace(/[\uD800-\uDBFF]$/, '');
  const result=finish ? limited.replace(/-+$/, '') : limited;
  // Symbol-only names still receive a stable, URL-safe address.
  return result || (value.trim() ? 'page-'+Array.from(value.trim()).map(char=>char.codePointAt(0).toString(16)).join('-').slice(0,110).replace(/-+$/,'') : '');
}

export function cleanContent(form) {
  const data = structuredClone(form);
  data.slug = normalizeSlug(data.slug.trim() || data.translations.en?.title?.trim() || data.translations.ur?.title?.trim() || '');
  if (!data.slug) throw new Error('Enter a page name or a title before saving.');
  data.status = 'draft';
  if(data.paid&&!data.currency)data.currency='usd';
  for (const lang of ['en', 'ur']) {
    const variant = data.translations[lang];
    if (!variant.title.trim()) {
      if (variant.preview?.trim() || variant.summary.trim() || variant.body.trim() || variant.audioUrl.trim()) {
        throw new Error(lang === 'ur' ? 'اردو مواد محفوظ کرنے کے لیے عنوان درج کریں۔' : 'Enter an English title before saving this translation.');
      }
      delete data.translations[lang];
      continue;
    }
    if (!variant.audioUrl) delete variant.audioUrl;
  }
  for (const key of ['coverUrl', 'videoUrl', 'publicationYear', 'priceMinor', 'currency']) if (data[key] === '' || data[key] == null) delete data[key];
  return data;
}
