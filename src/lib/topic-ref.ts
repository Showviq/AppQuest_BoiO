import type { ReactNode } from "react";
import type { Topic } from "@/lib/topics";

/**
 * A topic as pages other than /topic get it from the server: what they show, with its icon already drawn. The list
 * itself (lib/topics.ts, all topics and their icons) stays out of those pages' code: about 17 KB gzipped.
 */
export type TopicRef = Pick<Topic, "slug" | "en" | "bn" | "tint" | "about"> & { icon: ReactNode };

export const topicHref = (slug: string) => `/topic/${slug}`;
