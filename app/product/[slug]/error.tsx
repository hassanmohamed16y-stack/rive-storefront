"use client";

export default function ProductError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-16 text-center">
      <p className="text-lg font-semibold text-rive-brown">حدث خطأ أثناء تحميل المنتج</p>
      <p className="text-sm text-rive-brown/70">حاول مرة أخرى بعد قليل. لو المشكلة استمرت تواصل معنا.</p>
      <button
        type="button"
        onClick={() => reset()}
        className="rounded-xl bg-rive-brown px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-rive-brown-dark"
      >
        إعادة المحاولة
      </button>
    </main>
  );
}
