import { ViewTransition } from "react";

// template.tsx remounts on every navigation, so the page enters/exits inside the router's transition.
// Header and nav live in the layout and stay put. Timing and reduced motion: app/globals.css (.page).
// Only enter/exit animate: a Suspense boundary resolving inside the page is an "update", and animating
// it made the browser time out the transition (TimeoutError) when a section took seconds to stream in.
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition default="none" enter="page" exit="page">
      {children}
    </ViewTransition>
  );
}
