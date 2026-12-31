#!/usr/bin/env tsx
// Boi-O's own shelves (D-124): a start for a reader who wants a list by subject. They belong to the account
// "boio" (a reserved handle), which nobody can sign in to and which is not among the readers.
// Safe to run again: a shelf that is there is left alone.   npm run db:boio-shelves        (--remove takes them away)
// Books are found by author and title; one that is not in the catalog is named and left out, never guessed.
import pg from "pg";
import { databaseUrl, loadEnv } from "./migrate.mjs";

type Book = [author: string, title: string];
type Shelf = { name: string; about: string; color: string; view?: "covers" | "list"; cover?: "collage" | "fan" | "spines"; books: Book[] };

const TAGORE = "রবীন্দ্রনাথ ঠাকুর";
const SARAT = "শরৎচন্দ্র চট্টোপাধ্যায়";
const BIBHUTI = "বিভূতিভূষণ বন্দ্যোপাধ্যায়";
const BANKIM = "বঙ্কিমচন্দ্র চট্টোপাধ্যায়";
const SUKUMAR = "সুকুমার রায়";
const HA = "হুমায়ূন আহমেদ";
const SELINA = "সেলিনা হোসেন";
const MUJTABA = "সৈয়দ মুজতবা আলী";
const SUNIL = "সুনীল গঙ্গোপাধ্যায়";
const ABANI = "অবনীন্দ্রনাথ ঠাকুর";
const UPENDRA = "উপেন্দ্রকিশোর রায়চৌধুরী";
const WELLS = "H. G. Wells";
const ASIMOV = "Isaac Asimov";
const VERNE = "Jules Verne";
const TWAIN = "Mark Twain";
const STEVENSON = "Robert Louis Stevenson";
const DOYLE = "Sir Arthur Conan Doyle";
const SHAKESPEARE = "William Shakespeare";
const RUSSELL = "Bertrand Russell";

