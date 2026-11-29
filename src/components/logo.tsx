// Boi-O logo (public/brand). Two images swap with the theme in CSS (.logo-ink /
// .logo-cream in globals.css) so there is no flash before hydration.
/* eslint-disable @next/next/no-img-element */

export function Logo({ className = "h-12" }: { className?: string }) {
  return (
    <span className={`inline-block ${className}`} role="img" aria-label="Boi-O">
      <img src="/brand/logo-ink.png" alt="" width={706} height={443} className="logo-ink h-full w-auto" />
      <img src="/brand/logo-cream.png" alt="" width={706} height={443} className="logo-cream h-full w-auto" />
    </span>
  );
}
