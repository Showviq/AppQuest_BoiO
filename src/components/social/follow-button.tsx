"use client";

import { Check, Clock, UserPlus } from "lucide-react";
import { useT } from "@/components/i18n";
import { useSocial } from "@/components/social/social-store";
import { useToast } from "@/components/toast";
import { Button, type ButtonSize } from "@/components/ui";
import { getPerson, useReaders } from "@/components/social/readers-store";

/**
 * Instagram-model follow toggle (D-018).
 * none → Follow; public → Following; private → Requested.
 * Tapping Following unfollows; tapping Requested cancels the request.
 */
export function FollowButton({ handle, size = "sm", className = "" }: { handle: string; size?: ButtonSize; className?: string }) {
  const t = useT();
  const toast = useToast();
  const { stateOf, follow, unfollow } = useSocial();
  useReaders();
  const person = getPerson(handle);
  const st = stateOf(handle);
  const name = person?.name ?? handle;
  const icon = size === "xs" ? 13 : 15;

  const onClick = () => {
    if (st === "none") {
      follow(handle, person?.private);
      toast(person?.private ? t("Request sent", "অনুরোধ পাঠানো হয়েছে") : `${t("Following", "ফলো করছেন")} ${name}`, "success");
    } else {
      unfollow(handle);
      toast(st === "requested" ? t("Request cancelled", "অনুরোধ বাতিল") : `${t("Unfollowed", "আনফলো")} ${name}`);
    }
  };

  return (
    <Button
      size={size}
      variant={st === "none" ? "primary" : "outline"}
      aria-pressed={st !== "none"}
      aria-label={`${st === "none" ? t("Follow", "ফলো") : st === "requested" ? t("Requested", "অনুরোধ করা হয়েছে") : t("Following", "ফলো করছেন")} ${name}`}
      onClick={onClick}
      className={`shrink-0 ${size === "xs" ? "gap-1 px-2.5" : "px-3.5"} ${className}`}
    >
      {st === "following" ? (
        <Check size={icon} aria-hidden />
      ) : st === "requested" ? (
        <Clock size={icon} aria-hidden />
      ) : (
        <UserPlus size={icon} aria-hidden />
      )}
      {st === "none" ? t("Follow", "ফলো") : st === "requested" ? t("Requested", "অনুরোধ") : t("Following", "ফলো করছেন")}
    </Button>
  );
}
