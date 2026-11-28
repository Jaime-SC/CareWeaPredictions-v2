"use client";

import { ErrorState } from "@/components/error-state";

/** Anything the screens did not catch themselves. The header and navigation stay usable around it. */
export default function Error({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-6 md:px-8 md:pt-10">
      <ErrorState title="Algo falló al mostrar esta pantalla" note="No se registró ni se cambió nada." onRetry={retry} />
    </main>
  );
}
