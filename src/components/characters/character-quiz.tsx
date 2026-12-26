"use client";

import { ArrowLeft, BookHeart, Coffee, Drumstick, Hand, KeyRound, LightbulbOff, type LucideIcon, MailOpen, Megaphone, PhoneCall, Quote, RotateCcw, Sailboat, Share2, Signpost, Sparkles, Sun, TrainFront, Wallet } from "lucide-react";
import Link from "next/link";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { makeCharacterImage } from "@/components/characters/character-image";
import { Emblem } from "@/components/characters/emblem";
import { CharacterDot } from "@/components/characters/parts";
import { useNum, useT } from "@/components/i18n";
import { meApi } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { PictureShare } from "@/components/picture-share";
import { useReducedMotion } from "@/components/play/motion";
import { applyA11y, loadA11y } from "@/components/settings/a11y";
import { BackButton, Button, PageTitle, Progress, buttonClass, cn, motionOK } from "@/components/ui";
import { type Match, QUESTIONS } from "@/lib/character-quiz";
import { type CharacterId, IN_QUIZ, TRAITS, type Two, characterHref, getCharacter, writerOf } from "@/lib/characters";

const ART: Record<string, LucideIcon> = { dark: LightbulbOff, feast: Drumstick, book: BookHeart, notice: Megaphone, phone: PhoneCall, key: KeyRound, letter: MailOpen, tea: Coffee, boat: Sailboat, road: Signpost, day: Sun, wallet: Wallet, shield: Hand, train: TrainFront, quote: Quote };
const LETTERS: Two[] = [["A", "ক"], ["B", "খ"], ["C", "গ"], ["D", "ঘ"]];
/** The answers of this visit, so coming back from the character's page shows the card again. */
const KEEP = "boio-which-character";
/** The answers my profile already has: an old card in this tab must not replace a newer one. */
const KEPT = "boio-which-character-saved";
/** How long the cards shuffle before one is turned. */
const SHUFFLE = 750;
async function whoIs(answers: string): Promise<Match | "failed"> {
  const r = await fetch(`/api/characters/match?a=${answers}`).catch(() => null);
  return r?.ok ? r.json().catch(() => "failed") : "failed";
}
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Props = { /** Who a friend turned out to be, from their link. */ friend?: CharacterId; /** My card from last time, when signed in. */ saved: Match | null };
/** "Which character are you?": the questions, then who the server says that is. Signed in, my profile keeps the latest. */
export function CharacterQuiz({ friend, saved }: Props) {
  const t = useT();
  const num = useNum();
  const [answers, setAnswers] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const [last, setLast] = useState(saved);
  const [found, setFound] = useState<Match | "failed" | null>(null);
  const me = useMe();
  const [replaying, setReplaying] = useState(false);
  const turn = useRef(0);

  const ask = async (a: string, shuffle: boolean) => {
    const mine = ++turn.current;
    setFound(null);
    const [got] = await Promise.all([whoIs(a), shuffle && document.documentElement.dataset.motion !== "off" ? wait(SHUFFLE) : null]);
    if (mine === turn.current) setFound(got);
  };
  useEffect(() => {
    const had = sessionStorage.getItem(KEEP);
    // ?is and ?again ask for the questions; finishing them takes both off the address, so Back finds the card.
    if (!location.search && had?.length === QUESTIONS.length) {
      setAnswers(had);
      void ask(had, false);
    }
  }, []);

  // Also when someone signs in with their card on the screen.
  const done = found && found !== "failed" ? answers : "";
  useEffect(() => {
    if (!me || !done || sessionStorage.getItem(KEPT) === done) return;
    void meApi("POST", "/api/me/which-character", { answers: done }).then((r) => r.ok && sessionStorage.setItem(KEPT, done));
  }, [me, done]);

  const pick = async (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const mine = ++turn.current;
    if (motionOK()) await wait(240);
    if (mine !== turn.current) return;
    const next = answers + i;
    setPicked(null);
    setAnswers(next);
    if (next.length < QUESTIONS.length) return;
    sessionStorage.setItem(KEEP, next);
    sessionStorage.removeItem(KEPT);
    history.replaceState(history.state, "", location.pathname);
    void ask(next, true);
  };
  const back = () => {
    turn.current++;
    setPicked(null);
    setAnswers(answers.slice(0, -1));
  };
  const again = () => {
    turn.current++;
    sessionStorage.removeItem(KEEP);
    setAnswers("");
    setFound(null);
    setLast(null);
  };
  const replay = () => {
    const card = found;
    const mine = ++turn.current;
    setLast(null);
    setFound(null);
    setReplaying(true);
    void wait(SHUFFLE).then(() => {
      if (mine !== turn.current) return;
      setReplaying(false);
      if (card) setFound(card);
      else setLast(last);
    });
  };

  const q = QUESTIONS[answers.length];
  const Art = q && ART[q.art];
  const theirs = friend && getCharacter(friend);
  return (
    <>
      <BackButton href="/characters" />
      <PageTitle>{t("Which character are you?", "আপনি কোন চরিত্র?")}</PageTitle>
      {last && !answers ? (
        <Result found={last} onAgain={again} onMotion={replay} />
      ) : replaying ? (
        <Shuffle />
      ) : q ? (
        <div className="mx-auto mt-2 max-w-xl">
          {theirs && !answers && (
            <p className="mb-4 flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
              <Emblem id={theirs.id} now className="size-12 shrink-0 rounded-full" />
              <span className="font-medium">{t(`Your friend is ${theirs.en}. And you?`, `আপনার বন্ধু ${theirs.bn}। আর আপনি?`)}</span>
            </p>
          )}
          <div className="flex min-h-11 items-center justify-between text-sm tabular-nums text-ink-soft">
            {num(answers.length + 1)}/{num(QUESTIONS.length)}
            {answers ? (
              <Button size="sm" variant="ghost" onClick={back}>
                <ArrowLeft size={16} aria-hidden /> {t("Back", "আগেরটি")}
              </Button>
            ) : (
              <MotionOn />
            )}
          </div>
          <Progress value={(answers.length / QUESTIONS.length) * 100} className="mt-1" />
          <div key={answers.length}>
            <span aria-hidden className="pop mt-6 grid size-14 place-items-center rounded-2xl bg-forest-soft text-forest">
              <Art size={28} />
            </span>
            <h2 className="mt-4 font-serif text-2xl leading-snug" aria-live="polite">
              {t(...q.q)}
            </h2>
            <ul className="stagger mt-5 flex flex-col gap-2.5">
              {q.options.map((o, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => void pick(i)}
                    className={cn(
                      "flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left transition-colors",
                      picked === i ? "border-forest bg-forest-soft" : "border-line-strong/50 bg-surface hover:border-forest hover:bg-forest-soft",
                      picked !== null && picked !== i && "opacity-50",
                    )}
                  >
                    <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-full border text-sm font-semibold", picked === i ? "border-forest bg-forest text-on-forest" : "border-line-strong/50 text-ink-soft")}>
                      {t(...LETTERS[i])}
                    </span>
                    <span className="min-w-0">{t(...o.text)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : !found ? (
        <Shuffle />
      ) : found === "failed" ? (
        <div role="alert" className="mt-10 text-center">
          <p>{t("Couldn't load", "লোড হয়নি")}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => void ask(answers, false)}>
            {t("Try again", "আবার চেষ্টা করুন")}
          </Button>
        </div>
      ) : (
        <Result found={found} friend={friend} onAgain={again} onMotion={replay} />
      )}
    </>
  );
}

/** Faces going by, before one of them stops. */
function Shuffle() {
  const t = useT();
  const [ids] = useState(() => IN_QUIZ.map((c) => c.id).sort(() => Math.random() - 0.5).slice(0, 7));
  const [n, setN] = useState(0);
  useEffect(() => {
    if (document.documentElement.dataset.motion === "off") return;
    // Less motion: a slow cross-fade in place of the quick shuffle.
    const timer = setInterval(() => setN((x) => x + 1), motionOK() ? 110 : 350);
    return () => clearInterval(timer);
  }, []);
  return (
    <div role="status" className="mx-auto mt-4 max-w-md rounded-3xl bg-[#0e161d] px-5 py-14 text-center text-[#fdfaf0] shadow-md">
      <span aria-hidden className="relative mx-auto block size-44">
        {ids.map((id, i) => (
          <Emblem key={id} id={id} now className={cn("absolute inset-0 size-full rounded-3xl motion-reduce:transition-opacity motion-reduce:duration-300", i !== n % ids.length && "opacity-0")} />
        ))}
      </span>
      <p className="mt-6 font-serif text-2xl">{t("Somebody is coming…", "কে যেন আসছে…")}</p>
    </div>
  );
}

/** Where the system asks for less motion (Windows with its animation effects off): one tap turns ours on. */
function MotionOn({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const reduced = useReducedMotion();
  if (!reduced) return null;
  const on = () => {
    applyA11y({ ...loadA11y(), motion: "on" });
    onDone?.();
  };
  return (
    <Button size="sm" variant="ghost" onClick={on}>
      <Sparkles size={16} aria-hidden /> {t("Turn on animations", "অ্যানিমেশন চালু করুন")}
    </Button>
  );
}

function Result({ found, friend, onAgain, onMotion }: { found: Match; friend?: CharacterId; onAgain: () => void; onMotion: () => void }) {
  const t = useT();
  const [sharing, setSharing] = useState(false);
  const c = getCharacter(found.id)!;
  const near = [...found.also.map((id) => ({ id, note: t("close to you", "কাছাকাছি") })), { id: found.opposite, note: t("your opposite", "একদম উল্টো") }];
  // The card leans a little towards the mouse.
  const lean = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || !motionOK()) return;
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - 0.5;
    const y = (e.clientY - box.top) / box.height - 0.5;
    e.currentTarget.style.transform = `perspective(900px) rotateY(${(x * 8).toFixed(1)}deg) rotateX(${(-y * 8).toFixed(1)}deg)`;
  };
  return (
    <div className="mx-auto mt-4 max-w-md">
      <div role="status" className="card-turn">
        <div
          onPointerMove={lean}
          onPointerLeave={(e) => (e.currentTarget.style.transform = "")}
          className="relative overflow-hidden rounded-3xl text-center text-[#fdfaf0] shadow-lg transition-transform duration-200 ease-out"
          style={{ background: `linear-gradient(rgb(12 18 24 / 0.42), rgb(12 18 24 / 0.8)), ${c.ground}` }}
        >
          <span aria-hidden className="pointer-events-none absolute inset-2.5 rounded-[1.1rem] border-2 border-dashed border-[#fdfaf0]/45" />
          <div className="stagger px-7 py-8">
            <Emblem id={c.id} now className="mx-auto size-44 rounded-3xl shadow-xl" />
            <p className="mt-6 text-sm opacity-85">{t("You are", "আপনি")}</p>
            <p className="break-words font-serif text-5xl leading-tight">{t(c.en, c.bn)}</p>
            <p className="mt-1 text-sm opacity-85">{t(...writerOf(c))}</p>
            <p className="mt-4 font-serif text-xl leading-snug">{t(...found.line)}</p>
            {found.shared.length > 0 && (
              <p className="mt-5 flex flex-wrap justify-center gap-2 text-sm font-semibold">
                {found.shared.map((x) => (
                  <span key={x} className="rounded-full bg-[#fdfaf0]/15 px-3 py-1">
                    {t(TRAITS[x][0], TRAITS[x][1])}
                  </span>
                ))}
              </p>
            )}
          </div>
          <span aria-hidden className="sheen" />
        </div>
      </div>
      {friend === found.id && <p className="mt-3 text-center font-medium text-forest">{t("The same as your friend!", "আপনার বন্ধুও তাই!")}</p>}

      <section aria-labelledby="q-you" className="mt-5 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <h2 id="q-you" className="text-sm font-semibold text-forest">
          {t("What you're like", "আপনি কেমন")}
        </h2>
        <p className="mt-1">{t(...found.you)}</p>
      </section>

      <Button className="mt-4 w-full" onClick={() => setSharing(true)}>
        <Share2 size={18} aria-hidden /> {t("Share my card", "আমার কার্ড শেয়ার")}
      </Button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Link href={characterHref(c.id)} className={buttonClass("outline")}>
          {t("Who is this?", "কে ইনি?")}
        </Link>
        <Button variant="outline" onClick={onAgain}>
          <RotateCcw size={16} aria-hidden /> {t("Retake", "আবার খেলুন")}
        </Button>
      </div>

      <p className="mt-2 flex justify-center">
        <MotionOn onDone={onMotion} />
      </p>

      <section aria-labelledby="q-near" className="mt-9">
        <h2 id="q-near" className="font-display text-lg font-semibold tracking-tight">
          {t("Near and far", "কাছের আর দূরের")}
        </h2>
        <ul className="mt-4 flex justify-around gap-3">
          {near.map(({ id, note }) => (
            <li key={id}>
              <CharacterDot c={getCharacter(id)!} note={note} className="w-24" />
            </li>
          ))}
        </ul>
      </section>
      <PictureShare
        open={sharing}
        onClose={() => setSharing(false)}
        title={t("Share my card", "আমার কার্ড শেয়ার")}
        alt={t(`Card: I am ${c.en}`, `কার্ড: আমি ${c.bn}`)}
        file={`boi-o-${c.id}`}
        draw={(format, lang) => makeCharacterImage(c, found.line, found.shared, format, lang)}
        link={{ path: `/quiz/which-character?is=${c.id}`, text: t(`I am ${c.en}. Which character are you?`, `আমি ${c.bn}। আপনি কোন চরিত্র?`) }}
      />
    </div>
  );
}
