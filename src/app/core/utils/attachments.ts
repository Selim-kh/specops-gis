// Photos and documents attached to markers. They are stored inside the scenario
// as data URLs, so a saved file carries them; photos are scaled down first.

import type { MarkerAttachment } from '../models/military.model';

const PHOTO_MAX_SIDE = 1600;
const PHOTO_QUALITY = 0.82;
export const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;

const SAFE_IMAGE = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/;

/**
 * Only embedded bitmap images are ever shown. Scenario files come from other
 * people: a web address would reveal who opened the file, and SVG can hold scripts.
 */
export function isSafeImage(url: string | undefined): url is string {
  return !!url && SAFE_IMAGE.test(url);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Turns a dropped or picked file into an attachment. Throws with a message for the user. */
export async function readAttachment(file: File): Promise<MarkerAttachment> {
  const base = {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name,
    uploadedAt: new Date().toISOString(),
  };
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
    // Formats the browser can't decode (HEIC) are kept as plain files.
    const url = await scaledPhoto(file).catch(() => null);
    if (url) return { ...base, type: 'image', url, size: formatBytes((url.length * 3) / 4) };
  }
  if (file.size > DOCUMENT_MAX_BYTES) {
    throw new Error(`${file.name} is ${formatBytes(file.size)}; files can be up to ${formatBytes(DOCUMENT_MAX_BYTES)}`);
  }
  return { ...base, type: 'document', url: await dataUrl(file), size: formatBytes(file.size) };
}

async function scaledPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file); // applies the camera's rotation
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', PHOTO_QUALITY);
}

function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

/** Saves an attachment to disk. Never opens it in the app. */
export function downloadAttachment(a: MarkerAttachment): void {
  const url = a.url ?? '';
  const comma = url.indexOf(';base64,');
  if (!url.startsWith('data:') || comma < 0) return;
  const bytes = Uint8Array.from(atob(url.slice(comma + 8)), (c) => c.charCodeAt(0));
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = a.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
}
