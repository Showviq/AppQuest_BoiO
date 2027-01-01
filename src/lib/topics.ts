// Topics (D-125): what a book is set in or about, finer than a genre: an event, a period, a place, a person, a subject.
// A list of our own. Which books belong is decided in the catalog, book by book (docs/catalog/types.md "Topics"), and arrives
// as a subject. "When it was published" is another question: that is the period filter of every list.

import {
  Anchor, Bird, BookHeart, BookOpen, Bot, Brain, Briefcase, Camera, Castle, Cat, Church, CircleDot, Clapperboard,
  CloudLightning, Coins, Columns3, Crown, Dog, Drama, Dna, Eye, Factory, Feather, Fence, Fingerprint, Flag, Flame, Flower2,
  Gavel, Gem, Globe, GraduationCap, Hand, HandHeart, Handshake, Landmark, Languages, Leaf, Lightbulb, Luggage, MapPin, Medal,
  Megaphone, MoonStar, Mountain, MountainSnow, Music, Music2, Newspaper, Palette, PartyPopper, PawPrint, Pen, Plane, Pyramid,
  Radiation, Rocket, Sailboat, Scissors, Ship, Shield, ShieldAlert, Sigma, Siren, Skull, Snowflake, Soup, Sparkles, Star, Sun,
  Sword, Swords, Telescope, Tent, Timer, Trees, Trophy, Users, VenetianMask, Waves, WandSparkles, Wheat, Wind,
  type LucideIcon,
} from "lucide-react";
import { type Genre, TOPIC_MARK, getGenre } from "@/lib/genres";

export const TOPIC_GROUPS = [
  { id: "event", en: "Events", bn: "ঘটনা", tint: "#b3392f" },
  { id: "period", en: "Periods", bn: "সময়", tint: "#8a5a2b" },
  { id: "place", en: "Places", bn: "জায়গা", tint: "#2c7a68" },
  { id: "person", en: "People", bn: "মানুষ", tint: "#2f5d7c" },
  { id: "community", en: "Communities & lives", bn: "জনগোষ্ঠী ও জীবন", tint: "#a0522d" },
  { id: "belief", en: "Faith & epics", bn: "ধর্ম ও মহাকাব্য", tint: "#6b3d7a" },
  { id: "culture", en: "Culture", bn: "সংস্কৃতি", tint: "#a07a10" },
  { id: "society", en: "Society", bn: "সমাজ", tint: "#4d5b6b" },
  { id: "nature", en: "Nature & science", bn: "প্রকৃতি ও বিজ্ঞান", tint: "#3b7a3b" },
  { id: "story", en: "In stories", bn: "গল্পে গল্পে", tint: "#7a2f5d" },
] as const;
export type TopicGroup = (typeof TOPIC_GROUPS)[number]["id"];

/** Drawn as a genre is (icon, tint). */
export type Topic = Pick<Genre, "slug" | "en" | "bn" | "icon" | "tint"> & {
  group: TopicGroup;
  /** One line, where the name alone does not say what is in it. */
  about?: [string, string];
  /** Other words readers type. */
  also?: RegExp;
};

