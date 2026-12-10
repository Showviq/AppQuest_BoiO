"use client";

// "Scan a page" (D-027): photo or camera → text recognition ON THE DEVICE (tesseract.js,
// Bangla + English) → the reader ticks the lines they want → the text is filled in and stays
// editable (Bangla recognition is imperfect). The image never leaves the browser: only the
// recognition engine and its language data are downloaded (pinned version, on first use).

import { Camera, ImageUp, Loader2, ScanText } from "lucide-react";
import { useRef, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Button, Progress, textareaField } from "@/components/ui";

/** Pinned engine; loaded only when a reader scans. */
const TESSERACT_VERSION = "5.1.1";
const TESSERACT_URL = `https://cdn.jsdelivr.net/npm/tesseract.js@${TESSERACT_VERSION}/dist/tesseract.min.js`;

type Line = { text: string };
type Worker = {
  recognize: (img: File) => Promise<{ data: { text: string; lines?: Line[] } }>;
  terminate: () => Promise<unknown>;
};
type TesseractApi = {
  createWorker: (langs: string, oem: number, opts: { logger: (m: { status: string; progress: number }) => void }) => Promise<Worker>;
};

let loading: Promise<TesseractApi> | null = null;
function loadTesseract(): Promise<TesseractApi> {
  const w = window as unknown as { Tesseract?: TesseractApi };
  if (w.Tesseract) return Promise.resolve(w.Tesseract);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = TESSERACT_URL;
    s.async = true;
    s.crossOrigin = "anonymous";
    s.onload = () => (w.Tesseract ? resolve(w.Tesseract) : reject(new Error("no engine")));
    s.onerror = () => {
      loading = null;
      reject(new Error("load failed"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export function ScanPage({ onUse }: { onUse: (text: string) => void }) {
  const t = useT();
  const num = useNum();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "pick" | "error">("idle");
  const [status, setStatus] = useState("");
  const [pct, setPct] = useState(0);
  const [lines, setLines] = useState<string[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [text, setText] = useState("");

  const run = async (file: File | undefined) => {
    if (!file) return;
    setState("busy");
    setPct(0);
    setStatus(t("Loading text recognition…", "লেখা চেনার টুল লোড হচ্ছে…"));
    try {
      const T = await loadTesseract();
      const worker = await T.createWorker("ben+eng", 1, {
        logger: (m) => {
          if (m.status === "recognizing text") setStatus(t("Reading the page…", "পৃষ্ঠা পড়া হচ্ছে…"));
          else if (m.status.includes("load")) setStatus(t("Loading Bangla + English…", "বাংলা ও ইংরেজি লোড হচ্ছে…"));
          setPct(Math.round((m.progress ?? 0) * 100));
        },
      });
      const { data } = await worker.recognize(file);
      await worker.terminate();
      const found = (data.lines?.map((l) => l.text) ?? data.text.split("\n")).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
      setLines(found);
      setPicked(new Set());
      setText("");
      setState(found.length ? "pick" : "error");
    } catch {
      setState("error");
    } finally {
      if (camera.current) camera.current.value = "";
      if (gallery.current) gallery.current.value = "";
    }
  };

  const toggle = (i: number) => {
    const next = new Set(picked);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setPicked(next);
    // Picked lines fill the editable text, in page order.
    setText(
      [...next]
        .sort((a, b) => a - b)
        .map((j) => lines[j])
        .join(" "),
    );
  };

  return (
    <div className="rounded-2xl border border-dashed border-line-strong/60 p-3">
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={(e) => run(e.target.files?.[0])} />
      <input ref={gallery} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => run(e.target.files?.[0])} />

      {state === "idle" || state === "error" ? (
        <>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium">
            <ScanText size={16} className="text-forest" aria-hidden /> {t("Scan a page", "পৃষ্ঠা স্ক্যান")}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => camera.current?.click()}>
              <Camera size={16} aria-hidden /> {t("Camera", "ক্যামেরা")}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => gallery.current?.click()}>
              <ImageUp size={16} aria-hidden /> {t("Photo", "ছবি")}
            </Button>
          </div>
          {state === "error" && (
            <p role="alert" className="mt-2 text-xs text-danger">
              {t("Couldn't read that page. Try a sharper, well-lit photo.", "পৃষ্ঠাটি পড়া গেল না। আরও পরিষ্কার, আলোয় তোলা ছবি দিন।")}
            </p>
          )}
          <p className="mt-2 text-2xs text-ink-soft">{t("Read on your device. The photo is not uploaded.", "আপনার ডিভাইসেই পড়া হয়। ছবি আপলোড হয় না।")}</p>
        </>
      ) : state === "busy" ? (
        <div role="status" aria-live="polite" className="flex flex-col gap-2 py-1">
          <p className="flex items-center gap-2 text-sm">
            <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden /> {status}
          </p>
          <Progress value={pct} />
          <span className="text-right text-xs tabular-nums text-ink-soft">{num(pct)}%</span>
        </div>
      ) : (
        <div>
          <p className="mb-1 text-sm font-medium">{t("Tick the lines you want", "যে লাইনগুলো চান, টিক দিন")}</p>
          <ul className="max-h-48 overflow-y-auto rounded-xl bg-surface-2 p-1">
            {lines.map((l, i) => (
              <li key={i}>
                <label className="flex min-h-10 cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-surface">
                  <input type="checkbox" checked={picked.has(i)} onChange={() => toggle(i)} className="mt-1 size-4 accent-[var(--forest)]" />
                  <span className="font-serif text-sm">{l}</span>
                </label>
              </li>
            ))}
          </ul>
          <label className="mt-2 block text-sm font-medium" htmlFor="scan-edit">
            {t("Check and fix the text", "লেখাটি মিলিয়ে ঠিক করুন")}
          </label>
          <textarea
            id="scan-edit"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            className={`${textareaField} mt-1 font-serif`}
          />
          <div className="mt-2 flex gap-2">
            <Button type="button" size="sm" disabled={!text.trim()} onClick={() => onUse(text.trim())}>
              {t("Use this text", "এই লেখা নিন")}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setState("idle")}>
              {t("Scan again", "আবার স্ক্যান")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
