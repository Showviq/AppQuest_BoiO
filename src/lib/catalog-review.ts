// Shared by the review queue (server: src/server/catalog/review.ts) and its UI.
// docs/catalog/overview.md "Who may correct what", "Decisions".

import type { SeriesKind } from "@/lib/catalog-series";

export type Bi = [string, string];
export type RefType = "work" | "edition" | "person" | "publisher" | "series";
export type EntityKind = "work" | "person" | "publisher";
/** Pages a staff note can be left on: the report types plus series. */
export type NoteKind = EntityKind | "series";
/** The suggestion reason of a staff note ("Note for the curator"). */
export const STAFF_NOTE = "staff_note";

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
  /** A picture sent with it: a requested book's cover. */
  image?: string;
  /** Shown above everything: what staff must not miss. */
  warn?: Bi;
  facts: { k: Bi; v: string }[];
  refs: { k: Bi; items: Ref[] }[];
  /** Approval picks one of these … */
  choices?: Choice[];
  /** The choice picked at the start: what the reporter named. */
  preset?: string;
  /** … or searches for one of this type. */
  pick?: NoteKind;
  /** Approve is disabled until a choice / pick is made. */
  needChoice?: boolean;
  approve: Bi;
  reject: Bi;
  /** A field fix the librarian may add on approval (suggestions). */
  fix?: { type: EntityKind; fields: string[] };
  /** Approval picks one or more of these (translator_author: who is the translator). */
  people?: Choice[];
};

export type DecideBody = {
  ref: string;
  action: "approve" | "reject" | "skip" | "undo";
  note?: string;
  choice?: string;
  field?: string;
  value?: string;
  /** translator_author: the credited people who are really translators. */
  people?: string[];
};

export const KIND_LABEL: Record<string, Bi> = {
  staff_note: ["Staff notes", "স্টাফ নোট"],
  cover_removal: ["Cover removal", "প্রচ্ছদ সরানো"],
  user_report: ["Reports", "রিপোর্ট"],
  claim: ["Claims", "দাবি"],
  owner_edit: ["Owner edits", "মালিকের সম্পাদনা"],
  isbn_conflict: ["ISBN conflicts", "আইএসবিএন দ্বন্দ্ব"],
  person_link: ["Same person?", "একই ব্যক্তি?"],
  publisher_link: ["Same publisher?", "একই প্রকাশক?"],
  person_dup: ["Duplicate people?", "নকল ব্যক্তি?"],
  publisher_dup: ["Duplicate publishers?", "নকল প্রকাশক?"],
  person_split: ["Several people in one?", "একজনে একাধিক?"],
  merge_work: ["Same book?", "একই বই?"],
  translator_author: ["Translator as author", "অনুবাদক লেখক হিসেবে"],
  work_relation: ["Adaptations", "রূপান্তর"],
  wikidata_match: ["Wikidata (books)", "উইকিডেটা (বই)"],
  person_wikidata: ["Wikidata (people)", "উইকিডেটা (ব্যক্তি)"],
  spelling: ["Spellings", "বানান"],
};

/**
 * Requests a verified owner sends from Studio → Works (D-027). They travel as catalog.suggestion
 * rows like reports, are reviewed in the same queue, and never show in the public report form.
 * Add: on the owner's person/publisher page, note = the book's details. Remove: on the work.
 */
export const OWNER_ADD_WORK = "owner_add_work";
export const OWNER_REMOVE_WORK = "owner_remove_work";
/** A reader's request to add a book. No page exists yet: entity_id is the request's own id. */
export const READER_ADD_WORK = "add_work";
/**
 * What a request to add a book says (suggestion.data). A reader fills in everything but may leave out the
 * ISBN and the cover; an author's or publisher's own name comes from the page they ask on.
 */
export type BookRequest = { title: string; author: string; publisher: string; isbn?: string; noIsbn?: true; info?: string; cover?: string };
export const BOOK_REQUEST_MAX = { title: 200, name: 150, info: 500 } as const;

/** An ISBN-10 or 13 as 13 digits, Bangla digits and dashes allowed; null when its check digit is wrong. */
export function isbn13(input: string): string | null {
  const s = input.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).replace(/[^\dXx]/g, "").toUpperCase();
  const check = (d: string) => (10 - ([...d].reduce((n, x, i) => n + Number(x) * (i % 2 ? 3 : 1), 0) % 10)) % 10;
  if (/^97[89]\d{10}$/.test(s)) return check(s.slice(0, 12)) === Number(s[12]) ? s : null;
  if (!/^\d{9}[\dX]$/.test(s)) return null;
  if ([...s].reduce((n, x, i) => n + (x === "X" ? 10 : Number(x)) * (10 - i), 0) % 11) return null;
  const d = `978${s.slice(0, 9)}`;
  return d + check(d);
}
export const OWNER_REASONS = [OWNER_ADD_WORK, OWNER_REMOVE_WORK, READER_ADD_WORK];

/**
 * A rights holder's request to take a cover down (D-078): sent without an account from the book page, kept as
 * a catalog.suggestion row (data: cover, name, contact), decided by people only (the curator never sees it).
 */
export const REMOVE_COVER = "remove_cover";
/** An email address or a phone number (Bangla digits too). */
export const isContact = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim()) || /^\+?[\d০-৯][\d০-৯\s-]{6,18}$/.test(s.trim());
/** A cover shown on a book page: our stored copy's key or an outside URL. */
export type PageCover = { url: string; label: string };

