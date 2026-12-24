// An owner's picture made ready to keep as the firm's logo (BR-4.3): drawn again at a size a page needs, on white, as a PNG. What is kept is only pixels, never the file itself.

/** The largest a logo is kept, in pixels: sharp in print at the size the PDF gives it. */
const MAX_W = 720;
const MAX_H = 240;
const MAX_FILE = 5 * 1024 * 1024;
export const LOGO_TYPES = ["image/png", "image/jpeg"];

/** The size a picture is drawn at: whole within the limits, its shape kept, never made larger. */
export function logoSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_W / width, MAX_H / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The picture as a PNG data URL, or an Error whose message says what is wrong with it. */
export async function logoFromFile(file: File): Promise<string> {
  if (!LOGO_TYPES.includes(file.type)) throw new Error("Choose a PNG or JPEG picture.");
  if (file.size > MAX_FILE) throw new Error("That picture is over 5 MB. Choose a smaller one.");
  let picture: ImageBitmap;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error("We couldn't read that picture. Try another file.");
  }
  const { width, height } = logoSize(picture.width, picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ink = canvas.getContext("2d");
  if (!ink) throw new Error("We couldn't read that picture. Try another file.");
  // The page is white, so a see-through logo is set on white here.
  ink.fillStyle = "#ffffff";
  ink.fillRect(0, 0, width, height);
  ink.imageSmoothingQuality = "high";
  ink.drawImage(picture, 0, 0, width, height);
  picture.close();
  return canvas.toDataURL("image/png");
}
