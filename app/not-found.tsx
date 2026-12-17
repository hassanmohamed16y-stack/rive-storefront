import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <span className="font-cinzel text-6xl font-bold text-primary">404</span>
      <h1 className="mt-4 text-2xl font-bold text-rive-text sm:text-3xl">الصفحة غير موجودة</h1>
      <p className="mt-2 text-base text-rive-text-soft">عذراً، لم نتمكن من العثور على الصفحة التي تبحثين عنها.</p>
      <Link
        href="/"
        className="mt-8 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
      >
        العودة للرئيسية
      </Link>
    </main>
  );
}
