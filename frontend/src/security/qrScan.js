// QR decoding that works in every modern browser: jsQR reads the pixels of a camera frame or a photo.
// (The built-in BarcodeDetector exists only in some Chromium browsers, so it is not relied on.)
import jsQR from "jsqr";

const MAX_SIDE = 1200; // big photos are scaled down first: faster, and jsQR copes well at this size

/** Decodes a QR code from a video element, image or canvas. Returns the text or null. */
export function decodeFrom(source, width, height) {
  if (!width || !height) return null;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return jsQR(data, w, h, { inversionAttempts: "attemptBoth" })?.data ?? null;
}

/** Decodes a QR code from an image file (a photo or screenshot of the patient's QR). */
export async function decodeFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return decodeFrom(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const cameraAvailable = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
