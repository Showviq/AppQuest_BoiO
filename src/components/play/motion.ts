"use client";

import { useEffect, useState } from "react";

/** True when things should not move (<html data-motion>, settings/a11y.ts). */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const read = () => setReduced(document.documentElement.dataset.motion !== "full");
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    return () => obs.disconnect();
  }, []);
  return reduced;
}
