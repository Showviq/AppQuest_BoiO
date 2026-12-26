// Polls as the API sends them: in a group (one thread, its title is the question) or by Boi-O (no group).

export type PollOption = { n: number; label: string; labelBn?: string; /** Only once I voted, or the poll is closed. */ votes?: number };
export type Poll = {
  id: string;
  /** Boi-O polls only; a group poll's question is its thread's title. */
  question?: string;
  questionBn?: string;
  options: PollOption[];
  /** Readers who voted. */
  total: number;
  /** My answer. */
  mine?: number;
  closesAt?: number;
  closed: boolean;
};
export type NewPoll = { options: string[]; days: number };

export const POLL_OPTIONS = { min: 2, max: 6 } as const;
/** How long a poll can run; 0 = until its writer ends it. */
export const POLL_DAYS = [1, 3, 7, 0] as const;
/** The options as they would be saved: trimmed, empty rows dropped. */
export const pollLabels = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean);
export const pollReady = (xs: string[]) => {
  const l = pollLabels(xs);
  return l.length >= POLL_OPTIONS.min && new Set(l.map((x) => x.toLowerCase())).size === l.length;
};
/** Whole percent of the readers who voted. */
export const share = (votes: number, total: number) => (total ? Math.round((votes / total) * 100) : 0);
