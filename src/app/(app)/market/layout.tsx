import { notFound } from "next/navigation";

// The marketplace (layer 2, D-035) is off for now (D-048): its pages answer 404 and nothing links here.
// Delete this file to bring it back, with the nav, More and routes.ts entries.
export default function MarketLayout(): never {
  notFound();
}