type Row = [slug: string, group: TopicGroup, en: string, bn: string, icon: LucideIcon, about?: [string, string] | null, also?: RegExp];
const ROWS: Row[] = [
  ["language-movement", "event", "Language Movement", "ভাষা আন্দোলন", Megaphone, ["February 1952, and what led to it.", "বায়ান্নর ফেব্রুয়ারি, তার আগে ও পরে।"], /^(1952|২১|একুশ|ekush|বায়ান্ন|১৯৫২)/i],
  ["partition", "event", "Partition of 1947", "দেশভাগ", Scissors, ["Bengal and India divided, and the people who had to leave.", "বাংলা ও ভারতের ভাগ, আর যাঁদের ঘর ছাড়তে হলো।"], /^(1947|১৯৪৭|সাতচল্লিশ|ভারত ভাগ|desh ?bhag)/i],
  ["genocide-1971", "event", "Genocide of 1971", "একাত্তরের গণহত্যা", Skull, ["The killings, the birangona, and the trials that followed.", "গণহত্যা, বীরাঙ্গনা ও যুদ্ধাপরাধের বিচার।"], /^(গণহত্যা|বীরাঙ্গনা|birangona|রাজাকার|razakar|যুদ্ধাপরাধ|war crim)/i],
  ["mass-uprising-1969", "event", "Six Points & 1969", "ছয় দফা ও ঊনসত্তর", Flag, ["Six Points, the Agartala case and the uprising of 1969.", "ছয় দফা, আগরতলা মামলা ও ঊনসত্তরের গণঅভ্যুত্থান।"], /^(1969|৬৯|উনসত্তর|agartala|আগরতলা মামলা)/i],
  ["august-1975", "event", "August to November 1975", "পঁচাত্তরের আগস্ট থেকে নভেম্বর", ShieldAlert, null, /^(1975|১৯৭৫|১৫ আগস্ট|15 aug|জেলহত্যা)/i],
  ["july-2024", "event", "July uprising 2024", "জুলাই গণঅভ্যুত্থান", Hand, null, /^(2024|২০২৪|চব্বিশ|৩৬ জুলাই|36 july)/i],
  ["famine-1943", "event", "Famine of 1943", "পঞ্চাশের মন্বন্তর", Wheat, ["Bengal's great hunger, in stories and in testimony.", "বাংলার মহাদুর্ভিক্ষ, গল্পে ও সাক্ষ্যে।"], /^(1943|১৯৪৩|মন্বন্তর|দুর্ভিক্ষ|bengal fam)/i],
  ["naxalite", "event", "Naxalite years", "নকশাল আন্দোলন", Flame, ["Naxalbari and the 1970s.", "নকশালবাড়ি ও সত্তরের দশক।"], /^(naxal|সত্তর)/i],
  ["freedom-struggle", "event", "Freedom struggle", "স্বাধীনতা সংগ্রাম", Swords, ["Revolutionaries and movements against British rule.", "ব্রিটিশ শাসনের বিরুদ্ধে বিপ্লবী ও আন্দোলন।"], /^(অগ্নিযুগ|সূর্য ?সেন|surya sen|ক্ষুদিরাম|khudiram|swadeshi|স্বদেশী|প্রীতিলতা)/i],
  ["revolt-1857", "event", "Revolt of 1857", "সিপাহী বিদ্রোহ", Sword, null, /^(1857|১৮৫৭|sepoy|মহাবিদ্রোহ)/i],
  ["peasant-revolts", "event", "Peasant revolts", "কৃষক বিদ্রোহ", Wheat, ["Titumir, indigo, the Santal rising, Tebhaga.", "তিতুমীর, নীল বিদ্রোহ, সাঁওতাল বিদ্রোহ, তেভাগা।"], /^(titumir|তিতুমীর|indigo|নীল|tebhaga|তেভাগা|নানকার)/i],
  ["world-war-2", "event", "World War II", "দ্বিতীয় বিশ্বযুদ্ধ", Plane, ["The war, the Holocaust and Hiroshima.", "যুদ্ধ, হলোকস্ট ও হিরোশিমা।"], /^(second world|ww ?2|ww ?ii|বিশ্বযুদ্ধ|holocaust|hitler|হিটলার)/i],
  ["world-war-1", "event", "World War I", "প্রথম বিশ্বযুদ্ধ", Shield, null, /^(first world|ww ?1|ww ?i\b|বিশ্বযুদ্ধ)/i],
  ["russian-revolution", "event", "Russian Revolution", "রুশ বিপ্লব", Star, ["The revolution, Lenin, Stalin and the Soviet Union.", "বিপ্লব, লেনিন, স্তালিন ও সোভিয়েত ইউনিয়ন।"], /^(lenin|লেনিন|stalin|স্তালিন|soviet|সোভিয়েত|october|অক্টোবর)/i],
  ["karbala", "event", "Karbala", "কারবালা", Sun, null, /^(মহররম|muharram|আশুরা|ashura)/i],
  ["crusades", "event", "The Crusades", "ক্রুসেড", Shield, null, /^(salahuddin|saladin|সালাহউদ্দিন|সালাউদ্দিন)/i],
  ["covid", "event", "Covid-19", "করোনাকাল", Radiation, null, /^(corona|করোনা|কোভিড|lockdown|লকডাউন)/i],

  ["ancient-bengal", "period", "Ancient Bengal", "প্রাচীন বাংলা", Landmark, ["Pundra to the Senas, up to 1204.", "পুণ্ড্র থেকে সেন যুগ, ১২০৪ পর্যন্ত।"], /^(pala|পাল যুগ|সেন যুগ|মহাস্থান)/i],
  ["sultans-nawabs", "period", "Sultans & nawabs", "সুলতান ও নবাব", Castle, ["Bengal from 1204 to Plassey.", "১২০৪ থেকে পলাশী পর্যন্ত বাংলা।"], /^(siraj|সিরাজ|plassey|পলাশী|ঈশা|isa khan|বারো ভূঁ)/i],
  ["mughal", "period", "Mughal period", "মুঘল আমল", Crown, ["Emperors, court and Bengal under the Mughals.", "সম্রাট, দরবার ও মুঘল বাংলা।"], /^(mogh?ul|মোগল|মোঘল|akbar|আকবর)/i],
  ["british-rule", "period", "British rule", "ব্রিটিশ আমল", Anchor, ["Plassey to 1947: rebels, indigo and the Swadeshi years.", "পলাশী থেকে ১৯৪৭: বিদ্রোহ, নীল চাষ ও স্বদেশী।"], /^(colonial|ইংরেজ|বৃটিশ|উপনিবেশ|ঔপনিবেশিক)/i],
  ["bengal-renaissance", "period", "19th-century Bengal", "উনিশ শতকের বাংলা", Lightbulb, ["Young Bengal, the Brahmo Samaj, babus and reformers.", "ইয়ং বেঙ্গল, ব্রাহ্মসমাজ, বাবু ও সংস্কারকেরা।"], /^(renaissance|রেনেসাঁ|নবজাগরণ|brahmo|ব্রাহ্ম|derozio|ডিরোজিও)/i],
  ["pakistan-era", "period", "East Pakistan", "পাকিস্তান আমল", Flag, ["1947 to 1970.", "১৯৪৭ থেকে ১৯৭০।"], /^(ayub|আইয়ুব|পূর্ব পাকিস্তান|jinnah|জিন্নাহ)/i],
  ["ancient-india", "period", "Ancient India", "প্রাচীন ভারত", Columns3, null, /^(ashoka|অশোক|maurya|মৌর্য|হরপ্পা|harappa|চাণক্য|chanakya|indus)/i],
  ["ancient-egypt", "period", "Ancient Egypt", "প্রাচীন মিশর", Pyramid, null, /^(pyramid|পিরামিড|pharaoh|ফারাও|মিশর|মিসর|cleopatra|ক্লিওপেট্রা|mumm)/i],
  ["greece-rome", "period", "Greece & Rome", "গ্রিস ও রোম", Columns3, ["History, philosophers and the myths.", "ইতিহাস, দার্শনিক আর পুরাণ।"], /^(greek|গ্রিক|গ্রীক|roman|রোমান|সক্রেটিস|socrates|alexander|আলেকজান্ডার|troy|mytholog)/i],
  ["caliphs-golden-age", "period", "Caliphs & the golden age of Islam", "খলিফা ও মুসলিম স্বর্ণযুগ", MoonStar, null, /^(andalus|আন্দালুস|abbasid|আব্বাসীয়|খিলাফত|baghdad|বাগদাদ|ibn|ইবনে)/i],
  ["ottomans", "period", "The Ottomans", "উসমানীয় সাম্রাজ্য", MoonStar, null, /^(turk|তুরস্ক|ottoman|অটোমান|সুলতান সুলেমান|istanbul|ইস্তাম্বুল)/i],

  ["dhaka", "place", "Dhaka", "ঢাকা", Castle, ["The city, old and new.", "পুরোনো ও নতুন শহর।"], /^(dacca|পুরান ঢাকা|old dhaka)/i],
  ["kolkata", "place", "Kolkata", "কলকাতা", Landmark, null, /^(calcutta|কোলকাতা|কলিকাতা)/i],
  ["chittagong", "place", "Chattogram & Cox's Bazar", "চট্টগ্রাম ও কক্সবাজার", Ship, null, /^(chittagong|চাটগাঁ|cox)/i],
  ["hill-tracts", "place", "Hill Tracts", "পার্বত্য চট্টগ্রাম", Mountain, null, /^(chakma|চাকমা|পাহাড়|rangamati|রাঙামাটি|bandarban|বান্দরবান)/i],
  ["sylhet", "place", "Sylhet & the haors", "সিলেট ও হাওর", CloudLightning, null, /^(haor|হাওড়|হাসন|hason|hasan raja|শ্রীহট্ট)/i],
  ["north-bengal", "place", "North Bengal", "উত্তরবঙ্গ", Wind, ["Rajshahi, Rangpur, Bogura, Dinajpur, Cooch Behar.", "রাজশাহী, রংপুর, বগুড়া, দিনাজপুর, কোচবিহার।"], /^(rajshahi|রাজশাহী|rangpur|রংপুর|bogura|bogra|বগুড়া|dinajpur|দিনাজপুর|pabna|পাবনা)/i],
  ["south-bengal", "place", "Barishal, Khulna & Jashore", "বরিশাল, খুলনা ও যশোর", Sailboat, ["With Kushtia and Faridpur.", "কুষ্টিয়া ও ফরিদপুরসহ।"], /^(barisal|kushtia|কুষ্টিয়া|jessore|যশোহর|faridpur|ফরিদপুর)/i],
  ["mymensingh", "place", "Mymensingh", "ময়মনসিংহ", MapPin, null, /^(tangail|টাঙ্গাইল|netrokona|নেত্রকোনা|kishoreganj|কিশোরগঞ্জ|jamalpur|জামালপুর)/i],
  ["cumilla-noakhali", "place", "Cumilla & Noakhali", "কুমিল্লা ও নোয়াখালী", MapPin, null, /^(comilla|feni|ফেনী|brahmanbaria|ব্রাহ্মণবাড়িয়া|chandpur|চাঁদপুর)/i],
  ["sundarbans", "place", "Sundarbans", "সুন্দরবন", Trees, ["Tigers, honey collectors, Bonbibi.", "বাঘ, মৌয়াল আর বনবিবি।"], /^(sunder|বাদাবন|বনবিবি)/i],
  ["rivers", "place", "Rivers of Bengal", "বাংলার নদী", Waves, null, /^(padma|পদ্মা|meghna|মেঘনা|নদী|jamuna|যমুনা)/i],
  ["tea-gardens", "place", "Tea gardens", "চা বাগান", Leaf, null, /^(tea|চা$)/i],
  ["shantiniketan", "place", "Shantiniketan", "শান্তিনিকেতন", GraduationCap, null, /^(santiniketan|বিশ্বভারতী|visva|শিলাইদহ|shilaidah)/i],
  ["tripura-assam", "place", "Tripura & Assam", "ত্রিপুরা ও আসাম", Mountain, null, /^(barak|বরাক|silchar|শিলচর|manipur|মণিপুর|অসম|agartala|আগরতলা)/i],
  ["himalaya", "place", "Himalaya", "হিমালয়", MountainSnow, null, /^(everest|এভারেস্ট|nepal|নেপাল|tibet|তিব্বত|bhutan|ভুটান|darjeeling|দার্জিলিং)/i],
  ["kashmir", "place", "Kashmir", "কাশ্মীর", MountainSnow],
  ["afghanistan", "place", "Afghanistan", "আফগানিস্তান", Mountain, null, /^(kabul|কাবুল|taliban|তালেবান)/i],
  ["iran", "place", "Iran", "ইরান", Gem, null, /^(persia|পারস্য|khayyam|ওমর খৈয়াম)/i],
  ["palestine", "place", "Palestine", "ফিলিস্তিন", Flag, null, /^(gaza|গাজা|jerusalem|জেরুজালেম|israel|ইসরায়েল)/i],
  ["rohingya", "place", "Rohingya & Arakan", "রোহিঙ্গা ও আরাকান", Tent, null, /^(রাখাইন|rakhine|myanmar|মিয়ানমার)/i],
  ["china", "place", "China", "চীন", Gem, null, /^(চিন|mao|মাও)/i],
  ["japan", "place", "Japan", "জাপান", Sun, null, /^(samurai|সামুরাই|haiku|হাইকু|tokyo)/i],
  ["russia", "place", "Russia", "রাশিয়া", Snowflake, null, /^(রুশ|moscow|মস্কো|siberia)/i],
  ["latin-america", "place", "Latin America", "লাতিন আমেরিকা", Globe, null, /^(cuba|কিউবা|che|চে |mexico|মেক্সিকো|brazil|ব্রাজিল|inca|maya|ল্যাটিন)/i],
  ["africa", "place", "Africa", "আফ্রিকা", Globe, null, /^(mandela|ম্যান্ডেলা|kenya|nigeria|কেনিয়া)/i],
  ["poles", "place", "The Arctic & Antarctica", "উত্তর ও দক্ষিণ মেরু", Snowflake, null, /^(মেরু|north pole|south pole|antarctic|অ্যান্টার্কটিকা|eskimo)/i],

  ["rabindranath", "person", "About Rabindranath", "রবীন্দ্রনাথকে নিয়ে", Feather, null, /^(tagore|রবীন্দ্র|robindro|rabindra)/i],
  ["nazrul", "person", "About Nazrul", "নজরুলকে নিয়ে", Flame, null, /^(nazrul|নজরুল|কাজী নজ|kazi naz)/i],
  ["bangabandhu", "person", "About Sheikh Mujib", "শেখ মুজিবকে নিয়ে", Users, null, /^(bangabandhu|বঙ্গবন্ধু|mujib|মুজিব|৭ মার্চ|7 march)/i],
  ["lalon", "person", "Lalon", "লালন", Music2, null, /^(lalan|লালন)/i],
  ["vidyasagar", "person", "Vidyasagar", "বিদ্যাসাগর", BookOpen],
  ["rammohun", "person", "Rammohun Roy", "রামমোহন রায়", BookOpen],
  ["michael-madhusudan", "person", "Michael Madhusudan", "মাইকেল মধুসূদন", Pen],
  ["bankim", "person", "About Bankim", "বঙ্কিমচন্দ্রকে নিয়ে", Pen],
  ["sarat", "person", "About Saratchandra", "শরৎচন্দ্রকে নিয়ে", Pen],
  ["jibanananda", "person", "About Jibanananda", "জীবনানন্দকে নিয়ে", Feather, null, /^(বনলতা|banalata)/i],
  ["begum-rokeya", "person", "Begum Rokeya", "বেগম রোকেয়া", BookHeart, null, /^(rokeya|রোকেয়া)/i],
  ["vivekananda", "person", "Vivekananda", "স্বামী বিবেকানন্দ", Sun, null, /^(বিবেকানন্দ|nivedita|নিবেদিতা)/i],
  ["ramakrishna", "person", "Ramakrishna", "শ্রীরামকৃষ্ণ", HandHeart, null, /^(রামকৃষ্ণ|sarada|সারদা|dakshineswar|দক্ষিণেশ্বর)/i],
  ["chaitanya", "person", "Sri Chaitanya", "শ্রীচৈতন্য", Music, null, /^(চৈতন্য|নিমাই|nimai|নবদ্বীপ)/i],
  ["netaji", "person", "Netaji Subhas", "নেতাজি সুভাষ", Medal, null, /^(subhas|সুভাষ|নেতাজী|আজাদ হিন্দ)/i],
  ["gandhi", "person", "Gandhi", "মহাত্মা গান্ধী", Handshake, null, /^(গান্ধী|গান্ধি)/i],
  ["nehru-indira", "person", "Nehru & Indira Gandhi", "নেহরু ও ইন্দিরা গান্ধী", Landmark],
  ["huq-suhrawardy", "person", "Fazlul Huq & Suhrawardy", "শেরে বাংলা ও সোহরাওয়ার্দী", Landmark, null, /^(শেরেবাংলা|ফজলুল হক|সোহরাওয়ার্দী|fazlul haq)/i],
  ["bhashani", "person", "Bhashani", "মওলানা ভাসানী", Megaphone, null, /^(ভাসানী|ভাসানি)/i],
  ["tajuddin", "person", "Tajuddin & the Mujibnagar government", "তাজউদ্দীন ও মুজিবনগর সরকার", Briefcase, null, /^(মুজিবনগর|তাজউদ্দিন|জাতীয় চার|চার নেতা)/i],
  ["zia-khaleda", "person", "Ziaur Rahman & Khaleda Zia", "জিয়াউর রহমান ও খালেদা জিয়া", Users, null, /^(zia|জিয়া|খালেদা|bnp|বিএনপি)/i],
  ["sheikh-hasina", "person", "Sheikh Hasina", "শেখ হাসিনা", Users, null, /^(hasina|হাসিনা)/i],
  ["satyajit-ray", "person", "About Satyajit Ray", "সত্যজিৎ রায়কে নিয়ে", Clapperboard],
  ["humayun-ahmed", "person", "About Humayun Ahmed", "হুমায়ূন আহমেদকে নিয়ে", Pen],
  ["marx", "person", "Marx & Marxism", "মার্কস ও মার্কসবাদ", Factory, null, /^(মার্ক্স|communis|কমিউনিস্ট|সাম্যবাদ|engels)/i],
  ["scientists", "person", "Scientists", "বিজ্ঞানী", Lightbulb, null, /^(einstein|আইনস্টাইন|newton|নিউটন|জগদীশ|hawking|হকিং|darwin)/i],
  ["nobel", "person", "Nobel Prize winners", "নোবেলজয়ী", Trophy],

  ["bauls", "community", "Bauls & fakirs", "বাউল ও ফকির", Music2],
  ["indigenous", "community", "Indigenous peoples", "আদিবাসী", Tent, null, /^(santal|সাঁওতাল|garo|গারো|adivasi|munda|মুন্ডা|khasi|খাসি)/i],
  ["dalit-caste", "community", "Caste & Dalits", "জাতপাত ও দলিত", Users, null, /^(ambedkar|আম্বেদকর|মতুয়া|matua|দলিত)/i],
  ["refugees", "community", "Refugees", "উদ্বাস্তু ও শরণার্থী", Luggage, null, /^(শরণার্থী|ছিটমহল)/i],
  ["migrants", "community", "Life abroad", "প্রবাসজীবন", Plane, null, /^(immigra|emigra|অভিবাস|প্রবাসী|diaspora)/i],
  ["zamindars", "community", "Zamindars", "জমিদার", Crown],
  ["workers", "community", "Workers", "শ্রমিক", Factory, null, /^(labou?r|garment|গার্মেন্টস|পোশাক|মে দিবস|trade union)/i],
  ["sex-workers", "community", "Courtesans & sex workers", "গণিকা ও যৌনকর্মী", VenetianMask, null, /^(যৌনকর্মী|বাইজি|পতিতা|prostitut)/i],
  ["lgbt", "community", "Hijra & LGBT lives", "হিজড়া ও এলজিবিটি", Users, null, /^(transgender|ট্রান্স|gay|lesbian|queer|সমকাম)/i],

  ["mahabharata", "belief", "Mahabharata & Krishna", "মহাভারত ও কৃষ্ণ", Swords, null, /^(krishna|শ্রীকৃষ্ণ|কুরুক্ষেত্র|কর্ণ|karna|draupadi|দ্রৌপদী)/i],
  ["ramayana", "belief", "Ramayana", "রামায়ণ", Sun, null, /^(রাবণ|sita|সীতা|রাম$)/i],
  ["buddha", "belief", "Buddha & Buddhism", "বুদ্ধ ও বৌদ্ধধর্ম", Flower2, null, /^(বৌদ্ধ|অতীশ|atish)/i],
  ["christianity", "belief", "Jesus & Christianity", "যিশু ও খ্রিষ্টধর্ম", Church, null, /^(bible|বাইবেল|খ্রিস্ট|খ্রীষ্ট|যীশু|teresa|তেরেসা)/i],
  ["sufis", "belief", "Sufis", "সুফি", Sparkles, null, /^(rumi|রুমি|সূফী|সুফী|তাসাউফ)/i],
  ["vaishnav-padabali", "belief", "Vaishnava poetry & faith", "বৈষ্ণব পদাবলি ও ধর্ম", Music, null, /^(পদাবলী|পদাবলি|চণ্ডীদাস|বিদ্যাপতি|কীর্তন)/i],

  ["mangalkavya", "culture", "Charyapada to puthi", "চর্যাপদ থেকে পুঁথি", BookOpen, ["Bengali literature before 1800.", "১৮০০ সালের আগের বাংলা সাহিত্য।"], /^(মঙ্গলকাব্য|mangal|মনসা|বেহুলা|পুঁথি|puthi|আলাওল|গীতিকা|মধ্যযুগ)/i],
  ["folk-culture", "culture", "Folk culture", "লোকসংস্কৃতি", Hand, ["Folklore, songs, art, proverbs, fairs.", "লোককথা, গান, শিল্প, প্রবাদ, মেলা।"], /^(folk|লোক|প্রবাদ|proverb|নকশি|ধাঁধা|ফোকলোর)/i],
  ["festivals", "culture", "Festivals", "উৎসব", PartyPopper, null, /^(boishakh|বৈশাখ|পূজা|puja|ঈদ|eid|নববর্ষ)/i],
  ["food-culture", "culture", "Food & its history", "খাবার ও তার ইতিহাস", Soup, null, /^(food|খাদ্য|ইলিশ|hilsa|বিরিয়ানি)/i],
  ["bangla-language", "culture", "The Bangla language", "বাংলা ভাষা", Languages, ["Spelling, dialects, the history of words.", "বানান, উপভাষা, শব্দের ইতিহাস।"], /^(বানান|spelling|উচ্চারণ|dialect|উপভাষা|আঞ্চলিক ভাষা|linguist)/i],
  ["books-libraries", "culture", "Books about books", "বই নিয়ে বই", BookHeart, null, /^(librar|গ্রন্থাগার|পাঠাগার|bookshop|বইপাড়া|বই পড়া)/i],
  ["journalism", "culture", "Journalism & the press", "সাংবাদিকতা ও সংবাদপত্র", Newspaper, null, /^(newspaper|সাংবাদিক|সংবাদপত্র|গণমাধ্যম|media)/i],
  ["cinema", "culture", "Cinema", "চলচ্চিত্র", Clapperboard, null, /^(film|সিনেমা|movie|চিত্রনাট্য|ঋত্বিক)/i],
  ["theatre", "culture", "Theatre", "থিয়েটার", Drama, null, /^(theater|নাট্য|রঙ্গমঞ্চ|অভিনয়|acting)/i],
  ["painting", "culture", "Painters & paintings", "চিত্রকলা ও চিত্রকর", Palette, null, /^(জয়নুল|zainul|সুলতান|sultan|van gogh|ভ্যান গগ|art$|artist)/i],
  ["photography", "culture", "Photography", "আলোকচিত্র", Camera, null, /^(ফটোগ্রাফি|photo)/i],
  ["football", "culture", "Football", "ফুটবল", CircleDot, null, /^(soccer|messi|মেসি|maradona|ম্যারাডোনা|world cup|বিশ্বকাপ)/i],
  ["cricket", "culture", "Cricket", "ক্রিকেট", Trophy],
  ["chess", "culture", "Chess", "দাবা", Crown],

  ["feminism", "society", "Women's rights", "নারীর অধিকার", Users, null, /^(feminis|নারীবাদ|নারী ?মুক্তি|gender|জেন্ডার)/i],
  ["communal-riots", "society", "Communalism & riots", "সাম্প্রদায়িকতা ও দাঙ্গা", Siren, null, /^(riot|দাঙ্গা|হিন্দু ?-?মুসলমান|babri|বাবরি|minorit|সংখ্যালঘু)/i],
  ["poverty-microcredit", "society", "Poverty & microcredit", "দারিদ্র্য ও ক্ষুদ্রঋণ", Coins, null, /^(grameen|গ্রামীণ ব্যাংক|yunus|ইউনূস|brac|ব্র্যাক|দারিদ্র)/i],
  ["prison", "society", "Prison", "কারাগার", Fence, null, /^(jail|জেল|কারা)/i],
  ["courtroom", "society", "Courts & trials", "আদালত ও মামলা", Gavel, null, /^(court|trial|lawyer|উকিল|মামলা|বিচার)/i],
  ["mental-health", "society", "Mental health", "মানসিক স্বাস্থ্য", Brain, null, /^(depress|বিষণ্নতা|বিষণ্ণতা|autis|অটিজম|anxiety|suicid|আত্মহত্যা)/i],
  ["climate-disasters", "society", "Climate & disasters", "জলবায়ু ও দুর্যোগ", CloudLightning, null, /^(cyclone|ঘূর্ণিঝড়|flood|বন্যা|earthquake|ভূমিকম্প|পরিবেশ|environment)/i],

  ["birds", "nature", "Birds", "পাখি", Bird],
  ["wildlife", "nature", "Tigers, elephants & the wild", "বাঘ, হাতি ও বন্যপ্রাণী", PawPrint, null, /^(tiger|বাঘ|elephant|হাতি|শিকার|hunt|corbett|করবেট|animal|প্রাণী)/i],
  ["cats", "nature", "Cats", "বিড়াল", Cat],
  ["dogs", "nature", "Dogs", "কুকুর", Dog],
  ["trees", "nature", "Trees, flowers & gardens", "গাছ, ফুল ও বাগান", Trees, null, /^(plant|উদ্ভিদ|বৃক্ষ|বাগান|garden|flower|ফুল)/i],
  ["sea", "nature", "Sea & ships", "সমুদ্র ও জাহাজ", Ship, null, /^(ship|জাহাজ|pirate|জলদস্যু|titanic|টাইটানিক|ocean|সাগর|whale|shark)/i],
  ["space", "nature", "Space", "মহাকাশ", Telescope, null, /^(astronom|জ্যোতির্বিজ্ঞান|universe|মহাবিশ্ব|planet|black hole|ব্ল্যাক ?হোল)/i],
  ["evolution", "nature", "Evolution & dinosaurs", "বিবর্তন ও ডাইনোসর", Dna, null, /^(dinosaur|ডাইনোসর|darwin|ডারউইন|বিবর্তন|prehistor)/i],
  ["maths", "nature", "The joy of maths", "গণিতের আনন্দ", Sigma, null, /^(math|গণিত)/i],
  ["robots-ai", "nature", "Robots & AI", "রোবট ও কৃত্রিম বুদ্ধিমত্তা", Bot, null, /^(ai$|artificial|কৃত্রিম|রোবট|robot)/i],

  ["spies", "story", "Spies", "গুপ্তচর", Eye, null, /^(spy|স্পাই|espionage|cia|mossad|মোসাদ|james bond)/i],
  ["mafia-gangs", "story", "Mafia & bandits", "মাফিয়া ও ডাকাত", Fingerprint, null, /^(gang|গডফাদার|godfather|ডাকাত)/i],
  ["serial-killers", "story", "Serial killers", "সিরিয়াল কিলার", Fingerprint],
  ["vampires", "story", "Vampires & werewolves", "ভ্যাম্পায়ার ও নেকড়েমানব", MoonStar, null, /^(dracula|ড্রাকুলা|werewol|পিশাচ)/i],
  ["witches-magic", "story", "Witches, wizards & tantrics", "ডাইনি, জাদুকর ও তান্ত্রিক", WandSparkles, null, /^(wizard|জাদু|যাদু|magic|harry potter|হ্যারি পটার|তন্ত্র|tantra)/i],
  ["dragons", "story", "Dragons", "ড্রাগন", Flame],
  ["aliens", "story", "Aliens & UFOs", "এলিয়েন ও ইউএফও", Rocket, null, /^(ufo|ভিনগ্রহ)/i],
  ["time-travel", "story", "Time travel", "সময় ভ্রমণ", Timer, null, /^(টাইম মেশিন|time machine|টাইম ট্রাভেল)/i],
  ["zombies-apocalypse", "story", "Dystopia & the end of the world", "ডিস্টোপিয়া ও পৃথিবীর শেষ", Radiation, null, /^(zombie|জম্বি|apocaly|1984|hunger games)/i],
];

