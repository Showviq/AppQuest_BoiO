// Accessibility prefs: stored in localStorage, applied as data-* attributes on <html>.
// The pre-paint script in app/layout.tsx applies the same keys before hydration.
//
// Motion: <html data-motion> is what CSS and motionOK() read, never the media query itself, because Windows
// reports "reduce" for everyone who turned its animation effects off, often only for speed. "system" follows
// it with soft fades ("reduce"); a reader may say "on" ("full") or "off" (nothing moves) here.

export type TextSize = "sm" | "md" | "lg" | "xl";
export type Motion = "system" | "on" | "off";
export type A11y = { font: boolean; contrast: boolean; text: TextSize; motion: Motion };

export const A11Y_KEY = "boio-a11y";
export const a11yDefaults: A11y = { font: false, contrast: false, text: "md", motion: "system" };

export function loadA11y(): A11y {
  try {
    const saved = { ...a11yDefaults, ...JSON.parse(localStorage.getItem(A11Y_KEY) || "{}") };
    // Saved as a switch ("reduce motion") before there were three choices.
    if (typeof saved.motion === "boolean") saved.motion = saved.motion ? "off" : "system";
    return saved;
  } catch {
    return a11yDefaults;
  }
}

export function applyA11y(p: A11y) {
  const d = document.documentElement.dataset;
  if (p.font) d.font = "dyslexic";
  else delete d.font;
  if (p.contrast) d.contrast = "high";
  else delete d.contrast;
  if (p.text !== "md") d.text = p.text;
  else delete d.text;
  d.motion = p.motion === "off" ? "off" : p.motion === "on" || !matchMedia("(prefers-reduced-motion: reduce)").matches ? "full" : "reduce";
  try {
    localStorage.setItem(A11Y_KEY, JSON.stringify(p));
  } catch {}
}