const shelves: Shelf[] = [
  { name: "একাত্তরের উপন্যাস ও গল্প", about: "মুক্তিযুদ্ধ, গল্পে।", color: "#1f5a3a", cover: "collage", books: [[SELINA, "হাঙর নদী গ্রেনেড"], [HA, "১৯৭১"], [HA, "জোছনা ও জননীর গল্প"], ["আহমদ ছফা", "অলাতচক্র"], ["শাহরিয়ার কবির", "একাত্তরের যীশু"], ["তারাশঙ্কর বন্দ্যোপাধ্যায়", "একটি কালো মেয়ের কথা"], ["হাসান আজিজুল হক", "নামহীন গোত্রহীন"], ["ইমদাদুল হক মিলন", "কালোঘোড়া"], ["রাবেয়া খাতুন", "একাত্তরের নিশান"], ["শওকত ওসমান", "জন্ম যদি তব বঙ্গে"]] },
  { name: "একাত্তর: দলিল ও স্মৃতি", about: "যাঁরা দেখেছেন, যাঁরা লিখে রেখেছেন।", color: "#7a2430", view: "list", cover: "fan", books: [["জাহানারা ইমাম", "একাত্তরের দিনগুলি"], ["সুফিয়া কামাল", "একাত্তরের ডায়েরী"], ["Anthony Mascarenhas", "The Rape of Bangladesh"], ["Anthony Mascarenhas", "Bangladesh: A Legacy of Blood"], ["Siddiq Salik", "Witness to Surrender"], ["A A k Niazi", "The Betrayal of East Pakistan"], ["মাসুদুল হক", "বাংলাদেশের স্বাধীনতা যুদ্ধে র এবং সিআইএ"]] },
  { name: "বাংলা উপন্যাসের শুরু এখান থেকে", about: "প্রথমবার পড়ার জন্য দশটি ক্লাসিক।", color: "#2c5866", cover: "collage", books: [[BANKIM, "কপালকুণ্ডলা"], [BANKIM, "দেবী চৌধুরাণী"], [TAGORE, "গোরা"], [TAGORE, "ঘরে বাইরে"], [TAGORE, "শেষের কবিতা"], [SARAT, "শ্রীকান্ত"], [SARAT, "দেবদাস"], [BIBHUTI, "পথের পাঁচালী"], ["মানিক বন্দ্যোপাধ্যায়", "পদ্মানদীর মাঝি"], ["তারাশঙ্কর বন্দ্যোপাধ্যায়", "হাঁসুলী বাঁকের উপকথা"]] },
  { name: "শরৎচন্দ্র, ছোট ছোট", about: "এক বসায় পড়া যায়।", color: "#8a5a2b", cover: "fan", books: [[SARAT, "পরিণীতা"], [SARAT, "রামের সুমতি"], [SARAT, "বিন্দুর ছেলে"], [SARAT, "মেজদিদি"], [SARAT, "বড়দিদি"], [SARAT, "দত্তা"]] },
  { name: "প্রেমের উপন্যাস", about: "পুরোনো দিনের ভালোবাসা।", color: "#9c3353", cover: "collage", books: [[TAGORE, "শেষের কবিতা"], [SARAT, "দেবদাস"], [MUJTABA, "শবনম"], ["বুদ্ধদেব বসু", "তিথিডোর"], ["ফাল্গুনী মুখোপাধ্যায়", "শাপমোচন"], ["যাযাবর", "দৃষ্টিপাত"], [SUNIL, "সোনালী দুঃখ"], ["নিমাই ভট্টাচার্য", "মেমসাহেব"]] },
  { name: "ছোটদের বাংলা ক্লাসিক", about: "রাতে পড়ে শোনানোর জন্য।", color: "#b06a10", cover: "collage", books: [["দক্ষিণারঞ্জন মিত্র মজুমদার", "ঠাকুরমার ঝুলি"], [UPENDRA, "টুনটুনির বই"], [UPENDRA, "গুপি গাইন বাঘা বাইন"], [SUKUMAR, "আবোল তাবোল"], [SUKUMAR, "হ য ব র ল"], [SUKUMAR, "পাগলা দাশু"], [ABANI, "ক্ষীরের পুতুল"], [ABANI, "বুড়ো আংলা"], [BIBHUTI, "আম আঁটির ভেঁপু"]] },
  { name: "অভিযান", about: "পাহাড়, জঙ্গল, সাগর।", color: "#23513f", cover: "collage", books: [[BIBHUTI, "চাঁদের পাহাড়"], [BIBHUTI, "হীরামানিক জ্বলে"], [BIBHUTI, "সুন্দরবনে সাত বৎসর"], [STEVENSON, "Treasure Island"], ["Daniel Defoe", "Robinson Crusoe"], [VERNE, "Around The World in 80 Days"], ["Henry Rider Haggard", "King Solomon's Mines"], ["Jack London", "The Call of the Wild"]] },
  { name: "হাসির বই", about: "মন খারাপের ওষুধ।", color: "#a07a00", cover: "fan", books: [["পরশুরাম", "গড্ডলিকা"], ["ত্রৈলোক্যনাথ মুখোপাধ্যায়", "ডমরু চরিত"], [MUJTABA, "চাচা কাহিনী"], [SUKUMAR, "পাগলা দাশু"], [SUKUMAR, "হ য ব র ল"], ["নারায়ণ গঙ্গোপাধ্যায়", "সুনন্দর জার্নাল"], ["আনিসুল হক", "গদ্য কার্টুন"], ["কালীপ্রসন্ন সিংহ", "হুতোম প্যাঁচার নকশা"]] },
  { name: "ভ্রমণের বই", about: "ঘরে বসে দেশ-বিদেশ।", color: "#1f6673", cover: "collage", books: [["সঞ্জীবচন্দ্র চট্টোপাধ্যায়", "পালামৌ"], [MUJTABA, "দেশে বিদেশে"], [TAGORE, "রাশিয়ার চিঠি"], [TAGORE, "জাপানযাত্রী"], ["অন্নদাশঙ্কর রায়", "পথে প্রবাসে"], ["হরিপ্রভা তাকেদা", "বঙ্গমহিলার জাপান যাত্রা"], ["রামনাথ বিশ্বাস", "আফগানিস্তান ভ্রমণ"], [SUNIL, "ছবির দেশে কবিতার দেশে"], ["Rahul Sankrityayan", "তিব্বতে সওয়া বছর"]] },
  { name: "মঞ্চের বাংলা", about: "নাটক, পড়ার জন্যও।", color: "#6b2a5b", cover: "fan", books: [["দীনবন্ধু মিত্র", "নীল দর্পণ"], ["মীর মশাররফ হোসেন", "জমীদার দর্পণ"], ["মাইকেল মধুসূদন দত্ত", "কৃষ্ণকুমারী"], ["দ্বিজেন্দ্রলাল রায়", "সাজাহান"], [TAGORE, "রক্তকরবী"], [TAGORE, "ডাকঘর"], ["বিজন ভট্টাচার্য", "নবান্ন"], ["উৎপল দত্ত", "টিনের তলোয়ার"]] },
  { name: "রবীন্দ্রনাথের নিজের কথা", about: "স্মৃতি, চিঠি, আত্মকথা।", color: "#5b4630", view: "list", cover: "spines", books: [[TAGORE, "ছেলেবেলা"], [TAGORE, "জীবনস্মৃতি"], [TAGORE, "ছিন্নপত্র"], [TAGORE, "আত্মপরিচয়"], [TAGORE, "য়ুরোপ প্রবাসীর পত্র"]] },
  { name: "ইতিহাসের উপন্যাস", about: "রাজা, বিদ্রোহ, হারানো সময়।", color: "#57361f", cover: "collage", books: [[BANKIM, "রাজসিংহ"], [BANKIM, "দেবী চৌধুরাণী"], [BANKIM, "আনন্দমঠ"], [SELINA, "নীল ময়ূরের যৌবন"], [SUNIL, "সেই সময়"], [SUNIL, "প্রথম আলো"], ["সত্যেন সেন", "আলবেরুনী"], ["সত্যেন সেন", "অভিশপ্ত নগরী"], ["Khushwant Singh", "Train to Pakistan"]] },
  { name: "Science fiction: the first ones", about: "Where it all began.", color: "#26356b", cover: "collage", books: [["Mary Shelley", "Frankenstein"], [VERNE, "Twenty Thousand Leagues Under the Sea"], [VERNE, "A Journey to the Centre of the Earth"], [WELLS, "The Time Machine"], [WELLS, "The Invisible Man"], [WELLS, "The War of the Worlds"], ["Aldous Huxley", "Brave New World"], ["George Orwell", "Nineteen Eighty-Four"], ["Alexander Belyaev", "Amphibian Man"]] },
  { name: "Isaac Asimov: start here", about: "Robots first, then the stars.", color: "#3b2a6a", cover: "fan", books: [[ASIMOV, "I, Robot"], [ASIMOV, "The Caves of Steel"], [ASIMOV, "Foundation"], [ASIMOV, "The End of Eternity"], [ASIMOV, "The Gods Themselves"]] },
  { name: "Mystery and the dark", about: "Best with the lights on.", color: "#1d1d2b", cover: "collage", books: [[DOYLE, "The Hound of the Baskervilles"], [DOYLE, "The Adventures of Sherlock Holmes"], ["Bram Stoker", "Dracula"], ["Mary Shelley", "Frankenstein"], [STEVENSON, "Strange Case of Dr Jekyll and Mr Hyde"], ["Dan Brown", "The Da Vinci Code"]] },
  { name: "Shakespeare in ten plays", about: "Tragedies first.", color: "#6a1f24", view: "list", cover: "spines", books: [[SHAKESPEARE, "Hamlet"], [SHAKESPEARE, "Macbeth"], [SHAKESPEARE, "Othello"], [SHAKESPEARE, "King Lear"], [SHAKESPEARE, "Romeo and Juliet"], [SHAKESPEARE, "Julius Caesar"], [SHAKESPEARE, "The Merchant of Venice"], [SHAKESPEARE, "As You Like It"], [SHAKESPEARE, "The Tempest"]] },
  { name: "World classics for young readers", about: "Good at ten, better at twenty.", color: "#2f6b4f", cover: "collage", books: [["Antoine De Saint Exupery", "The Little Prince"], ["Lewis Carroll", "Alice's Adventures in Wonderland"], [TWAIN, "The Adventures of Tom Sawyer"], [TWAIN, "The Adventures of Huckleberry Finn"], ["Anna Sewell", "Black Beauty"], ["Louisa May Alcott", "Little Women"], ["Rudyard Kipling", "The Jungle Book"], ["L. Frank Baum", "The Wonderful Wizard of Oz"], ["Tetsuko Kuroyanagi", "Totto-Chan: The Little Girl at the Window"]] },
  { name: "Lives, in their own words", about: "Diaries and autobiographies.", color: "#4c4a2a", cover: "fan", books: [["Anne Frank", "Diary of Anne Frank"], ["Helen Keller", "The Story of My Life"], ["M. K. Gandhi", "The Story of My Experiments with Truth"], ["Dr. A. P. J. Abdul Kalam", "Wings of Fire"], ["Benjamin Franklin", "The Autobiography of Benjamin Franklin"], ["Maxim Gorky", "My Childhood"], ["Ernesto Che guevara", "চে গুয়েভারার ডায়েরী"], ["Jawaharlal Nehru", "An Autobiography"]] },
  { name: "First steps in philosophy", about: "Short, clear, no homework.", color: "#33475b", view: "list", cover: "spines", books: [[RUSSELL, "The Conquest of Happiness"], [RUSSELL, "A History of Western Philosophy"], ["Albert Camus", "The Myth of Sisyphus"], ["Rene Descartes", "Discourse on the Method"], ["অমর্ত্য সেন", "The Idea of Justice"], [TAGORE, "মানুষের ধর্ম"], ["Rahul Sankrityayan", "Darshan Digdarshan"]] },
  { name: "The universe, explained", about: "Science for everyone.", color: "#14324a", cover: "collage", books: [["Stephen Hawking", "A Brief History of Time"], ["Stephen Hawking, Leonard Mlodinow", "A Briefer History of Time"], ["Neil deGrasse Tyson", "Astrophysics for People in a Hurry"], ["Brian Greene", "The Elegant Universe – Superstrings, Hidden Dimensions, and the Quest for the Ultimate Theory"], ["Richard A. Muller", "Now – The Physics of Time"], ["J. D. Bernal", "Science in History"]] },
];

