"use client";

import { Book as FrontIcon, BookText, Box } from "lucide-react";
import { useState } from "react";
import { Book3D } from "@/components/catalog/book-3d";
import { type CoverOf, useCoverSides } from "@/components/catalog/cover-sides";
import { useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Tabs } from "@/components/ui";
import { isSacredCover } from "@/lib/sacred";

/** The cover's width on the screen. Our copies are 256 px wide on purpose (D-061): larger would only blur. */
const WIDTH = 240;
const HEIGHT = 360;
/** The same for all three, with room for the turned book. */
const STAGE = 424;

type View = "front" | "back" | "3d";

/** The cover by itself: front, back, and the closed book to turn around. A sacred text shows its front only. */
export function CoverPopup({ open, onClose, name, cover }: { open: boolean; onClose: () => void; name: string; cover: CoverOf }) {
  const t = useT();
  const [view, setView] = useState<View>("front");
  const [ratio, setRatio] = useState(2 / 3);
  // the whole picture, whatever its shape
  const w = Math.round(Math.min(WIDTH, HEIGHT * ratio));
  const size = { w, h: Math.round(w / ratio) };
  const { front, back, spine, d } = useCoverSides(cover, size, setRatio);
  const sacred = isSacredCover(cover.url);
  const label = (Icon: typeof Box, text: string) => (
    <span className="flex items-center gap-1.5">
      <Icon size={16} aria-hidden /> {text}
    </span>
  );
  const note = <p className="text-center text-xs text-ink-soft">{t("Back and spine drawn by Boi-O", "পেছন ও পুট বই-ও এঁকেছে")}</p>;
  return (
    <Sheet
      open={open}
      onClose={() => {
        onClose();
        setView("front");
      }}
      title={name}
    >
      {!sacred && (
        // the row of tabs reaches past the edges of a page; here only to those of the sheet
        <div className="lg:mx-2">
          <Tabs<View>
            label={t("Side", "দিক")}
            value={view}
            onChange={setView}
            tabs={[
              { id: "front", label: label(FrontIcon, t("Front", "সামনে")) },
              { id: "back", label: label(BookText, t("Back", "পেছনে")) },
              { id: "3d", label: label(Box, "3D") },
            ]}
          />
        </div>
      )}
      {view === "3d" ? (
        <Book3D size={{ ...size, d }} front={front} back={back} spine={spine} height={STAGE} note={note} />
      ) : (
        <>
          <div className="grid place-items-center" style={{ height: STAGE }}>
            <div key={view} className="pointer-events-none" style={{ width: size.w, height: size.h }}>
              {view === "front" ? front : back}
            </div>
          </div>
          {/* the line is kept on Front too, or the sheet would jump */}
          {!sacred && <div className="grid h-11 place-items-center">{view === "back" && note}</div>}
        </>
      )}
    </Sheet>
  );
}
