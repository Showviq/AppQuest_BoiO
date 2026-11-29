"use client";

// Small shared pieces for groups and book clubs.

import { BadgeCheck, Check, Clock, Crown, ShieldCheck } from "lucide-react";
import { useNum, useT } from "@/components/i18n";
import type { MemberState } from "@/components/social/community-store";
import { Badge, Button } from "@/components/ui";
import type { ClubSection } from "@/lib/mock/clubs";
import type { GroupKind, Room } from "@/lib/mock/social";

export function GroupIcon({ room, size = "size-12 text-xl" }: { room: Pick<Room, "name">; size?: string }) {
  return (
    <div aria-hidden className={`grid shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-forest ${size}`}>
      {[...room.name][0]}
    </div>
  );
}

export function useKind() {
  const t = useT();
  return (k: GroupKind) =>
    ({
      topic: t("Topic", "বিষয়"),
      genre: t("Genre", "ধরন"),
      author: t("Author", "লেখক"),
      place: t("Place", "জায়গা"),
    })[k];
}

/** Admin / Moderator / Host badge. */
export function RoleBadge({ role, club = false }: { role: "admin" | "mod"; club?: boolean }) {
  const t = useT();
  if (role === "admin")
    return (
      <Badge tone="gold">
        <Crown size={12} aria-hidden /> {club ? t("Host", "হোস্ট") : t("Admin", "অ্যাডমিন")}
      </Badge>
    );
  return (
    <Badge tone="forest">
      <ShieldCheck size={12} aria-hidden /> {t("Mod", "মডারেটর")}
    </Badge>
  );
}

export function OfficialBadge({ by }: { by: string }) {
  const t = useT();
  return (
    <Badge tone="solid">
      <BadgeCheck size={12} aria-hidden /> {t("Official", "অফিসিয়াল")}
      <span className="sr-only"> · {by}</span>
    </Badge>
  );
}

/** Join / Request / Requested / Joined, or a role badge when I run it. */
export function JoinButton({
  state,
  request,
  full = false,
  club = false,
  onClick,
  className = "",
}: {
  state: MemberState;
  request?: boolean;
  full?: boolean;
  club?: boolean;
  onClick: () => void;
  className?: string;
}) {
  const t = useT();
  if (state === "admin") return <RoleBadge role="admin" club={club} />;
  const on = state !== "none";
  return (
    <Button
      size="sm"
      variant={on ? "outline" : "primary"}
      onClick={onClick}
      aria-pressed={on}
      disabled={!on && full}
      className={`shrink-0 px-3.5 ${className}`}
    >
      {state === "member" || state === "mod" ? (
        <>
          <Check size={15} aria-hidden /> {t("Joined", "যুক্ত")}
        </>
      ) : state === "requested" ? (
        <>
          <Clock size={15} aria-hidden /> {t("Requested", "অনুরোধ গেছে")}
        </>
      ) : full ? (
        t("Full", "পূর্ণ")
      ) : request ? (
        t("Request", "অনুরোধ")
      ) : (
        t("Join", "যোগ দিন")
      )}
    </Button>
  );
}

/** Week label and reading range for a club section. */
export function useSection() {
  const t = useT();
  const num = useNum();
  return (s: ClubSection, i: number) => {
    const range = s.to ? `${num(s.from)}–${num(s.to)}` : `${num(s.from)}–${t("end", "শেষ")}`;
    const unit = { ch: t("Ch.", "অধ্যায়"), poem: t("Poems", "কবিতা"), page: t("Pages", "পৃষ্ঠা") }[s.unit];
    return { week: t(`Week ${i + 1}`, `সপ্তাহ ${num(i + 1)}`), part: `${unit} ${range}` };
  };
}
