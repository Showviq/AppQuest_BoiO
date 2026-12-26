// Characters a few demo readers love, and who "Which character are you?" said they are (D-110). Chosen by the
// writers each one already reads. Most demo readers have neither, as with real ones.

import { type CharacterId, type TraitId, getCharacter } from "@/lib/characters";
import { CAST } from "@/server/characters/cast";

type Query = (text: string, values?: unknown[]) => Promise<{ rows: Record<string, string>[]; rowCount: number | null }>;

/** `loves`: the latest first; ids of more characters (db/characters) too. */
const READERS: Record<string, { is?: CharacterId; loves: string[] }> = {
  tanvir: { is: "feluda", loves: ["feluda", "jatayu", "sidhu-jyatha-feluda", "shonku", "dipu"] },
  "nusrat.reads": { is: "apu", loves: ["durga", "apu", "sarbajaya", "labanya"] },
  ayesha_k: { is: "misir-ali", loves: ["misir-ali", "himu", "rupa"] },
  "imran.h": { is: "rashed", loves: ["rashed", "montu", "tuni"] },
  "rafi.bd": { is: "himu", loves: ["himu"] },
  // A private account: only approved followers see hers.
  "anika.r": { is: "durga", loves: ["feluda", "rashed", "kishore-pasha"] },
  "salsabil.u": { is: "parbati", loves: ["himu", "devdas", "parbati", "baker-bhai", "shubhro"] },
  "sharmila.ch": { is: "charulata", loves: ["charulata", "binodini", "ratan", "lalita-parineeta"] },
  "sumaiya.bk": { is: "zina-parker", loves: ["zina-parker", "feluda", "kishore-pasha", "musa-aman", "fogrampercot-tin-goyenda"] },
  "arko.deb": { is: "kakababu", loves: ["kakababu", "shontu", "feluda", "maganlal", "byomkesh"] },
  "iftekhar.m": { loves: ["haddi-khijir", "osman-gani-chilekotha", "apu"] },
  "paromita.a": { is: "labanya", loves: ["amit-ray", "labanya", "srikanta", "rajlakshmi"] },
  "soumik.b": { is: "tenida", loves: ["tenida", "pyalaram-tenida", "habul-sen-tenida", "feluda", "pagla-dashu"] },
  "tanima.h": { loves: ["durga", "hajari-thakur", "shankar"] },
  "labiba.f": { is: "shubhro", loves: ["himu", "shubhro", "farid-mama-bohubrihi", "misir-ali"] },
  "koushik.pal": { is: "animesh", loves: ["animesh", "madhabilata", "dipabali"] },
  "shihab.uk": { is: "byomkesh", loves: ["byomkesh", "ajit", "satyabati-bakshi", "masud-rana", "feluda"] },
  "jannat.mawa": { loves: ["himu", "baker-bhai", "jamila"] },
  "tasnia.pore": { is: "jamila", loves: ["jamila", "rahima-lalsalu", "himu", "durga"] },
};

/** Writes them again from this list: hearts and results of the readers in it only. Returns how many readers. */
export async function seedCharacters(q: Query): Promise<number> {
  const known = new Set((await q("SELECT id FROM library.book_character")).rows.map((r) => r.id));
  const there = new Map((await q("SELECT handle::text AS handle, id FROM identity.app_user WHERE is_demo")).rows.map((u) => [u.handle, u.id]));
  let made = 0;
  for (const [handle, { is, loves }] of Object.entries(READERS)) {
    const id = there.get(handle);
    if (!id) continue;
    await q("DELETE FROM library.character_heart WHERE user_id = $1", [id]);
    await q("DELETE FROM library.which_character WHERE user_id = $1", [id]);
    for (const [i, c] of loves.entries()) {
      if (!getCharacter(c) && !known.has(c)) throw new Error(`${handle} loves "${c}", who is not there (npm run db:characters first)`);
      await q("INSERT INTO library.character_heart (user_id, character_id, created_at) VALUES ($1, $2, now() - ($3 || ' days')::interval)", [id, c, 2 + i * 5 + (made % 4)]);
    }
    const traits: TraitId[] = is ? CAST[is].traits.slice(0, 3) : [];
    if (is) await q("INSERT INTO library.which_character (user_id, character_id, traits, taken_at) VALUES ($1, $2, $3, now() - ($4 || ' days')::interval)", [id, is, traits, 1 + (made % 9)]);
    made++;
  }
  return made;
}
