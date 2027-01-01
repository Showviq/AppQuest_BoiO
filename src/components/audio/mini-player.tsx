"use client";

// The mini player's place on every page; the player itself is fetched once there is a recording to play.

import dynamic from "next/dynamic";
import { useAudio } from "@/components/audio/audio-store";

const Player = dynamic(() => import("@/components/audio/player").then((m) => m.MiniPlayer), { ssr: false });

/** Keeps page content clear of the fixed mini player. */
export function AudioSpacer() {
  const { book } = useAudio();
  return book ? <div data-audio-spacer className="h-16" aria-hidden /> : null;
}

export function MiniPlayer() {
  return useAudio().book && <Player />;
}