const TINT = Object.fromEntries(TOPIC_GROUPS.map((g) => [g.id, g.tint])) as Record<TopicGroup, string>;
export const TOPICS: Topic[] = ROWS.map(([slug, group, en, bn, icon, about, also]) => ({ slug, group, en, bn, icon, tint: TINT[group], about: about ?? undefined, also }));

/** Discover's row: a few of each kind. */
export const FEATURED_TOPICS = ["language-movement", "rabindranath", "dhaka", "partition", "mughal", "space", "sundarbans", "bauls", "mahabharata", "cinema", "world-war-2", "birds", "nazrul", "kolkata"];

/** 1971 is a genre of its own; readers look for it among the events. */
export const LIBERATION_WAR = getGenre("liberation-war")!;

/** Topics whose name or other words begin with this, all of them: the filter of /topic. */
export const findTopics = (q: string) => matchTopics(q, TOPICS.length);

/** With fewer books than this a topic is not offered: a page of five books answers nobody. */
export const TOPIC_MIN = 15;
export const offeredTopics = (counts: Record<string, number>) => TOPICS.filter((x) => (counts[x.slug] ?? 0) >= TOPIC_MIN);

const BY_SLUG = new Map(TOPICS.map((x) => [x.slug, x]));
export const getTopic = (slug: string | null | undefined) => (slug ? BY_SLUG.get(slug) : undefined);
export { topicHref } from "@/lib/topic-ref";
/** A topic among a shelf's themes (social.shelf.themes), beside genre slugs. */
export const topicTheme = (slug: string) => `topic:${slug}`;

export const topicsOfSubjects = (subjects: string[]) => TOPICS.filter((x) => subjects.includes(TOPIC_MARK + x.slug));

const named = (x: { en: string; bn: string }, n: string) =>
  [x.en, x.bn].some((name) => name.toLowerCase().startsWith(n) || name.toLowerCase().split(" ").some((w) => w.startsWith(n)));

/** Topics whose name begins a word of the search (English or Bangla), for the suggest box. */
export function matchTopics(q: string, max = 2): Topic[] {
  const n = q.trim().toLowerCase();
  if (n.length < 2) return [];
  return TOPICS.filter((x) => named(x, n) || x.also?.test(n)).slice(0, max);
}

/** The same for 1971, which is not in TOPICS. */
export function matchesLiberationWar(q: string) {
  const n = q.trim().toLowerCase();
  return n.length > 1 && (named(LIBERATION_WAR, n) || /^(1971|১৯৭১|71$|৭১$|একাত্তর|স্বাধীনতা|independence)/.test(n));
}
