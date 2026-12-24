"use client";

// Picture cropper: square for profile and group pictures (D-028), 16:9 for shelf covers (`ratio`). Everything happens on the device:
// the reader drags and zooms the photo inside the frame, and we draw that part into a
// canvas `size` px wide and encode WebP (JPEG where the browser can't make WebP). Only the small
// result is uploaded.

import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Button, Spinner } from "@/components/ui";
import { PICTURE_PX } from "@/lib/limits";

export type CropResult = { blob: Blob; dataUrl: string; type: "image/webp" | "image/jpeg" };

const MAX_ZOOM = 4;

/** Open the file dialog for one image. Resolves null when the reader cancels. */
export function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

const readDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/**
 * Crop sheet. Give it the picked `file` (null keeps it closed). `onDone` gets the square result;
 * the sheet stays open (showing a spinner when `busy`) until the caller clears `file`.
 */
export function ImageCropper({
  file,
  onCancel,
  onDone,
  size = PICTURE_PX,
  ratio = 1,
  round = true,
  title,
  busy = false,
}: {
  file: File | null;
  onCancel: () => void;
  onDone: (result: CropResult) => void | Promise<void>;
  /** Output width in px (height = size / ratio). */
  size?: number;
  /** Width ÷ height of the frame and the output. */
  ratio?: number;
  /** Circle guide (profile pictures); the output is always square. */
  round?: boolean;
  title?: string;
  busy?: boolean;
}) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState(false);
  const [view, setView] = useState(280); // frame size in CSS px
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // image centre offset from frame centre, CSS px
  const [working, setWorking] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);

  // Load the picked file.
  useEffect(() => {
    if (!file) return;
    setImg(null);
    setError(false);
    setZoom(1);
    setPos({ x: 0, y: 0 });
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => setImg(el);
    el.onerror = () => setError(true);
    el.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Track the frame's size (the sheet is narrower on phones).
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setView(el.clientWidth || 280));
    ro.observe(el);
    return () => ro.disconnect();
  }, [img]);

  const viewH = view / ratio;
  const base = img ? Math.max(view / img.naturalWidth, viewH / img.naturalHeight) : 1; // "cover" scale
  const scale = base * zoom;
  const w = img ? img.naturalWidth * scale : view;
  const h = img ? img.naturalHeight * scale : view;

  const clamp = (p: { x: number; y: number }, s = scale) => {
    if (!img) return p;
    const mx = Math.max(0, (img.naturalWidth * s - view) / 2);
    const my = Math.max(0, (img.naturalHeight * s - viewH) / 2);
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };

  const setZoomTo = (z: number) => {
    const next = Math.min(MAX_ZOOM, Math.max(1, z));
    setZoom(next);
    setPos((p) => clamp({ x: (p.x * next) / zoom, y: (p.y * next) / zoom }, base * next));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom };
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      setZoomTo((pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.d);
      return;
    }
    setPos((p) => clamp({ x: p.x + now.x - prev.x, y: p.y + now.y - prev.y }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };

  // Wheel zoom needs a non-passive listener to stop the sheet scrolling.
  const zoomRef = useRef(setZoomTo);
  zoomRef.current = setZoomTo;
  const zoomNow = useRef(zoom);
  zoomNow.current = zoom;
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomRef.current(zoomNow.current * Math.exp(-e.deltaY / 400));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [img]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      setPos((p) => clamp({ x: p.x + moves[e.key][0], y: p.y + moves[e.key][1] }));
    } else if (e.key === "+" || e.key === "=") {
      e.preventDefault();
      setZoomTo(zoom + 0.2);
    } else if (e.key === "-") {
      e.preventDefault();
      setZoomTo(zoom - 0.2);
    }
  };

  const done = async () => {
    if (!img || working) return;
    setWorking(true);
    try {
      const canvas = document.createElement("canvas");
      const outH = Math.round(size / ratio);
      canvas.width = size;
      canvas.height = outH;
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      // The frame shows [-view/2, view/2] × [-viewH/2, viewH/2] around its centre; map it back to image px.
      const sw = view / scale;
      const sx = img.naturalWidth / 2 + (-view / 2 - pos.x) / scale;
      const sy = img.naturalHeight / 2 + (-viewH / 2 - pos.y) / scale;
      ctx.fillStyle = "#fff"; // JPEG has no transparency
      ctx.fillRect(0, 0, size, outH);
      ctx.drawImage(img, sx, sy, sw, viewH / scale, 0, 0, size, outH);
      let blob = await toBlob(canvas, "image/webp", 0.85);
      let type: CropResult["type"] = "image/webp";
      if (!blob || blob.type !== "image/webp") {
        blob = await toBlob(canvas, "image/jpeg", 0.85);
        type = "image/jpeg";
      }
      if (!blob) throw new Error("encode");
      await onDone({ blob, dataUrl: await readDataUrl(blob), type });
    } catch {
      setError(true);
    } finally {
      setWorking(false);
    }
  };

  return (
    <Sheet open={file !== null} onClose={onCancel} title={title ?? t("Crop picture", "ছবি কাটুন")} dismissible={!busy && !working}>
      {error ? (
        <p role="alert" className="py-6 text-center text-ink-soft">
          {t("This picture can’t be opened. Try a JPEG or PNG.", "এই ছবিটি খোলা যাচ্ছে না। JPEG বা PNG চেষ্টা করুন।")}
        </p>
      ) : (
        <>
          <div
            ref={frame}
            tabIndex={0}
            role="group"
            aria-label={t("Picture position. Drag or use arrow keys; + and − to zoom.", "ছবির অবস্থান। টেনে সরান বা তীর চিহ্ন; জুম করতে + ও −।")}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onKeyDown={onKeyDown}
            style={{ aspectRatio: ratio }}
            className={`relative mx-auto w-full ${ratio === 1 ? "max-w-72" : ""} cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-ink/90 outline-none focus-visible:ring-2 focus-visible:ring-forest active:cursor-grabbing`}
          >
            {img ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL
              <img
                src={img.src}
                alt=""
                draggable={false}
                className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                style={{ width: w, height: h, transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))` }}
              />
            ) : (
              <span className="absolute inset-0 grid place-items-center text-on-forest">
                <Spinner />
              </span>
            )}
            {/* Dim outside the circle guide; the saved picture is the whole square. */}
            {round && img && (
              <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(0,0,0,0.45)] ring-2 ring-white/80" />
            )}
          </div>
          <div className="mx-auto mt-4 flex max-w-72 items-center gap-3">
            <button
              type="button"
              onClick={() => setZoomTo(zoom - 0.25)}
              aria-label={t("Zoom out", "ছোট করুন")}
              className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface-2"
            >
              <Minus size={18} aria-hidden />
            </button>
            <input
              type="range"
              min={1}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoomTo(Number(e.target.value))}
              aria-label={t("Zoom", "জুম")}
              className="w-full accent-forest"
            />
            <button
              type="button"
              onClick={() => setZoomTo(zoom + 0.25)}
              aria-label={t("Zoom in", "বড় করুন")}
              className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-surface-2"
            >
              <Plus size={18} aria-hidden />
            </button>
          </div>
        </>
      )}
      <div className="mt-5 flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={onCancel} disabled={busy || working}>
          {t("Cancel", "বাতিল")}
        </Button>
        <Button className="flex-1" onClick={done} disabled={!img || error} loading={busy || working}>
          {t("Use picture", "ছবিটি নিন")}
        </Button>
      </div>
    </Sheet>
  );
}
