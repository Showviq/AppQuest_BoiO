"use client";

// Share something as a picture for a story or a post, drawn on this device, or as a link.

import { Copy, Download, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useLang, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Button, Chip, Spinner } from "@/components/ui";
import type { DateLang } from "@/lib/dates";
import { PICTURE, type PictureFormat } from "@/lib/picture-format";

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** What is in the picture, in words. */
  alt: string;
  /** The saved file, without .png. */
  file: string;
  draw: (format: PictureFormat, lang: DateLang) => Promise<Blob>;
  /** The path to share, and the words before it. Without one, only the picture. */
  link?: { path: string; text: string };
};

export function PictureShare({ open, onClose, title, alt, file: name, draw, link }: Props) {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const [format, setFormat] = useState<PictureFormat>("story");
  const [pic, setPic] = useState<{ blob: Blob; url: string } | null>(null);
  const [failed, setFailed] = useState(false);

  // Redraw when it opens or the format or language changes, not when the page around it renders again.
  useEffect(() => {
    if (!open) return;
    let url = "";
    let gone = false;
    setPic(null);
    setFailed(false);
    draw(format, lang)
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

  const url = () => `${location.origin}${link!.path}`;
  const file = pic && new File([pic.blob], `${name}.png`, { type: "image/png" });
  const canShareFile = Boolean(file && navigator.canShare?.({ files: [file] }));

  const download = () => {
    if (!pic) return;
    const a = document.createElement("a");
    a.href = pic.url;
    a.download = `${name}.png`;
    a.click();
  };
  const sharePicture = async () => {
    try {
      await navigator.share({ files: [file!], ...(link ? { text: `${link.text}\n${url()}` } : {}) });
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") download();
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url());
      toast(t("Link copied", "লিংক কপি হয়েছে"), "success");
    } catch {
      toast(t("Couldn't copy", "কপি করা যায়নি"), "error");
    }
  };

  const { w, h } = PICTURE[format];
  return (
    <Sheet open={open} onClose={onClose} title={title}>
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
          <img src={pic.url} alt={alt} className="size-full object-contain" />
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
        <Button variant={canShareFile ? "outline" : "primary"} disabled={!pic} onClick={download} className={link ? "" : "col-span-2"}>
          <Download size={18} aria-hidden /> {t("Download", "ডাউনলোড")}
        </Button>
        {link && (
          <Button variant="outline" onClick={copy}>
            <Copy size={18} aria-hidden /> {t("Copy link", "লিংক কপি")}
          </Button>
        )}
      </div>
    </Sheet>
  );
}
