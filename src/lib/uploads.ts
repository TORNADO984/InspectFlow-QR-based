import sharp from "sharp";
import { AppError } from "./domain";
export const MAX_UPLOAD = 8 * 1024 * 1024;
export async function sanitizeImage(input: Buffer) {
  if (!input.length || input.length > MAX_UPLOAD)
    throw new AppError("Images must be between 1 byte and 8 MB.");
  try {
    const image = sharp(input, {
      limitInputPixels: 24_000_000,
      animated: false,
      failOn: "warning",
    });
    const info = await image.metadata();
    if (
      !["jpeg", "png", "webp"].includes(info.format ?? "") ||
      (info.pages ?? 1) > 1
    )
      throw new Error("format");
    // Re-encoding without keepMetadata strips EXIF, GPS, XMP and original filenames.
    return await image
      .rotate()
      .resize({
        width: 2000,
        height: 2000,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 85 })
      .toBuffer();
  } catch {
    throw new AppError(
      "Upload a valid single-frame JPEG, PNG or WebP image (maximum 24 megapixels).",
    );
  }
}
