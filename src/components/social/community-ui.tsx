"use client";

// Small shared pieces for groups and book clubs.

import { BadgeCheck, Camera, Check, Clock, Crown, ImagePlus, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { ImageCropper, pickImage } from "@/components/image-cropper";
import { Sheet } from "@/components/sheet";
import { type MemberState, useCommunity } from "@/components/social/community-store";
import { useToast } from "@/components/toast";
import { Badge, Button } from "@/components/ui";
import type { ClubSection } from "@/lib/mock/clubs";
import type { GroupKind, Room } from "@/lib/mock/social";

/** The group's picture, or its initial on a tint. */
export function GroupIcon({ room, size = "size-12 text-xl" }: { room: Pick<Room, "name" | "avatar">; size?: string }) {
  if (room.avatar)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small data URL made on the device
      <img src={room.avatar} alt="" aria-hidden className={`shrink-0 rounded-2xl bg-surface-2 object-cover ${size}`} />
    );
  return (
    <div aria-hidden className={`grid shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-forest ${size}`}>
      {[...room.name][0]}
    </div>
  );
}

/**
 * The group picture with a camera button for its admin (D-028): pick an image, crop it square on
 * the device (same cropper as profile pictures), or remove it. Stored in this browser for the demo.
 */
export function EditableGroupIcon({ room, size, canEdit }: { room: Pick<Room, "id" | "name" | "avatar">; size?: string; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const { setPicture } = useCommunity();
  const [file, setFile] = useState<File | null>(null);
  const [menu, setMenu] = useState(false);
  if (!canEdit) return <GroupIcon room={room} size={size} />;
  const choose = async () => {
    setMenu(false);
    const f = await pickImage();
    if (f) setFile(f);
  };
  const item = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2";
  return (
    <div className="relative shrink-0">
      <GroupIcon room={room} size={size} />
      <button
        type="button"
        onClick={() => (room.avatar ? setMenu(true) : choose())}
        aria-label={room.avatar ? t("Change group picture", "গ্রুপের ছবি বদলান") : t("Add group picture", "গ্রুপের ছবি দিন")}
        title={room.avatar ? t("Change group picture", "গ্রুপের ছবি বদলান") : t("Add group picture", "গ্রুপের ছবি দিন")}
        className="absolute -bottom-1.5 -right-1.5 grid size-8 place-items-center rounded-full border-2 border-bg bg-forest text-on-forest shadow-sm transition hover:brightness-110"
      >
        <Camera size={14} aria-hidden />
      </button>
      <Sheet open={menu} onClose={() => setMenu(false)} title={t("Group picture", "গ্রুপের ছবি")}>
        <div className="flex flex-col gap-1">
          <button type="button" className={item} onClick={choose}>
            <ImagePlus size={18} aria-hidden /> {t("Choose a new picture", "নতুন ছবি বেছে নিন")}
          </button>
          <button
            type="button"
            className={`${item} text-danger`}
            onClick={() => {
              setMenu(false);
              setPicture(room.id, null);
              toast(t("Picture removed", "ছবি সরানো হয়েছে"));
            }}
          >
            <Trash2 size={18} aria-hidden /> {t("Remove picture", "ছবি সরান")}
          </button>
        </div>
      </Sheet>
      <ImageCropper
        file={file}
        round={false}
        title={t("Group picture", "গ্রুপের ছবি")}
        onCancel={() => setFile(null)}
        onDone={(r) => {
          setPicture(room.id, r.dataUrl);
          setFile(null);
          toast(t("Group picture updated", "গ্রুপের ছবি বদলানো হয়েছে"), "success");
        }}
      />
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
