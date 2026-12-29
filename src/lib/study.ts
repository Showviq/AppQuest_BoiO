// How the Study page sorts its books (D-121). Like genres (lib/genres.ts), a field is a
// set of rules over the raw seller categories; a book can be in several fields.

export type StudyField = { slug: string; en: string; bn: string; match: RegExp; except?: RegExp };

const TESTS = /\bbcs\b|job preparation|recruitment|bank(ing)? (diploma|job)|judicial service|\bntrca\b|teachers? registration|ielts|toefl|\bgre\b|gmat|\bsat\b/i;

export const STUDY_FIELDS: StudyField[] = [
  { slug: "jobs", en: "Job tests", bn: "চাকরির প্রস্তুতি", match: /\bbcs\b|job preparation|recruitment|bank(ing)? (diploma|job)|judicial service|\bntrca\b|teachers? registration/i },
  { slug: "language-tests", en: "IELTS & language tests", bn: "আইইএলটিএস ও ভাষা পরীক্ষা", match: /ielts|toefl|\bgre\b|gmat|\bsat\b/i },
  { slug: "medicine", en: "Medicine & nursing", bn: "চিকিৎসা ও নার্সিং", match: /medical|medicine|nursing|dental|pharmac|anatomy|surgery|physiology/i, except: TESTS },
  { slug: "engineering", en: "Engineering", bn: "প্রকৌশল", match: /engineering|architecture/i, except: new RegExp(`computer|${TESTS.source}`, "i") },
  { slug: "computing", en: "Computing", bn: "কম্পিউটার", match: /computer|programming|software|information technology|\bict\b/i, except: TESTS },
  { slug: "law", en: "Law", bn: "আইন", match: /\blaws?\b|\blegal\b|\bllb\b/i, except: TESTS },
  { slug: "business", en: "Business & economics", bn: "ব্যবসা ও অর্থনীতি", match: /accounting|business|management|financ|marketing|banking|econom|\bbba\b|\bmba\b/i, except: TESTS },
  { slug: "science", en: "Science & mathematics", bn: "বিজ্ঞান ও গণিত", match: /physics|chemistry|\bmath|statistics|biology|botany|zoology|agricultur/i, except: TESTS },
  { slug: "arts", en: "Arts & social science", bn: "কলা ও সমাজবিজ্ঞান", match: /history|sociology|social (work|science)|political|philosophy|geography|psychology|(bangla|english|islamic studies|arabic) department|education/i, except: TESTS },
];

const BY_SLUG = new Map(STUDY_FIELDS.map((f) => [f.slug, f]));
export const getStudyField = (slug: string | undefined | null) => (slug ? BY_SLUG.get(slug) : undefined);
export const fieldHas = (f: StudyField, subject: string) => f.match.test(subject) && !f.except?.test(subject);
