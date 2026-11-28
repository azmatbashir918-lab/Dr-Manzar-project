# Urdu interface wording review

Reviewed the Urdu interface across the public website, signup/sign-in and email-code screens, reader accounts, purchases, narration and the admin panel. Updated awkward literal wording and messages that did not clearly describe the action. English labels, API contracts and stored author content were not rewritten.

| Context | Previous wording | Reviewed wording |
| --- | --- | --- |
| Homepage registration button | قاری کا اکاؤنٹ بنائیں | اپنا اکاؤنٹ بنائیں |
| Empty purchased library | آپ کی کتابوں کا انتظار ہے | آپ کی لائبریری ابھی خالی ہے |
| Opening checkout | ادائیگی کھل رہی ہے… | ادائیگی کا صفحہ کھل رہا ہے… |
| Missing narration | آواز ابھی دستیاب نہیں | آڈیو ریکارڈنگ ابھی دستیاب نہیں۔ |
| Listen button | یہ صفحہ سنیں | آڈیو سنیں |
| Paid article badge | ادائیگی والا مضمون | بامعاوضہ مضمون |
| Admin workspace | مصنف کی ورک اسپیس | انتظامی پینل |
| Unpublish action | اشاعت ختم کریں | عوامی اشاعت روکیں |
| URL slug field | صفحے کا سلگ | صفحے کے لنک کا نام |
| Password mismatch | پاس ورڈ یکساں نہیں۔ | دونوں پاس ورڈ ایک جیسے نہیں ہیں۔ |

Other corrections clarify password reset, email-code requests, reloading account/order details, protected article text, purchase access, private audio and PDF uploads. Price fields now retain the minor-unit explanation and examples from their English labels. The protected paid-article editor explicitly asks for the complete article, rather than describing the field as an excerpt.

The email-code request message remains neutral about whether an account exists. Unpublishing is described as stopping public availability while retaining the draft. Legitimate literary terms such as قاری and قرأت remain where their meaning fits; the registration button uses the direct personal action instead.

The homepage signup button is covered by a browser check that follows it to `/ur/sign-up` and checks that the signup heading matches. The Urdu browser suite also checks public, reader and admin layouts at desktop and phone widths, purchases, downloads, Urdu draft publishing, language switching and missing translations.

Detailed replacement inventory: `output/urdu-copy-changes.json`. This covers interface wording; published literary translations still require author/editor review.

Validation: 36 frontend tests passed; all four Urdu browser tests passed, including desktop/phone layout and the corrected signup journey; production build passed. The actual localhost button was also checked without submitting registration details (`output/urdu-copy-button.png`).
