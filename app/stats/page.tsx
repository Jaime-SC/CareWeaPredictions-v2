import type { Metadata } from "next";
import { EmptyScreen } from "@/components/empty-screen";

export const metadata: Metadata = { title: "Stats" };

export default function Page() {
  return <EmptyScreen title="Stats" empty="Sin estadísticas aún" note="Aquí vas a ver ROI, yield y acierto por mercado." />;
}
