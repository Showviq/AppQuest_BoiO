// Shared by the review queue (server: src/server/catalog/review.ts) and its UI.
// docs/07-catalog-plan.md D · catalog/README.md "Decisions".

export type Bi = [string, string];
export type RefType = "work" | "edition" | "person" | "publisher";
export type EntityKind = "work" | "person" | "publisher";

/** One catalog entity shown in a queue item, with a link to its page. */
export type Ref = { type: RefType; id: string; label: string; alt?: string | null; sub?: string | null; href?: string | null };
/** Something an approval must pick (candidate work, Wikidata item, credited person …). */
export type Choice = { id: string; label: string; sub?: string | null; href?: string | null };

export type QueueStatus = "open" | "skipped" | "decided";

export type QueueItem = {
  /** review:<id> | suggestion:<id> | claim:<id> | override:<id> */
  ref: string;
  kind: string;
  status: string;
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
  note: string | null;
  rule?: string | null;
  facts: { k: Bi; v: string }[];
  refs: { k: Bi; items: Ref[] }[];
  /** Approval picks one of these … */
  choices?: Choice[];
  /** … or searches for one of this type. */
  pick?: EntityKind;
  /** Approve is disabled until a choice / pick is made. */
  needChoice?: boolean;
  approve: Bi;
  reject: Bi;
  /** A field fix the librarian may add on approval (suggestions). */
  fix?: { type: EntityKind; fields: string[] };
};

export type DecideBody = {
  ref: string;
  action: "approve" | "reject" | "skip" | "undo";
  note?: string;
  choice?: string;
  field?: string;
  value?: string;
};

export const KIND_LABEL: Record<string, Bi> = {
  user_report: ["Reports", "রিপোর্ট"],
  claim: ["Claims", "দাবি"],
  owner_edit: ["Owner edits", "মালিকের সম্পাদনা"],
  isbn_conflict: ["ISBN conflicts", "আইএসবিএন দ্বন্দ্ব"],
  person_link: ["Same person?", "একই ব্যক্তি?"],
  publisher_link: ["Same publisher?", "একই প্রকাশক?"],
  translator_author: ["Translator as author", "অনুবাদক লেখক হিসেবে"],
  work_relation: ["Adaptations", "রূপান্তর"],
  wikidata_match: ["Wikidata (books)", "উইকিডেটা (বই)"],
  person_wikidata: ["Wikidata (people)", "উইকিডেটা (ব্যক্তি)"],
};

export const REPORT_REASONS: { id: string; label: Bi; types: EntityKind[] }[] = [
  { id: "wrong_author", label: ["Wrong author", "ভুল লেখক"], types: ["work"] },
  { id: "duplicate", label: ["Duplicate of…", "অন্যটির নকল…"], types: ["work", "person", "publisher"] },
  { id: "wrong_title", label: ["Wrong title or name", "ভুল নাম/শিরোনাম"], types: ["work", "person", "publisher"] },
  { id: "wrong_year", label: ["Wrong year", "ভুল সাল"], types: ["work", "person"] },
  { id: "wrong_cover", label: ["Wrong cover", "ভুল প্রচ্ছদ"], types: ["work"] },
  { id: "not_a_book", label: ["Not a book / spam", "বই নয় / স্প্যাম"], types: ["work"] },
  { id: "other", label: ["Something else", "অন্য কিছু"], types: ["work", "person", "publisher"] },
];

/** Fields a librarian may set when approving a report (catalog.override; README "Decisions"). */
export const FIX_FIELDS: Record<EntityKind, string[]> = {
  work: ["title", "subtitle", "first_year", "series", "series_pos", "visibility"],
  person: ["name_bn", "name_rom", "born", "died"],
  publisher: ["name_bn", "name_en"],
};

/** What a claimed author / publisher may change on their own books. Never ratings or reviews. */
export const OWNER_FIELDS = ["subtitle", "first_year", "series", "series_pos", "description", "contents"] as const;
export type OwnerField = (typeof OWNER_FIELDS)[number];

export const FIELD_LABEL: Record<string, Bi> = {
  title: ["Title", "শিরোনাম"],
  subtitle: ["Subtitle", "উপশিরোনাম"],
  first_year: ["First published", "প্রথম প্রকাশ"],
  series: ["Series", "সিরিজ"],
  series_pos: ["Number in series", "সিরিজে ক্রম"],
  visibility: ["Visibility", "দৃশ্যমানতা"],
  description: ["Description", "বিবরণ"],
  contents: ["Contents", "সূচি"],
  name_bn: ["Bangla name", "বাংলা নাম"],
  name_rom: ["Latin name", "ইংরেজি নাম"],
  name_en: ["English name", "ইংরেজি নাম"],
  born: ["Born", "জন্ম"],
  died: ["Died", "মৃত্যু"],
  wikidata_qid: ["Wikidata", "উইকিডেটা"],
};

/** Owner-editable values of a work (current, for the edit form). */
export type WorkEditable = {
  subtitle: string | null;
  first_year: number | null;
  series: string | null;
  series_pos: string | null;
  description: string | null;
  contents: string[];
};

/** Claim / ownership state of an author or publisher page for the viewer. */
export type PageClaim = { signedIn: boolean; claimed: boolean; mine: boolean; pending: boolean };
