// Year in Books share image (D-028): /year/2026/card?format=story (1080×1920, 9:16) or
// ?format=square (1080×1080). Demo stats for the demo reader (components/year/data.ts).
// Link-preview image only (English). The Share buttons draw a Bangla-capable image in the browser
// instead (components/year/share-image.ts), because satori cannot shape Bangla conjuncts. Here:
// Bangla titles use their English transliteration; the Boi-O
// wordmark (a picture) carries the Bangla.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { groupNum } from "@/lib/dates";
import { MONTHS_EN, YEARS, yearReview } from "@/components/year/data";
import type { Book } from "@/lib/mock-data";
import { nameIn } from "@/lib/names";

export const runtime = "nodejs";

const C = { night: "#0e161d", deep: "#080d12", indigo: "#1f3b4d", lime: "#dccb68", rose: "#ff7aa2", marigold: "#ffc24b", teal: "#4fd8c4", cream: "#eef0e8" };

let logo: Promise<string> | null = null;
const logoUrl = () =>
  (logo ??= readFile(path.join(process.cwd(), "public", "brand", "logo-cream.png")).then((b) => `data:image/png;base64,${b.toString("base64")}`));

// This picture is drawn with a Latin font only (Bangla letters would not join): the English-letter form where there is one.
const titleOf = (b: Book) => nameIn("en", b.title, b.titleAlt);

function Cover({ b, w }: { b: Book; w: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: w,
        height: Math.round(w * 1.5),
        background: b.cover.bg,
        color: b.cover.fg,
        borderRadius: 10,
        padding: Math.round(w / 10),
        boxShadow: "0 18px 30px -12px rgba(0,0,0,.6)",
        borderLeft: `${Math.max(4, Math.round(w / 22))}px solid rgba(0,0,0,.18)`,
      }}
    >
      <div style={{ display: "flex", fontSize: Math.round(w / 7.5), lineHeight: 1.1 }}>{titleOf(b)}</div>
      <div style={{ display: "flex", fontSize: Math.round(w / 12), opacity: 0.8 }}>{nameIn("en", b.author, b.authorAlt)}</div>
    </div>
  );
}

function Stat({ value, label, color, size }: { value: string; label: string; color: string; size: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", fontSize: size, lineHeight: 1, letterSpacing: -size * 0.04, color }}>{value}</div>
      <div style={{ display: "flex", fontSize: size * 0.22, marginTop: 10, textTransform: "uppercase", letterSpacing: 4, opacity: 0.75 }}>{label}</div>
    </div>
  );
}

function Row({ k, v, accent }: { k: string; v: string; accent: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 0", borderTop: "2px solid rgba(246,241,223,.14)" }}>
      <div style={{ display: "flex", alignItems: "center", fontSize: 30, letterSpacing: 3, textTransform: "uppercase", opacity: 0.7 }}>
        <div style={{ display: "flex", width: 16, height: 16, borderRadius: 8, background: accent, marginRight: 18 }} />
        {k}
      </div>
      <div style={{ display: "flex", fontSize: 40, maxWidth: 600, textAlign: "right" }}>{v}</div>
    </div>
  );
}

