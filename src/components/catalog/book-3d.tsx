"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { BookSize } from "@/components/catalog/cover-sides";
import { useT } from "@/components/i18n";
import { IconButton, motionOK } from "@/components/ui";

/** Turned so far, front and spine both show. */
const START = 34;
const KEY_STEP = 15;
const BUTTON_STEP = 45;
const PAPER = "repeating-linear-gradient(var(--along),#efe6d2 0 1px,#d9cdb3 1px 2px)";

/** A closed book to turn around: drag it, or use the arrow keys or the buttons. CSS only. */
export function Book3D({ size: { w, h, d }, front, back, spine, height, note }: { size: BookSize; front: ReactNode; back: ReactNode; spine: ReactNode; /** Of the stage. */ height: number; note: ReactNode }) {
  const t = useT();
  const [angle, setAngle] = useState(() => (motionOK() ? 0 : START));
  const [dragging, setDragging] = useState(false);
  const from = useRef({ x: 0, angle: 0 });
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setAngle((a) => a || START)));
    return () => cancelAnimationFrame(id);
  }, []);
  const turn = (by: number) => setAngle((a) => a + by);

  const at = ((Math.round(angle) % 360) + 360) % 360;
  const facing = at < 60 || at > 300 ? t("Front", "সামনে") : at < 120 ? t("Spine", "পুট") : at < 240 ? t("Back", "পেছনে") : t("Pages", "পাতা");

  const face = "absolute overflow-hidden";
  const board = `${face} [&>*]:rounded-none! [&>*]:shadow-none!`;
  const middle = { left: (w - d) / 2, width: d };
  const paper = (along: string) => ({ backgroundImage: PAPER, "--along": along }) as React.CSSProperties;
  return (
    <div
      className="w-full"
      onKeyDown={(e) => {
        const by = e.key === "ArrowRight" ? KEY_STEP : e.key === "ArrowLeft" ? -KEY_STEP : 0;
        if (!by) return;
        e.preventDefault();
        turn(by);
      }}
    >
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("Turn the book", "বইটি ঘোরান")}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={at}
        aria-valuetext={facing}
        className={`grid w-full touch-none select-none place-items-center rounded-2xl [perspective:1600px] ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
        style={{ height }}
        onPointerDown={(e) => {
          if (e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          from.current = { x: e.clientX, angle };
          setDragging(true);
        }}
        onPointerMove={(e) => dragging && setAngle(from.current.angle + (e.clientX - from.current.x) * 0.6)}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
      >
        <div
          aria-hidden
          className={`pointer-events-none relative [transform-style:preserve-3d] ${dragging ? "" : "motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out"}`}
          style={{ width: w, height: h, transform: `rotateX(-13deg) rotateY(${angle}deg)` }}
        >
          <div className={board} style={{ width: w, height: h, transform: `translateZ(${d / 2}px)` }}>{front}</div>
          <div className={board} style={{ width: w, height: h, transform: `rotateY(180deg) translateZ(${d / 2}px)` }}>{back}</div>
          <div className={face} style={{ ...middle, height: h, transform: `rotateY(-90deg) translateZ(${w / 2}px)` }}>
            {spine}
            <span className="absolute inset-0 bg-gradient-to-r from-black/25 via-white/10 to-black/25" />
          </div>
          {/* the pages lie a little inside the boards */}
          <div className={face} style={{ ...middle, top: 2, height: h - 4, transform: `rotateY(90deg) translateZ(${w / 2 - 3}px)`, ...paper("90deg") }} />
          <div className={face} style={{ left: 0, width: w - 3, top: (h - d) / 2, height: d, transform: `rotateX(90deg) translateZ(${h / 2 - 2}px)`, ...paper("0deg") }} />
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-xs items-center justify-between">
        <IconButton label={t("Turn left", "বাঁয়ে ঘোরান")} onClick={() => turn(-BUTTON_STEP)}>
          <ChevronLeft size={22} aria-hidden />
        </IconButton>
        {note}
        <IconButton label={t("Turn right", "ডানে ঘোরান")} onClick={() => turn(BUTTON_STEP)}>
          <ChevronRight size={22} aria-hidden />
        </IconButton>
      </div>
    </div>
  );
}
