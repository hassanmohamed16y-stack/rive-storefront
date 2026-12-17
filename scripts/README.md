# السكربتات (`scripts/`)

| الملف | يفعل | يشغّله | خطير؟ |
|---|---|---|---|
| `check-doc-links.mjs` | يفشل إذا رابط Markdown مكسور أو ذُكر مسار `docs/...` غير موجود (`npm run check:docs`) | CI ومطوّر | لا (قراءة فقط) |
| `check-bundle-budget.mjs` | بعد `next build` يقيس حجم JavaScript (gzip) ويفشل فوق الميزانية 260 KB (`node scripts/check-bundle-budget.mjs`) | CI | لا (قراءة فقط) |
| `ci-stub-api.mjs` | خادم صغير يردّ على GET فقط ليتمكن `next build` من توليد الصفحات في CI (`node scripts/ci-stub-api.mjs 4599`). لا يختبر الباك إند الحقيقي، وكل ردوده تحمل الترويسة `x-ci-stub: build-only` | CI ومطوّر قبل `next build` | لا (محلي، منفذ محلي فقط) |
| `e2e-preflight.mjs` | يفحص بيئة اختبارات E2E قبل Playwright (يطبع أسماء المتغيرات فقط) ويرفض الأهداف الإنتاجية (`npm run e2e:preflight`) | CI ومطوّر | لا |

## الفحص الموحَّد
`npm run check` يشغّل بالترتيب: `check:docs` ثم `typecheck` ثم `lint` ثم `test`. هذه هي نفس الخطوات التي يشغّلها CI قبل البناء.
