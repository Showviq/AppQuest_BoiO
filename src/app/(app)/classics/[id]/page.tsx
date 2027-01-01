"use client";

import { ChevronLeft, ChevronRight, Settings2 } from "lucide-react";
import Link from "@/components/link";
import { notFound, useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/components/play/motion";
import { useNum, useT } from "@/components/i18n";
import { SceneArt } from "@/components/play/scene-art";
import { Sheet } from "@/components/sheet";
import { BackButton, Button, IconButton, Progress, Switch, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { stories } from "@/lib/mock/fandom";
import { bookHref } from "@/lib/links";

const sizes = ["text-base", "text-lg", "text-xl", "text-2xl"];

/** Soft generated rain: filtered noise, no audio files. */
function useAmbient(on: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  useEffect(() => {
    if (!on) return;
    const ac = new AudioContext();
    ctx.current = ac;
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown-ish noise
      data[i] = last * 3.5;
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1200;
    const gain = ac.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.35, ac.currentTime + 1.5);
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start();
    return () => {
      src.stop();
      ac.close();
      ctx.current = null;
    };
  }, [on]);
}

export default function Story() {
  const { id } = useParams<{ id: string }>();
  const story = stories[id];
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const [art, setArt] = useState(true);
  const [anim, setAnim] = useState(true);
  const [sound, setSound] = useState(false);
  const [size, setSize] = useState(1);
  const t = useT();
  const n = useNum();
  useAmbient(sound);
  if (!story) notFound();

  const book = getBook(story.bookId);
  const scene = story.scenes[i];
  const last = i === story.scenes.length - 1;

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <BackButton href="/classics" />
        <IconButton onClick={() => setOpen(true)} label={t("Reader settings", "পড়ার সেটিংস")}>
          <Settings2 size={22} aria-hidden />
        </IconButton>
      </div>

      <p className="text-sm text-ink-soft">{book?.title}</p>
      <h1 className="break-words font-serif text-3xl leading-tight">{t(story.title, story.titleBn ?? story.title)}</h1>
      <Progress value={((i + 1) / story.scenes.length) * 100} className="mt-3" />

      <article className="mt-6" aria-live="polite">
        {art && <SceneArt kind={scene.scene} animate={anim && !reduced} />}
        <p className={`mt-6 break-words font-serif leading-relaxed ${sizes[size]}`}>{t(scene.text, scene.textBn ?? scene.text)}</p>
      </article>

      <div className="mt-8 flex items-center justify-between gap-3">
        <Button variant="outline" onClick={() => setI(i - 1)} disabled={i === 0} aria-label={t("Previous scene", "আগের দৃশ্য")}>
          <ChevronLeft size={18} aria-hidden />
        </Button>
        <span className="text-sm tabular-nums text-ink-soft">
          {n(i + 1)} / {n(story.scenes.length)}
        </span>
        {last ? (
          <Link href={bookHref(story.bookId)} className={buttonClass("primary", "md")}>
            {t("Read the book", "বইটি পড়ুন")}
          </Link>
        ) : (
          <Button onClick={() => setI(i + 1)} aria-label={t("Next scene", "পরের দৃশ্য")}>
            <ChevronRight size={18} aria-hidden />
          </Button>
        )}
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title={t("Reader", "পাঠক")}>
        <Switch checked={art} onChange={setArt} label={t("Illustrations", "ছবি")} />
        <Switch checked={anim && !reduced} onChange={setAnim} label={reduced ? t("Animations (reduced motion on)", "অ্যানিমেশন (কম নড়াচড়া চালু)") : t("Animations", "অ্যানিমেশন")} />
        <Switch checked={sound} onChange={setSound} label={t("Ambient sound", "পরিবেশের শব্দ")} />
        <div className="mt-4">
          <p className="mb-2 text-sm font-medium">{t("Text size", "লেখার আকার")}</p>
          <div role="radiogroup" aria-label={t("Text size", "লেখার আকার")} className="grid grid-cols-4 gap-2">
            {sizes.map((s, k) => (
              <button
                key={s}
                role="radio"
                aria-checked={size === k}
                onClick={() => setSize(k)}
                aria-label={t(`Text size ${k + 1}`, `লেখার আকার ${n(k + 1)}`)}
                className={`h-11 rounded-xl border font-serif transition-colors ${s} ${
                  size === k ? "border-forest bg-forest-soft font-semibold text-forest" : "border-line-strong/50 hover:border-line-strong hover:bg-surface-2"
                }`}
              >
                A
              </button>
            ))}
          </div>
        </div>
      </Sheet>
    </>
  );
}
