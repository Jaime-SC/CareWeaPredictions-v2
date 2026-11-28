import type { Metadata } from "next";
import { EmptyScreen } from "@/components/empty-screen";

export const metadata: Metadata = { title: "Salud del modelo" };

export default function Page() {
  return <EmptyScreen title="Salud del modelo" empty="Sin diagnóstico aún" note="Aquí vas a ver CLV, calibración y drawdown del modelo." />;
}
