export const AUTHOR_NAMES = Object.freeze({en:'Dr/Surgeon Manzar Ul Haque',ur:'جراح منظر الحق'});
export const AUTHOR_FIELDS = [
  ['qualifications','Qualifications','تعلیمی قابلیت'],
  ['professionalExperience','Professional experience','پیشہ ورانہ تجربہ'],
  ['literaryContributions','Literary contributions','ادبی خدمات'],
  ['achievements','Achievements','اعزازات اور کامیابیاں'],
];
export const authorName = (item,lang='en') => item?.translations?.[lang]?.authorName?.trim() || AUTHOR_NAMES[lang] || AUTHOR_NAMES.en;
export function notifyAuthorPublished(){
  window.dispatchEvent(new Event('manzar-author-published'));
  try{localStorage.setItem('manzar-author-updated',String(Date.now()));}catch{}
}
