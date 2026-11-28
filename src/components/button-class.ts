// Plain module (no "use client") so server components can style links as buttons.

import { extendTailwindMerge } from "tailwind-merge";

/**
 * Class joiner that lets later classes override earlier ones
 * (e.g. `buttonClass("ghost", "md", "text-danger")` really turns red).
 * Knows our custom font sizes so `text-2xs`/`text-body` aren't mistaken for colours.
 */
export const cn = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["2xs", "body"] }] } },
});

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

const buttonVariants: Record<ButtonVariant, string> = {
  primary: "bg-forest text-on-forest shadow-sm hover:shadow-md hover:brightness-110",
  secondary: "bg-forest-soft text-forest hover:brightness-95",
  outline: "border border-line bg-surface text-ink shadow-xs hover:border-line-strong hover:bg-surface-2",
  ghost: "text-ink hover:bg-surface-2",
  danger: "bg-danger text-surface shadow-sm hover:brightness-110",
};
const buttonSizes: Record<ButtonSize, string> = {
  xs: "min-h-8 px-3 text-xs",
  sm: "min-h-9 px-4 text-sm",
  md: "min-h-11 px-5 text-body",
  lg: "min-h-12 px-6 text-base",
};

/** Class string for links styled as buttons, so <Link> and <button> match. */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className = "") {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition select-none disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none aria-disabled:pointer-events-none aria-disabled:opacity-50",
    buttonVariants[variant],
    buttonSizes[size],
    className
  );
}