loadEnv();
const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
const q = (text: string, values: unknown[] = []) => client.query(text, values);
try {
  await q("BEGIN");
  if (process.argv.includes("--remove")) {
    const r = await q("DELETE FROM identity.app_user WHERE handle = 'boio' AND NOT EXISTS (SELECT 1 FROM identity.credential c WHERE c.user_id = app_user.id)");
    console.log(r.rowCount ? "Boi-O's account and shelves are removed" : "nothing to remove");
  } else {
    const there = (await q("SELECT id FROM identity.app_user WHERE handle = 'boio'")).rows[0];
    const owner =
      there?.id ??
      (await q("INSERT INTO identity.app_user (handle, display_name, bio, show_activity, show_in_readers) VALUES ('boio', 'Boi-O', 'বই-ও-র নিজের শেলফ। Shelves by Boi-O.', false, false) RETURNING id")).rows[0].id;
    let made = 0;
    for (const [i, s] of shelves.entries()) {
      if ((await q("SELECT 1 FROM social.shelf WHERE owner_id = $1 AND name = $2", [owner, s.name])).rowCount) continue;
      const works: string[] = [];
      for (const [author, title] of s.books) {
        const w = (
          await q("SELECT work_id FROM serving.book_search WHERE authors = $1 AND title = $2 AND visibility = 'listed' ORDER BY (cover_url IS NOT NULL) DESC, popularity DESC NULLS LAST LIMIT 1", [author, title])
        ).rows[0]?.work_id;
        if (w) works.push(w);
        else console.log(`  not in the catalog: ${title} (${author})`);
      }
      if (works.length < 4) {
        console.log(`  left out, too few books: ${s.name}`);
        continue;
      }
      const shelf = (
        await q(
          "INSERT INTO social.shelf (owner_id, name, description, is_public, color, view, cover_style, created_at) VALUES ($1, $2, $3, true, $4, $5, $6, now() - $7 * interval '1 hour') RETURNING id",
          [owner, s.name, s.about, s.color, s.view ?? "covers", s.cover ?? "collage", i],
        )
      ).rows[0].id;
      for (const [n, w] of works.entries()) await q("INSERT INTO social.shelf_item (shelf_id, work_id, position) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [shelf, w, n + 1]);
      made++;
    }
    console.log(`${made} shelves made. Next: npm run db:shelf-themes`);
  }
  await q("COMMIT");
} catch (e) {
  await q("ROLLBACK");
  throw e;
} finally {
  await client.end();
}