export async function GET(req: Request, { params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const y = Number(year);
  if (!YEARS.includes(y)) return new Response("Not found", { status: 404 });
  const story = new URL(req.url).searchParams.get("format") !== "square";
  const r = yearReview(y);
  const src = await logoUrl();
  const max = Math.max(...r.monthly);
  const W = 1080;
  const H = story ? 1920 : 1080;

  const months = (h: number, barW: number) => (
    <div style={{ display: "flex", alignItems: "flex-end", height: h + 34 }}>
      {r.monthly.map((v, m) => (
        <div key={m} style={{ display: "flex", flexDirection: "column", alignItems: "center", marginRight: m < 11 ? 10 : 0 }}>
          <div
            style={{
              display: "flex",
              width: barW,
              height: Math.max(6, Math.round((v / max) * h)),
              borderRadius: 6,
              background: m === r.busiestMonth ? C.lime : "rgba(246,241,223,.22)",
            }}
          />
          <div style={{ display: "flex", fontSize: 20, marginTop: 8, opacity: m === r.busiestMonth ? 1 : 0.55 }}>{MONTHS_EN[m][0]}</div>
        </div>
      ))}
    </div>
  );

  const bg = `radial-gradient(circle at 85% 0%, ${C.indigo} 0%, ${C.night} 45%, ${C.deep} 100%)`;
  const covers = r.shelf.slice(0, 5);

  const body = story ? (
    <div style={{ display: "flex", flexDirection: "column", width: W, height: H, background: bg, color: C.cream, padding: "70px 84px 64px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={src} width={176} height={110} />
        <div style={{ display: "flex", fontSize: 28, letterSpacing: 8, textTransform: "uppercase", color: C.lime }}>Year in Books</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 36 }}>
        <div style={{ display: "flex", fontSize: 54, opacity: 0.85 }}>My</div>
        <div style={{ display: "flex", fontSize: 220, lineHeight: 0.92, letterSpacing: -12, color: C.lime }}>{y}</div>
        <div style={{ display: "flex", fontSize: 54, opacity: 0.85 }}>in books</div>
      </div>

      <div style={{ display: "flex", marginTop: 44 }}>
        {covers.map((b, k) => (
          <div key={b.id} style={{ display: "flex", marginLeft: k ? -36 : 0, transform: `rotate(${(k - 2) * 4}deg) translateY(${Math.abs(k - 2) * 12}px)` }}>
            <Cover b={b} w={210} />
          </div>
        ))}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 64 }}>
        <Stat value={groupNum(r.booksRead)} label="books" color={C.lime} size={130} />
        <Stat value={groupNum(r.pages)} label="pages" color={C.marigold} size={130} />
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 40 }}>
        <Row k="Top genre" v={r.topGenre.en} accent={C.rose} />
        <Row k="Favourite author" v={r.favouriteAuthor.en} accent={C.teal} />
        <Row k="Longest book" v={`${titleOf(r.longest)} · ${r.longest.pages}p`} accent={C.marigold} />
        <Row k="Busiest month" v={MONTHS_EN[r.busiestMonth]} accent={C.lime} />
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: "auto" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 26, letterSpacing: 4, textTransform: "uppercase", opacity: 0.7 }}>Reader type</div>
          <div style={{ display: "flex", marginTop: 14, padding: "16px 30px", borderRadius: 60, background: C.lime, color: C.night, fontSize: 46 }}>
            {r.readerType.en}
          </div>
        </div>
        {months(110, 22)}
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 40, fontSize: 26, letterSpacing: 3, opacity: 0.6 }}>Read with me on Boi-O</div>
    </div>
  ) : (
    <div style={{ display: "flex", width: W, height: H, background: bg, color: C.cream, padding: 72 }}>
      <div style={{ display: "flex", flexDirection: "column", width: 520 }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
        <img src={src} width={150} height={94} />
        <div style={{ display: "flex", fontSize: 24, letterSpacing: 7, textTransform: "uppercase", color: C.lime, marginTop: 34 }}>Year in Books</div>
        <div style={{ display: "flex", fontSize: 200, lineHeight: 0.95, letterSpacing: -10, color: C.lime, marginTop: 6 }}>{y}</div>
        <div style={{ display: "flex", marginTop: 40 }}>
          <div style={{ display: "flex", marginRight: 60 }}>
            <Stat value={groupNum(r.booksRead)} label="books" color={C.cream} size={110} />
          </div>
          <Stat value={groupNum(r.pages)} label="pages" color={C.marigold} size={110} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", fontSize: 32, lineHeight: 1.5 }}>
          <div style={{ display: "flex" }}>
            <span style={{ opacity: 0.6, marginRight: 14 }}>Top genre</span> {r.topGenre.en}
          </div>
          <div style={{ display: "flex" }}>
            <span style={{ opacity: 0.6, marginRight: 14 }}>Favourite</span> {r.favouriteAuthor.en}
          </div>
          <div style={{ display: "flex", marginTop: 22, alignSelf: "flex-start", padding: "12px 26px", borderRadius: 50, background: C.lime, color: C.night, fontSize: 34 }}>
            {r.readerType.en}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", justifyContent: "space-between", flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {[0, 2].map((row) => (
            <div key={row} style={{ display: "flex", marginBottom: 26 }}>
              {r.shelf.slice(row, row + 2).map((b, k) => (
                <div key={b.id} style={{ display: "flex", marginLeft: k ? 24 : 0, transform: `rotate(${(row + k) % 2 ? 3 : -3}deg)` }}>
                  <Cover b={b} w={180} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", fontSize: 22, letterSpacing: 3, opacity: 0.6 }}>Read with me on Boi-O</div>
      </div>
    </div>
  );

  return new ImageResponse(body, {
    width: W,
    height: H,
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
