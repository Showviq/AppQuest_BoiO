"use client";

import { useEffect, useState } from "react";

/** Tailwind's xl, where the right rail appears: on narrower screens it is only hidden, and must not ask the server. */
const RAIL_SHOWN = "(min-width: 80rem)";

export function useRailShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(RAIL_SHOWN);
    const update = () => setShown(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return shown;
}
