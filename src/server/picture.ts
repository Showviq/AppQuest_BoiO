import "server-only";
import sharp from "sharp";
import { ReaderError } from "@/server/reader/error";

/**
 * The browser crops and resizes every picture before it is sent (components/image-cropper.tsx); the largest is a
 * shelf photo of 0.8 megapixels. Anything over this did not come from there: a file of 400 KB can open into
 * 64 megapixels and take hundreds of MB. For every sharp() call that reads what a user sent.
 */
export const PICTURE_MAX_PIXELS = 4_000_000;

export type PictureSize = { w: number; h: number; maxBytes: number };

/** The real type of the bytes, whatever the browser said. */
export function photoType(b: Buffer): "image/webp" | "image/jpeg" | null {
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

/**
 * A picture someone sent, drawn again as WebP no larger than it is shown: only pixels are kept, so no place or
 * camera data (EXIF) and nothing hidden in the file. Turned upright first, since EXIF also says which way is up.
 */
export async function cleanPicture(bytes: Buffer, { w, h, maxBytes }: PictureSize): Promise<Buffer> {
  if (!photoType(bytes)) throw new ReaderError(415, "WebP or JPEG only.");
  if (bytes.length > maxBytes) throw new ReaderError(413, "Picture too large.");
  const unreadable = () => {
    throw new ReaderError(415, "WebP or JPEG only.");
  };
  // Reads the header only, so an oversized picture is refused before it is opened.
  const { width, height } = await sharp(bytes, { limitInputPixels: false }).metadata().catch(unreadable);
  if (width * height > PICTURE_MAX_PIXELS) throw new ReaderError(413, "Picture too large.");
  return sharp(bytes, { limitInputPixels: PICTURE_MAX_PIXELS })
    .rotate()
    .resize({ width: w, height: h, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 })
    .toBuffer()
    .catch(unreadable);
}
