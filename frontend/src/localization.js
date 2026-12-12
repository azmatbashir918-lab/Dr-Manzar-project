// Stored category keys stay unchanged so filtering and existing content remain compatible.
export const siteTerminology={en:{blogs:'Blogs',videos:'Travelogues',about:'About the Author'},ur:{blogs:'برقی صحافت',videos:'متحرک تصاویر',about:'تعارفِ مصنف'}};
const labels={Novels:'ناول',Novel:'ناول',Essays:'مضامین',Essay:'مضمون',Travel:'سفرنامے','Social & Culture':'معاشرہ اور ثقافت',Literature:'ادب',Humour:'مزاح',Humor:'مزاح',Culture:'ثقافت',Society:'معاشرہ',Personal:'ذاتی',Poetry:'شاعری',History:'تاریخ',draft:'مسودہ',published:'شائع شدہ',archived:'محفوظ شدہ',owner:'مالک',editor:'مدیر',reader:'قاری',contact:'عمومی رابطہ',speaking:'دعوتِ خطاب',new:'نیا',closed:'بند',pending:'تصدیق کا منتظر',paid:'ادا شدہ',failed:'ادائیگی نامکمل',refunded:'رقم واپس',partially_refunded:'جزوی رقم واپس'};
const categoryAliases={ghazal:'غزل',ghazals:'غزلیں',fiction:'افسانہ',biography:'سوانح',autobiography:'خودنوشت'};
export const localizedLabel=(value,lang)=>lang==='ur'?(labels[value]||categoryAliases[value?.toLowerCase()]||Object.entries(labels).find(([key])=>key.toLowerCase()===value?.toLowerCase())?.[1]||value):value;
export const languageLabel=(value,lang)=>value==='ur'?'اردو':lang==='ur'?'انگریزی':'English';
const errors={
  'Could not verify account security details':'پاس ورڈ یا تصدیقی کوڈ درست نہیں۔ ایپ کا نیا کوڈ یا غیر استعمال شدہ بازیابی کوڈ درج کریں۔',
  'Sign in again to change security settings':'حفاظتی ترتیبات بدلنے کے لیے دوبارہ سائن اِن کریں۔',
  'Two-factor authentication is already enabled':'دو مرحلوں کی تصدیق پہلے سے فعال ہے۔',
  'Two-factor authentication is not enabled':'دو مرحلوں کی تصدیق اس وقت بند ہے۔',
  'Cannot reach the server. Please try again shortly.':'سرور سے رابطہ نہیں ہو سکا۔ کچھ دیر بعد دوبارہ کوشش کریں۔',
  'Invalid credentials':'ای میل یا پاس ورڈ درست نہیں۔',
  'Verify your email first':'پہلے اپنی ای میل کی تصدیق کریں۔',
  'Sign in required':'جاری رکھنے کے لیے سائن اِن کریں۔',
  'Invalid, expired or unavailable code. Request a new code if needed.':'کوڈ درست نہیں، اس کی مدت ختم ہو چکی ہے یا دستیاب نہیں۔ نیا کوڈ حاصل کریں۔',
  'Invalid or expired reset authorization':'پاس ورڈ تبدیل کرنے کی مہلت ختم ہو گئی ہے۔ نیا کوڈ حاصل کریں۔',
  'Invalid CSRF token':'درخواست کی تصدیق نہیں ہو سکی۔ صفحہ دوبارہ لوڈ کر کے کوشش کریں۔',
  'Content not found':'مطلوبہ تحریر دستیاب نہیں۔',
  'Order not found':'مطلوبہ آرڈر نہیں ملا۔',
  'Staff access required':'منتظم کی اجازت درکار ہے۔',
  'Owner access required':'مالک کی اجازت درکار ہے۔',
  'Admin two-factor verification required. Sign in again.':'منتظم کی دو مرحلوں کی تصدیق ضروری ہے۔ دوبارہ سائن اِن کریں۔',
  'Credentials changed. Sign in again.':'اکاؤنٹ کی معلومات بدل گئی ہیں۔ دوبارہ سائن اِن کریں۔',
  'Service temporarily unavailable':'سروس عارضی طور پر دستیاب نہیں۔ کچھ دیر بعد دوبارہ کوشش کریں۔',
  'The server is temporarily unavailable.':'سرور عارضی طور پر دستیاب نہیں۔ کچھ دیر بعد دوبارہ کوشش کریں۔',
  'Unexpected checkout address':'ادائیگی کا صفحہ نہیں کھل سکا۔ دوبارہ کوشش کریں۔',
  'Invalid or expired two-factor challenge. Sign in again.':'دو مرحلوں کی تصدیق کی مہلت ختم ہو گئی ہے۔ دوبارہ سائن اِن کریں۔',
  'Invalid or already-used two-factor code':'تصدیقی کوڈ درست نہیں یا پہلے استعمال ہو چکا ہے۔ اپنی ایپ کا نیا کوڈ درج کریں۔',
  'Account unavailable':'اکاؤنٹ دستیاب نہیں۔ مدد کے لیے رابطہ کریں۔',
  'You already own this book. Open My Library to download it.':'آپ یہ کتاب پہلے خرید چکے ہیں۔ ڈاؤن لوڈ کے لیے میری لائبریری کھولیں۔',
  'You already own this article. Open My Articles to read it.':'آپ یہ مضمون پہلے خرید چکے ہیں۔ پڑھنے کے لیے میرے مضامین کھولیں۔',
  'Book not found':'مطلوبہ کتاب نہیں ملی۔',
  'Article not found':'مطلوبہ مضمون نہیں ملا۔',
  'Book is not available for digital purchase':'یہ کتاب ڈیجیٹل خریداری کے لیے دستیاب نہیں۔',
  'Article is not available for purchase':'یہ مضمون خریداری کے لیے دستیاب نہیں۔',
  'Stripe test checkout and its webhook must both be configured':'آزمائشی ادائیگی ابھی تیار نہیں۔ کچھ دیر بعد دوبارہ کوشش کریں۔',
  'Checkout unavailable; order retained for reconciliation':'ادائیگی کا صفحہ دستیاب نہیں۔ آپ کا آرڈر محفوظ ہے۔ آرڈر کی حالت دیکھیں یا مدد کے لیے رابطہ کریں۔',
  'Purchased edition not found':'خریدا ہوا نسخہ دستیاب نہیں۔ اپنے آرڈر کی حالت دیکھیں۔',
  'Your purchased file is temporarily unavailable. Please contact support.':'خریدی ہوئی فائل عارضی طور پر دستیاب نہیں۔ مدد کے لیے رابطہ کریں۔',
  'Download link expired, used or unavailable. Create a new link from your library.':'ڈاؤن لوڈ لنک کی مدت ختم ہو گئی ہے یا استعمال ہو چکا ہے۔ اپنی لائبریری سے دوبارہ ڈاؤن لوڈ کریں۔',
  'Sign in again to download':'ڈاؤن لوڈ کے لیے دوبارہ سائن اِن کریں۔',
  'Narration is required to publish this language':'اس زبان میں اشاعت کے لیے آڈیو ریکارڈنگ شامل کریں۔',
  'At least one language is required':'کم از کم ایک زبان میں مواد شامل کریں۔',
  'Paid articles require full text in each included language':'ہر شامل زبان میں مضمون کی مکمل تحریر درج کریں۔',
  'Paid articles require a price and currency':'مضمون کی قیمت اور کرنسی درج کریں۔',
  'Digital sale requires priceMinor and currency':'ڈیجیٹل خریداری کے لیے قیمت اور کرنسی درج کریں۔',
  'Publish digital books only after attaching a private PDF edition':'شائع کرنے سے پہلے کتاب کا نجی PDF نسخہ منسلک کریں۔',
  'Paid articles require private narration uploads for each language. Re-upload public recordings using the paid article upload.':'ہر زبان کی آڈیو خریداروں کے لیے مخصوص اپ لوڈ کے ذریعے شامل کریں۔ بامعاوضہ مضمون میں پہلے سے عوامی آڈیو کا لنک استعمال نہیں کیا جا سکتا۔',
};
export function localizedError(message,lang){
  if(lang==='ur'&&message?.startsWith('Administrator access required'))return 'اس حصے کے لیے منتظم کی اجازت درکار ہے۔ قارئین اپنے سائن اِن صفحے سے داخل ہوں۔';
  if(lang!=='ur'||typeof message!=='string'||!/[A-Za-z]/.test(message))return message;
  if(errors[message])return errors[message];
  if(message.includes(' · '))return message.split(' · ').map(part=>localizedError(part,lang)).join(' ۔ ');
  const detail=message.match(/^([^:]+): (.+)$/);
  if(detail&&errors[detail[2]]){
    const language=detail[1].split('.').find(key=>key==='en'||key==='ur');
    return (language?languageLabel(language,lang)+': ':'')+errors[detail[2]];
  }
  // Keep backend details available in English; do not expose untranslated validation internals in Urdu.
  if(!/[\u0600-\u06ff]/.test(message))return 'درخواست مکمل نہیں ہو سکی۔ درج کردہ معلومات اور ضروری فائلیں جانچیں، پھر دوبارہ کوشش کریں۔';
  return message;
}