export const REPORT_REASONS: { id: string; label: Bi; types: EntityKind[]; ownerOnly?: boolean }[] = [
  { id: "wrong_author", label: ["Wrong author", "ভুল লেখক"], types: ["work"] },
  { id: "duplicate", label: ["Duplicate of…", "অন্যটির নকল…"], types: ["work", "person", "publisher"] },
  { id: "wrong_title", label: ["Wrong title or name", "ভুল নাম/শিরোনাম"], types: ["work", "person", "publisher"] },
  { id: "wrong_year", label: ["Wrong year", "ভুল সাল"], types: ["work", "person"] },
  { id: "wrong_cover", label: ["Wrong cover", "ভুল প্রচ্ছদ"], types: ["work"] },
  { id: "not_a_book", label: ["Not a book / spam", "বই নয় / স্প্যাম"], types: ["work"] },
  { id: "other", label: ["Something else", "অন্য কিছু"], types: ["work", "person", "publisher"] },
  { id: OWNER_ADD_WORK, label: ["Owner: add a work", "মালিক: বই যোগ"], types: ["person", "publisher"], ownerOnly: true },
  { id: READER_ADD_WORK, label: ["Add a book", "বই যোগ"], types: ["work"], ownerOnly: true },
  { id: OWNER_REMOVE_WORK, label: ["Owner: remove a work", "মালিক: বই সরান"], types: ["work"], ownerOnly: true },
];

/**
 * "Suggest an edit" on a series page. needs: a book already in the series ("member"), any book
 * ("book"), another series ("series"), a number, a new name, a kind. Approved ones are catalog.decision
 * rows (series-fix.ts) that `desk intake` carries into the core.
 */
export type SeriesNeed = "member" | "book" | "series" | "pos" | "name" | "kind";
export const SERIES_REASONS: { id: string; label: Bi; needs: SeriesNeed[] }[] = [
  { id: "missing_book", label: ["Missing book", "বই বাদ পড়েছে"], needs: ["book", "pos"] },
  { id: "not_in_series", label: ["Doesn't belong", "এই সিরিজের নয়"], needs: ["member"] },
  { id: "wrong_number", label: ["Wrong number", "ভুল ক্রম"], needs: ["member", "pos"] },
  { id: "wrong_name", label: ["Wrong name", "ভুল নাম"], needs: ["name"] },
  { id: "duplicate", label: ["Duplicate of…", "অন্যটির নকল…"], needs: ["series"] },
  { id: "wrong_kind", label: ["Wrong kind", "ভুল ধরন"], needs: ["kind"] },
  { id: "other", label: ["Something else", "অন্য কিছু"], needs: [] },
];
export const SERIES_KIND_LABEL: Record<SeriesKind, Bi> = {
  story: ["Story series", "গল্পের সিরিজ"],
  set: ["Collected works", "সমগ্র / রচনাবলি"],
  parts: ["One book in volumes", "খণ্ডে ভাগ করা বই"],
  list: ["Themed list", "বিষয়ভিত্তিক তালিকা"],
  magazine: ["Magazine", "পত্রিকা"],
};

/** Fields a librarian may set when approving a report (catalog.override; docs/catalog/overview.md "Decisions"). */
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
/** Who may ask to look after a dead author's page. */
export const CLAIM_RELATIONS: { id: string; label: [string, string] }[] = [
  { id: "family", label: ["Family", "পরিবার"] },
  { id: "estate", label: ["Estate or rights holder", "স্বত্বাধিকারী"] },
  { id: "trust", label: ["Trust or foundation", "ট্রাস্ট বা ফাউন্ডেশন"] },
];

export type PageClaim = { signedIn: boolean; claimed: boolean; mine: boolean; pending: boolean };

// ───────────────────────── curation admin (catalog/sql/006_curation.sql) ─────────────────────────

export type CurationRun = {
  id: string;
  started_at: string;
  finished_at: string | null;
  actor: string;
  mode: string;
  summary: Record<string, unknown>;
  actions: number;
  revoked: number;
};

export type CurationAction = {
  id: string;
  run_id: string | null;
  at: string;
  action: string;
  entity: Ref | null;
  /** entity_type / entity_id as stored, when the entity is gone from the build. */
  entity_raw: string | null;
  object: Ref | null;
  confidence: string | null;
  reason: string;
  pattern: string | null;
  /** The catalog.decision it wrote: kind, live or revoked. */
  decision: { id: string; kind: string; revoked_at: string | null } | null;
  override: { id: string; field: string; value: string } | null;
  queue_ref: string | null;
  revoked_at: string | null;
  revoked_by: string | null;
};

export type StaffNote = {
  id: string;
  ref: string;
  status: string;
  created_at: string;
  by: string;
  note: string | null;
  entity: Ref | null;
  target: Ref | null;
  decided_by: string | null;
  decided_at: string | null;
  resolution: string | null;
  pattern: string | null;
};

export const ACTION_LABEL: Record<string, Bi> = {
  merge_work: ["Merged books", "বই একত্র"],
  not_same_work: ["Different books", "ভিন্ন বই"],
  same_person: ["Same person", "একই ব্যক্তি"],
  not_same_person: ["Different people", "ভিন্ন ব্যক্তি"],
  translator_credit: ["Translator credit", "অনুবাদক ক্রেডিট"],
  drop_credit: ["Dropped credit", "ক্রেডিট বাদ"],
  hide: ["Hidden", "লুকানো"],
  unlist: ["Unlisted", "তালিকার বাইরে"],
  set_kind: ["Set kind", "ধরন ঠিক"],
  reject: ["Rejected", "বাতিল"],
  skip: ["Skipped", "পরে দেখা"],
  note_resolved: ["Note resolved", "নোট মীমাংসা"],
  rule_change: ["Rule change", "নিয়ম বদল"],
  audited_ok: ["Audited OK", "যাচাই ঠিক"],
};
