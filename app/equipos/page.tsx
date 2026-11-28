import type { Metadata } from "next";
import { EmptyScreen } from "@/components/empty-screen";

export const metadata: Metadata = { title: "Equipos" };

export default function Page() {
  return <EmptyScreen title="Equipos" empty="Sin perfiles aún" note="Aquí vas a ver la forma de cada equipo y cómo rinde de local y de visita." />;
}
