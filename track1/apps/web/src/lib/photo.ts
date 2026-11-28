/** Préparation d'une photo avant envoi : réduite et compressée sur le téléphone. */

export const PHOTO_MAX_SIDE = 1600;
const PHOTO_QUALITY = 0.82;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

/** Dimensions réduites pour que le plus grand côté ne dépasse pas `max` (jamais d'agrandissement). */
export function fitSize(width: number, height: number, max: number = PHOTO_MAX_SIDE) {
  const longest = Math.max(width, height);
  if (longest <= max || longest === 0) return { width, height };
  const k = max / longest;
  return { width: Math.round(width * k), height: Math.round(height * k) };
}

/** Capture le carré central affiché par le viseur (object-fit: cover). */
export function captureFrame(video: HTMLVideoElement): Promise<Blob> {
  const side = Math.min(video.videoWidth, video.videoHeight);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(side, PHOTO_MAX_SIDE);
  const ctx = canvas.getContext("2d");
  if (!side || !ctx) throw new Error("Prise de vue impossible. Réessaie.");
  ctx.drawImage(
    video,
    (video.videoWidth - side) / 2,
    (video.videoHeight - side) / 2,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Prise de vue impossible. Réessaie."))),
      "image/jpeg",
      PHOTO_QUALITY,
    );
  });
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; w: number; h: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, w: bmp.width, h: bmp.height };
    } catch {
      /* format non décodé par createImageBitmap : on essaie <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("image illisible"));
      img.src = url;
    });
    return { source: img, w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Renvoie un JPEG d'au plus 1600 px de côté. Si le navigateur ne sait pas redessiner l'image,
 * on envoie le fichier d'origine quand son format est accepté par le serveur.
 */
export async function compressPhoto(file: Blob): Promise<Blob> {
  try {
    const { source, w, h } = await decode(file);
    const size = fitSize(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas indisponible");
    ctx.drawImage(source, 0, 0, size.width, size.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", PHOTO_QUALITY),
    );
    if (blob) return blob;
  } catch {
    /* repli ci-dessous */
  }
  if (ACCEPTED.includes(file.type)) return file;
  throw new Error("Cette image ne peut pas être lue. Essaie avec une autre photo.");
}
