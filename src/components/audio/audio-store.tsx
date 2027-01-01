"use client";

// Mockup audio engine: no real audio. A 1-second clock advances the position while "playing".
// Keyed by audiobook id (a recording hosted by us is its own title, D-115); old saves keyed by work id are mapped.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Audiobook } from "@/lib/mock/audio";
import { migrateBookIds } from "@/lib/migrate-book-ids";

// This store is on every page; the recordings are fetched once there is one to play.
type Recordings = typeof import("@/lib/mock/audio");
const fetchRecordings = () => import("@/lib/mock/audio");

export type Sleep = null | { kind: "mins"; left: number } | { kind: "chapter" };
export type Bookmark = { at: number; label: string };

type State = {
  /** Audiobook playing (or last played). */
  audioId: string | null;
  pos: number; // secs from start of the recording
  playing: boolean;
  speed: number;
  sleep: Sleep;
  bookmarks: Record<string, Bookmark[]>;
  downloads: Record<string, number>; // 0–100
  resume: Record<string, number>; // last position per book
};

type Ctx = State & {
  book: Audiobook | null;
  chapter: number;
  play: (audioId: string, at?: number) => void;
  toggle: () => void;
  seek: (secs: number) => void;
  skip: (delta: number) => void;
  goChapter: (i: number) => void;
  setSpeed: (s: number) => void;
  setSleep: (s: Sleep) => void;
  addBookmark: () => void;
  removeBookmark: (at: number) => void;
  download: (audioId: string) => void;
  close: () => void;
};

const AudioCtx = createContext<Ctx | null>(null);
const KEY = "boio-audio-v2";
const OLD_KEY = "boio-audio-v1";

const rekey = <T,>(m: Record<string, T> | undefined, toAudioId: Recordings["toAudioId"]) =>
  Object.fromEntries(Object.entries(m ?? {}).map(([k, v]) => [toAudioId(k), v]));

const initial: State = {
  audioId: null,
  pos: 0,
  playing: false,
  speed: 1,
  sleep: null,
  bookmarks: {},
  downloads: { "sonar-kella-tahsin": 100 },
  resume: { "himu-shimul": 1840, "sonar-kella-tahsin": 3900 },
};

