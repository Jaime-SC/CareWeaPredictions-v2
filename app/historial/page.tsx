import type { Metadata } from "next";
import { EmptyScreen } from "@/components/empty-screen";

export const metadata: Metadata = { title: "Historial" };

export default function Page() {
  return <EmptyScreen title="Historial" empty="Sin apuestas a la vista" note="Aquí vas a ver cada apuesta registrada y cómo se liquidó." />;
}
