// Passwords, uploaded pictures and charging notices do what the server counts on. No database, no app.
//
//   npx tsx --conditions=react-server scripts/security-rules.ts

import { randomBytes, scryptSync } from "node:crypto";
import sharp from "sharp";
import { PICTURE_MAX_BYTES, PICTURE_PX, REQUEST_COVER, SHELF_PHOTO } from "@/lib/limits";
import { PUBLISHER_COVER, PUBLISHER_LOGO } from "@/lib/publisher-page";
import { checkPassword, hashPassword, needsRehash } from "@/server/auth/password-hash";
import { chargeOutcome } from "@/server/billing/charge-outcome";
import { PICTURE_MAX_PIXELS, type PictureSize, cleanPicture } from "@/server/picture";
import { ReaderError } from "@/server/reader/error";

const wrong: string[] = [];
const need = (ok: boolean, what: string) => ok || wrong.push(what);

async function passwords() {
  // The old format, as users.ts made it until January 2027.
  const salt = randomBytes(16);
  const old = `scrypt$${salt.toString("hex")}$${scryptSync("বই-pass-1", salt, 64).toString("hex")}`;
  need(await checkPassword("বই-pass-1", old), "an old hash no longer verifies");
  need(!(await checkPassword("বই-pass-2", old)), "an old hash takes a wrong password");
  need(needsRehash(old), "an old hash is not renewed");
  const now = await hashPassword("বই-pass-1");
  need(/^scrypt\$\d+\$\d+\$\d+\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(now), "a new hash does not carry its cost");
  need((await checkPassword("বই-pass-1", now)) && !(await checkPassword("বই-pass-2", now)), "a new hash does not verify");
  need(!needsRehash(now), "a new hash would be renewed at every login");
  const cheap = ["scrypt", 1024, 8, 1, salt.toString("hex"), scryptSync("x", salt, 64, { N: 1024 }).toString("hex")].join("$");
  need((await checkPassword("x", cheap)) && needsRehash(cheap), "a hash at another cost is not checked at that cost, or not renewed");
  for (const broken of [undefined, "", "scrypt$$", "scrypt$ab$", "x$y$z"]) need(!(await checkPassword("", broken)), `a broken hash verifies: ${broken}`);
}

const plain = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#456" } });
const refused = (b: Buffer) => cleanPicture(b, SHELF_PHOTO).then(() => 0, (e) => (e instanceof ReaderError ? e.status : -1));
const shape = async (b: Buffer) => {
  const m = await sharp(b).metadata();
  return `${m.format} ${m.width}×${m.height}${m.exif || m.orientation ? " with EXIF" : ""}`;
};

async function pictures() {
  const sizes: PictureSize[] = [{ w: PICTURE_PX, h: PICTURE_PX, maxBytes: PICTURE_MAX_BYTES }, SHELF_PHOTO, REQUEST_COVER, PUBLISHER_COVER, PUBLISHER_LOGO];
  for (const s of sizes) need(s.w * s.h * 4 <= PICTURE_MAX_PIXELS, `${s.w}×${s.h}: too near the limit on pixels`);

  const huge = await plain(8000, 8000).jpeg({ progressive: true, quality: 20 }).toBuffer();
  need(huge.length < SHELF_PHOTO.maxBytes, "the huge test picture should be a small file");
  need((await refused(huge)) === 413, "an 8000×8000 JPEG in a small file is not refused");
  need((await refused(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))) === 415, "an SVG is not refused");
  need((await refused(Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5]))) === 415, "broken bytes with a JPEG's start are not refused");
  const photo = await plain(1200, 675).webp().toBuffer();
  need((await refused(Buffer.concat([photo, Buffer.alloc(SHELF_PHOTO.maxBytes)]))) === 413, "a file over its size is not refused");

  need((await shape(await cleanPicture(photo, SHELF_PHOTO))) === "webp 1200×675", "a picture from the cropper changes size");
  const tiny = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
  need((await shape(await cleanPicture(tiny, PUBLISHER_LOGO))) === "webp 1×1", "the picture the smoke tests send is refused or enlarged");

  // Held sideways: stored 600×400 with red on the left, and EXIF says turn right, so red belongs on top.
  const red = await sharp({ create: { width: 300, height: 400, channels: 3, background: "#f00" } }).png().toBuffer();
  const sideways = await plain(600, 400).composite([{ input: red, left: 0, top: 0 }]).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  need((await shape(sideways)) === "jpeg 600×400 with EXIF", "the sideways test picture has no EXIF");
  const upright = await cleanPicture(sideways, REQUEST_COVER);
  need((await shape(upright)) === "webp 400×600", `a sideways photo is not upright and clean: ${await shape(upright)}`);
  const px = await sharp(upright).removeAlpha().raw().toBuffer();
  const redAt = (x: number, y: number) => px[(y * 400 + x) * 3];
  need(redAt(200, 50) > 200 && redAt(200, 550) < 120, "a sideways photo is turned the wrong way");
}

/** What we can't read is never called paid or unpaid. */
function charges() {
  const say = (paidAmount?: string, balanceDue?: string, statusCode = "S1000") =>
    chargeOutcome({ statusCode, ...(paidAmount !== undefined && { paidAmount }), ...(balanceDue !== undefined && { balanceDue }) }, 5).state;
  need(say("5.00", "0") === "charged" && say("5") === "charged", "a paid tip is not charged");
  need(say("5.00", "n/a") === "unknown" && say("5.00", "") === "unknown", "an unreadable balance counts as nothing due");
  need(say("five", "0") === "unknown" && say(undefined, "0") === "unknown", "an unreadable payment is decided");
  need(say("3.00", "2.00") === "partial" && say("5.00", "1.00") === "partial", "a part payment is not partial");
  need(say("0", "5.00") === "failed" && say("5.00", "0", "E1326") === "failed", "a failed charge is not failed");
}

async function main() {
  await passwords();
  await pictures();
  charges();
  if (wrong.length) {
    console.log(wrong.map((x) => `✗ ${x}`).join("\n"));
    process.exit(1);
  }
  console.log("security: passwords, pictures and charging notices hold");
}
void main();
