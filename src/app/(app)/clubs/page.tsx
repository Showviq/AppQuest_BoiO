import { redirect } from "next/navigation";

// Book clubs live in Community → Book clubs. /clubs/[id] keeps the detail pages.
export default function Clubs() {
  redirect("/community?tab=clubs");
}
