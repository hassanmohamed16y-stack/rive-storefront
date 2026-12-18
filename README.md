# RIVÉ Store — Storefront

واجهة متجر RIVÉ مبنية بـ Next.js (App Router) + TypeScript (strict) + Tailwind CSS + Vitest.

التوثيق: [docs/INDEX.md](docs/INDEX.md). الصفحات الفعلية تحت `app/` (الرئيسية، shop، product، cart، checkout، orders، track، categories، collections، offers، search، about، contact، pages، under-200) مع مسارات API داخلية تحت `app/api/`.

## التشغيل المحلي

```bash
# 1) تثبيت الاعتمادات
npm install

# 2) إعداد المتغيرات
cp .env.example .env.local
# عدّل NEXT_PUBLIC_API_URL ليشير إلى الباك إند (بدون / في الآخر)

# 3) التشغيل
npm run dev
```

ثم افتح http://localhost:3000

## متغيرات البيئة

الملف النموذجي: `.env.example` (يُنسخ إلى `.env.local`). القيم هنا أمثلة غير سرية.

| المتغير | مطلوب؟ | الوصف |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | نعم | عنوان الـ API الأساسي بدون `/` في الآخر (مثال: `https://api.example.com`). يُضاف إليه `/api/v1` تلقائيًا. |
| `API_INTERNAL_URL` | لا | على الخادم فقط: عنوان داخلي للوصول للـ API (مثال: `http://backend:3000`)؛ يرجع إلى `NEXT_PUBLIC_API_URL` عند غيابه. |
| `NEXT_PUBLIC_SITE_URL` | لا | عنوان المتجر العام (روابط المشاركة وsitemap وأصول مسموحة). الافتراضي `https://riveeg.com`. |
| `NEXT_PUBLIC_SEND_UTM` | لا | `true` يرسل بيانات UTM الحملات. |
| `NEXT_PUBLIC_PAYMENT_REDIRECT_HOSTS` | لا | نطاقات إضافية مسموح التحويل إليها للدفع. |
| `REVALIDATE_SECRET` | لا (**سر**) | يفعّل `POST /api/revalidate` (16 حرفًا على الأقل) ويجب أن يطابق `STORE_REVALIDATE_SECRET` في الباك إند؛ غيابه = المسار يردّ 404. |
| `GUEST_TRUST_PROXY_HOPS` | لا | عدد وسائط الـ proxy الموثوقة لقراءة `X-Forwarded-For` (1–5، الافتراضي 1). |
| `GUEST_SESSION_SECRET` | نعم (في الإنتاج) | سرّ ≥ 32 حرفًا (خادم فقط) لتوقيع معرّف جلسة الضيف بـ HMAC؛ مطلوب في الإنتاج: بدونه يرد المتجر بـ 503 على كل مسارات الضيف (setup.sh و update.sh في الباك إند يولّدانه). بعد ضبطه تُقبل المعرّفات الموقّعة فقط. |
| `CSP_NONCE` | لا (وقت البناء) | يضبط سياسة السكربتات: غير مضبوط = كما هو (يسمح `unsafe-inline`)؛ `report` = سياسة nonce تُرسل كـ Report-Only دون حظر؛ `true` = سياسة nonce مفروضة. يُقرأ عند `next build` ويتطلب إعادة بناء؛ كل صفحة تُرسم لكل طلب في الوضعين. التفاصيل: `docs/CSP_ROLLOUT.md`. |
| `BUDGET_JS_GZIP_KB` | لا (CI) | ميزانية حجم JS المضغوط لـ `scripts/check-bundle-budget.mjs` (الافتراضي 260). |

ممنوع وضع أي أسرار في الكود أو في متغيرات `NEXT_PUBLIC_*` (تُضمَّن في ملفات المتصفح).

## هيكل المشروع

```
app/                  # صفحات App Router ومسارات api/ الداخلية (revalidate وغيرها)، layout.tsx، error/not-found، sitemap وrobots
components/           # مكونات الواجهة (header، footer، cart-*، checkout-form، order-*...) مع __tests__/
lib/                  # منطق نقي: api.ts (عميل fetch + ApiError)، money.ts، cart.ts، guest-*.ts، csp.ts، seo.ts، utm.ts، ... مع __tests__/
contracts/            # نسخة عقد الـ API من الباك إند (يفحصها CI)
scripts/              # ci-stub-api.mjs، check-bundle-budget.mjs، check-doc-links.mjs، e2e-preflight.mjs
tests-e2e/            # اختبارات Playwright (readonly وorders)
tests-setup/          # إعداد اختبارات Vitest
docs/                 # التوثيق (ابدأ بـ docs/INDEX.md)
```

## الأوامر

| الأمر | الوصف |
| --- | --- |
| `npm run dev` | تشغيل محلي |
| `npm run build` | بناء للإنتاج (يحتاج `NEXT_PUBLIC_API_URL` يجيب ردًّا؛ في CI يُستعمل `scripts/ci-stub-api.mjs`) |
| `npm run start` | تشغيل نسخة الإنتاج |
| `npm run typecheck` | فحص الأنواع (`tsc --noEmit`) |
| `npm run lint` | فحص ESLint |
| `npm run test` | اختبارات Vitest مرة واحدة |
| `npm run test:watch` | اختبارات في وضع المراقبة |
| `npm run verify:contracts` | اختبارات العقد مع الباك إند |
| `npm run check:docs` | روابط التوثيق سليمة |
| `npm run check` | الفحص الموحَّد قبل أي PR: `format:check` ثم `check:docs` ثم `typecheck` ثم `lint` ثم `test` (شرح كل سكربت في `scripts/README.md`) |
| `npm run e2e:readonly` / `e2e:orders` / `e2e:preflight` | اختبارات Playwright (تحتاج بيئة؛ انظر `playwright.config.ts`) |

## التنسيق (Prettier)
الكود منسَّق بـ Prettier (اقتباس مزدوج، عرض 120، فاصلة أخيرة، LF): `npm run format` للإصلاح و`npm run format:check` للفحص (داخل `npm run check`). الـ commit الذي أعاد تنسيق كل الكود مسجَّل في `.git-blame-ignore-revs`؛ لكي يتجاوزه `git blame` شغّل مرة واحدة:

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

## ملاحظات

- الأسعار تصل من الـ API كـ Decimal strings وتُحوَّل لقروش (أعداد صحيحة) بدون float — انظر `lib/money.ts`.
- السلة تخزن `unitPriceCents` للعرض فقط؛ الدفع يجب أن يعتمد على أسعار الباك إند دائمًا.
- فشل أي طلب API يرمي `ApiError` حقيقي (status + message) — لا بيانات وهمية ولا fallback صامت.
