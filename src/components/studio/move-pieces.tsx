"use client";

// Pieces from my profile to my author page. Asked once and never done unasked: a pen name must not be
// tied to a profile by accident. "Keep" leaves the choice under My writing.

import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { postsChanged } from "@/components/social/posts-store";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import type { MyPage } from "@/lib/reader-data";

export function MovePieces({ to, count, ask = false }: { to: MyPage; count: number; ask?: boolean }) {
  const t = useT();
  const n = useNum();
  const toast = useToast();
  const key = `boio-keep-pieces:${to.id}`;
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setShow(!ask || !localStorage.getItem(key)), [ask, key]);
  if (!show || to.dead) return null;
  const move = async () => {
    setBusy(true);
    const r = await meApi("POST", "/api/me/posts/move", { personId: to.id });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    toast(t("Moved", "সরানো হয়েছে"), "success");
    postsChanged();
  };
  if (!ask)
    return (
      <Button variant="ghost" size="sm" className="self-start" loading={busy} onClick={() => void move()}>
        <ArrowRight size={16} aria-hidden /> {t(`Move all to ${to.name}`, `সব ${to.name}-এর পাতায় নিন`)}
      </Button>
    );
  return (
    <div className="rounded-2xl border border-line bg-surface-2 p-4">
      <p className="font-medium">{t(`Move your ${count} ${count === 1 ? "piece" : "pieces"} to this page?`, `আপনার ${n(count)}টি রচনা এই পাতায় আনবেন?`)}</p>
      <p className="mt-1 text-sm text-ink-soft">{t("They will show under this author's name.", "এই লেখকের নামে দেখা যাবে।")}</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" loading={busy} onClick={() => void move()}>
          {t("Move", "আনুন")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            localStorage.setItem(key, "1");
            setShow(false);
          }}
        >
          {t("Keep on my profile", "প্রোফাইলেই থাক")}
        </Button>
      </div>
    </div>
  );
}
