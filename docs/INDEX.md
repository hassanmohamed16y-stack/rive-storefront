# فهرس وثائق rive-store

| لمن | الملف | ما فيه |
|---|---|---|
| المالك | [OWNER_BRANCH_PROTECTION.md](OWNER_BRANCH_PROTECTION.md) | خطوات حماية الفرع `main` من الموبايل |
| مهندس جديد | [../README.md](../README.md) | التشغيل المحلي، متغيرات البيئة، الأوامر |
| مهندس جديد | [GUEST_ACCESS.md](GUEST_ACCESS.md) | كيف يصل الضيف لطلباته (جلسة ضيف من جهة الخادم) وكيف تُختبر تحت الضغط |
| مهندس جديد | [GUEST_TOKEN_STORAGE.md](GUEST_TOKEN_STORAGE.md) | أين يُحفظ توكن الضيف ولماذا |
| المالك | [CSP_ROLLOUT.md](CSP_ROLLOUT.md) | خطة تشديد CSP (إزالة `unsafe-inline`) ومراحلها وقرار السعة |
| مهندس جديد | [HANDOVER.md](HANDOVER.md) | نسخة تسليم قصيرة لهذا الريبو (الأصل في الباك إند) |
| مهندس جديد | [MOCK_E2E.md](MOCK_E2E.md) | اختبارات المتصفح ضد API وهمي |
| مهندس جديد | [ACCESSIBILITY.md](ACCESSIBILITY.md) | فحص axe لإمكانية الوصول |
| مهندس جديد | [PERFORMANCE_MOBILE.md](PERFORMANCE_MOBILE.md) | قياس الأداء على الموبايل والشبكة البطيئة |
| أمان | [SCRIPT_INVENTORY.md](SCRIPT_INVENTORY.md) | جرد السكربتات الخارجية |
| صيانة | [CLEANUP_CANDIDATES.md](CLEANUP_CANDIDATES.md) | مرشّحو حذف لم يُؤكَّدوا بعد |

لا توجد وثائق تاريخية في هذا الريبو حاليًا (لا حاجة لمجلد `archive/`).
`npm run check:docs` يفشل عند رابط مكسور أو إشارة لملف `docs/...` غير موجود (ويعمل في CI).
