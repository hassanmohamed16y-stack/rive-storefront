interface MaintenancePageProps {
  storeName?: string;
}

export function MaintenancePage({ storeName = "RIVÉ" }: MaintenancePageProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-3xl font-bold tracking-wide text-rive-brown">{storeName}</h1>
      <p className="text-lg font-semibold text-rive-brown">المتجر تحت الصيانة حاليًا</p>
      <p className="max-w-md text-sm text-rive-brown/80">نعمل على تحسين تجربتك. برجاء المحاولة مرة أخرى لاحقًا.</p>
    </main>
  );
}