function chapterAt(starts: number[], pos: number) {
  let i = 0;
  starts.forEach((s, j) => {
    if (pos >= s) i = j;
  });
  return i;
}

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>(initial);
  const [rec, setRec] = useState<Recordings | null>(null);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      migrateBookIds();
      const raw = localStorage.getItem(KEY);
      const old = raw ? null : localStorage.getItem(OLD_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<State>;
        setS((cur) => ({ ...cur, ...saved, playing: false, sleep: null }));
      } else if (old) {
        // v1 was keyed by work id: map each key to that work's audiobook.
        const v1 = JSON.parse(old) as Partial<State> & { bookId?: string | null };
        // Nothing is saved before this is done, or the old copy would be lost.
        fetchRecordings().then(({ toAudioId }) => {
          loaded.current = true;
          setS((cur) => ({
            ...cur,
            speed: v1.speed ?? cur.speed,
            audioId: v1.bookId ? toAudioId(v1.bookId) : null,
            bookmarks: rekey(v1.bookmarks, toAudioId),
            downloads: rekey(v1.downloads, toAudioId),
            resume: rekey(v1.resume, toAudioId),
            playing: false,
            sleep: null,
          }));
        }, () => {});
        return;
      }
    } catch {}
    loaded.current = true;
  }, []);

  const wanted = s.audioId !== null;
  useEffect(() => {
    if (wanted) fetchRecordings().then(setRec, () => {});
  }, [wanted]);

  // Persist the durable bits (not the playing flag).
  useEffect(() => {
    if (!loaded.current) return;
    try {
      const { audioId, speed, bookmarks, downloads, resume } = s;
      localStorage.setItem(KEY, JSON.stringify({ audioId, speed, bookmarks, downloads, resume }));
    } catch {}
  }, [s]);

  // Playback clock.
  useEffect(() => {
    if (!s.playing || !rec) return;
    const { chapterStarts, getAudiobook, totalSecs } = rec;
    const t = setInterval(() => {
      setS((cur) => {
        const book = cur.audioId ? getAudiobook(cur.audioId) : undefined;
        if (!book) return { ...cur, playing: false };
        const total = totalSecs(book);
        const pos = Math.min(total, cur.pos + cur.speed);
        let { sleep, playing } = cur;
        if (sleep?.kind === "mins") {
          const left = sleep.left - 1;
          sleep = left > 0 ? { kind: "mins", left } : null;
          if (left <= 0) playing = false;
        } else if (sleep?.kind === "chapter" && chapterAt(chapterStarts(book), pos) !== chapterAt(chapterStarts(book), cur.pos)) {
          sleep = null;
          playing = false;
        }
        if (pos >= total) playing = false;
        return { ...cur, pos, playing, sleep, resume: { ...cur.resume, [book.id]: pos } };
      });
    }, 1000);
    return () => clearInterval(t);
  }, [s.playing, rec]);

  // Fake download progress.
  const downloading = Object.entries(s.downloads).some(([, p]) => p < 100);
  useEffect(() => {
    if (!downloading) return;
    const t = setInterval(() => {
      setS((cur) => ({
        ...cur,
        downloads: Object.fromEntries(
          Object.entries(cur.downloads).map(([k, p]) => [k, p < 100 ? Math.min(100, p + 7) : p])
        ),
      }));
    }, 400);
    return () => clearInterval(t);
  }, [downloading]);

  const book = (s.audioId && rec?.getAudiobook(s.audioId)) || null;

  const play = useCallback((audioId: string, at?: number) => {
    setS((cur) => ({
      ...cur,
      audioId,
      pos: at ?? (cur.audioId === audioId ? cur.pos : cur.resume[audioId] ?? 0),
      playing: true,
    }));
  }, []);

  const seek = useCallback((secs: number) => {
    setS((cur) => {
      const b = cur.audioId ? rec?.getAudiobook(cur.audioId) : undefined;
      if (!b || !rec) return cur;
      const pos = Math.max(0, Math.min(rec.totalSecs(b), secs));
      return { ...cur, pos, resume: { ...cur.resume, [b.id]: pos } };
    });
  }, [rec]);

  const value = useMemo<Ctx>(
    () => ({
      ...s,
      book,
      chapter: book && rec ? chapterAt(rec.chapterStarts(book), s.pos) : 0,
      play,
      seek,
      toggle: () => setS((cur) => ({ ...cur, playing: cur.audioId ? !cur.playing : false })),
      skip: (d) => seek(s.pos + d),
      goChapter: (i) => {
        if (!book || !rec) return;
        const starts = rec.chapterStarts(book);
        seek(starts[Math.max(0, Math.min(starts.length - 1, i))]);
      },
      setSpeed: (speed) => setS((cur) => ({ ...cur, speed })),
      setSleep: (sleep) => setS((cur) => ({ ...cur, sleep })),
      addBookmark: () =>
        setS((cur) => {
          if (!cur.audioId) return cur;
          const b = rec?.getAudiobook(cur.audioId);
          const label = b && rec ? b.chapters[chapterAt(rec.chapterStarts(b), cur.pos)].title : "";
          const list = cur.bookmarks[cur.audioId] ?? [];
          if (list.some((x) => Math.abs(x.at - cur.pos) < 5)) return cur;
          return {
            ...cur,
            bookmarks: { ...cur.bookmarks, [cur.audioId]: [...list, { at: cur.pos, label }].sort((a, c) => a.at - c.at) },
          };
        }),
      removeBookmark: (at) =>
        setS((cur) =>
          cur.audioId
            ? { ...cur, bookmarks: { ...cur.bookmarks, [cur.audioId]: (cur.bookmarks[cur.audioId] ?? []).filter((x) => x.at !== at) } }
            : cur
        ),
      download: (audioId) =>
        setS((cur) => (audioId in cur.downloads ? cur : { ...cur, downloads: { ...cur.downloads, [audioId]: 0 } })),
      close: () => setS((cur) => ({ ...cur, audioId: null, playing: false, sleep: null })),
    }),
    [s, rec, book, play, seek]
  );

  return <AudioCtx.Provider value={value}>{children}</AudioCtx.Provider>;
}

export function useAudio() {
  const ctx = useContext(AudioCtx);
  if (!ctx) throw new Error("useAudio outside AudioProvider");
  return ctx;
}
