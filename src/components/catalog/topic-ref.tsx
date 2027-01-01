import type { TopicRef } from "@/lib/topic-ref";
import type { Topic } from "@/lib/topics";

/** No "use client": pages call it on the server (lib/topic-ref.ts). `size` of the icon, in px. */
export const topicRef = ({ slug, en, bn, tint, about, icon: Icon }: Topic, size: number): TopicRef => ({
  slug, en, bn, tint, about,
  icon: <Icon size={size} strokeWidth={1.9} />,
});
