import { ViewTransition } from "react";

// template.tsx remounts on every navigation, so the page enters/exits inside the router's transition.
// Header and nav live in the layout and stay put. Timing and reduced motion: app/globals.css (.page).
export default function Template({ children }: { children: React.ReactNode }) {
  return <ViewTransition default="page">{children}</ViewTransition>;
}
