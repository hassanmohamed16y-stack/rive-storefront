# مرشّحو الحذف غير المؤكَّدين (rive-store)

> knip وdepcheck يعطيان مرشّحين لا أحكامًا. آخر فحص: المرحلة 1، على `6ef4e52`. لم يُحذف شيء في هذا الريبو.

## مرشّحون ولماذا لم يُحذفوا
| المرشّح | لماذا لم يُحذف |
|---|---|
| `public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` (بقايا قالب create-next-app) | لا مرجع باسمها في أي ملف (`git grep -n -E "(file\|globe\|next\|vercel\|window)\.svg"` فارغ). **لكن** حذفها يفرغ مجلد `public/` كله فيختفي من git، و`rive-backend/deploy/dockerfiles/store.Dockerfile` يفعل `COPY --from=build /app/public ./public` فيفشل بناء الصورة. حذفها يحتاج تغييرًا مرافقًا (ملف يُبقي المجلد أو تعديل الـ Dockerfile في ريبو آخر) فأُجِّل |
| `tests-e2e/*` | تُحمَّل عبر `playwright.config.ts` (`testDir`) وتشغّلها `.github/workflows/e2e.yml` |
| `@tailwindcss/postcss` (devDependency) | يُحمَّل بالاسم من `postcss.config.mjs` |
| exports غير مستورَدة: `lib/checkout.ts: EGYPTIAN_PHONE_PATTERN`, `lib/guest-proxy.ts: ORDER_TOKEN_HEADER, routeClassOf, isLoopbackIp`, `lib/guest-session.ts: GUEST_COOKIE_MAX_AGE_SECONDS, withEntry, isStorable`, `lib/payment-redirect.ts` (2 ثوابت)، `lib/shrink-image.ts: MAX_UPLOAD_BYTES`، وأنواع في `lib/types.ts` | قد تكون مستعملة في الاختبارات؛ تُسحب فقط عند تعديل الملف لسبب آخر |
