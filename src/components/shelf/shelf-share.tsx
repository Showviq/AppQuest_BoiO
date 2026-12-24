"use client";

// Share a shelf (D-079): a picture for a story or a post (shelf-image.ts), or the link, whose preview
// picture comes from /api/shelves/[id]/preview.

import { Copy, Download, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Button, Chip, Spinner } from "@/components/ui";
import type { CoverShelf } from "./shelf-cover";
import { SHELF_IMAGE, type ShelfFormat, makeShelfImage } from "./shelf-image";

export function ShelfShare({ shelf, open, onClose }: { shelf: CoverShelf & { id: string; owner: string; isPublic: boolean }; open: boolean; onClose: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const [format, setFormat] = useState<ShelfFormat>("story");
  const [pic, setPic] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);

  // Redraw when it opens or the format or language changes, not when the shelf object is rebuilt.
  useEffect(() => {
    if (!open) return;
    let url = "";
    let gone = false;
    setPic(null);
    setFailed(false);
    makeShelfImage(shelf, format, lang)
      .then((blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setPic({ blob, url });
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  }, [open, format, lang]);

  const link = () => `${location.origin}/shelf/${shelf.id}`;
  const file = pic && new File([pic.blob], "boi-o-shelf.png", { type: "image/png" });
  const canShareFile = Boolean(file && navigator.canShare?.({ files: [file] }));

  const download = () => {
    if (!pic) return;
    const a = document.createElement("a");
    a.href = pic.url;
    a.download = "boi-o-shelf.png";
    a.click();
  };
  const sharePicture = async () => {
    try {
      await navigator.share({ files: [file!], ...(shelf.isPublic ? { text: `${shelf.name}\n${link()}` } : {}) });
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") download();
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link());
      toast(t("Link copied", "লিংক কপি হয়েছে"), "success");
    } catch {
      toast(t("Couldn't copy", "কপি করা যায়নি"), "error");
    }
  };

  const { w, h } = SHELF_IMAGE[format];
  return (
    <Sheet open={open} onClose={onClose} title={t("Share shelves", "শেলফ শেয়ার")}>
      <div role="group" aria-label={t("Picture", "ছবি")} className="flex justify-center gap-2">
        <Chip active={format === "story"} onClick={() => setFormat("story")}>
          {t("Story", "স্টোরি")}
        </Chip>
        <Chip active={format === "post"} onClick={() => setFormat("post")}>
          {t("Post", "পোস্ট")}
        </Chip>
      </div>
      <div className="mx-auto mt-4 grid h-[46dvh] max-w-full place-items-center overflow-hidden rounded-2xl bg-surface-2" style={{ aspectRatio: `${w} / ${h}` }}>
        {pic ? (
          // eslint-disable-next-line @next/next/no-img-element -- a picture made on this device
          <img src={pic.url} alt={t(`Picture of the shelf ${shelf.name}`, `${shelf.name} শেলফের ছবি`)} className="size-full object-contain" />
        ) : failed ? (
          <p className="p-4 text-center text-sm text-ink-soft">{t("Couldn't draw the picture", "ছবি বানানো যায়নি")}</p>
        ) : (
          <Spinner />
        )}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {canShareFile ? (
          <Button className="col-span-2" onClick={sharePicture}>
            <Share2 size={18} aria-hidden /> {t("Share picture", "ছবি শেয়ার")}
          </Button>
        ) : null}
        <Button variant={canShareFile ? "outline" : "primary"} disabled={!pic} onClick={download} className={shelf.isPublic ? "" : "col-span-2"}>
          <Download size={18} aria-hidden /> {t("Download", "ডাউনলোড")}
        </Button>
        {shelf.isPublic && (
          <Button variant="outline" onClick={copy}>
            <Copy size={18} aria-hidden /> {t("Copy link", "লিংক কপি")}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
