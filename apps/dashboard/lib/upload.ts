"use client";

import { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES, UPLOAD_CONTENT_TYPES } from "@wacommerce/shared";
import { api } from "./api";

const MAX_IMAGE_SIDE = 2000;
const SHRINK_ABOVE_BYTES = 1.5 * 1024 * 1024;

export interface PreparedFile {
  name: string;
  contentType: string;
  blob: Blob;
}

const allowed = (type: string) => (UPLOAD_CONTENT_TYPES as readonly string[]).includes(type);

/**
 * Make photos small enough for slow connections and the 5 MB limit:
 * resize to at most 2000 px and re-encode as JPEG. Also converts formats the
 * AI cannot read (e.g. HEIC on iPhone) when the browser can decode them.
 */
export async function prepareFile(file: File): Promise<PreparedFile> {
  if (file.type === "application/pdf") return { name: file.name, contentType: file.type, blob: file };

  const needsConvert = !allowed(file.type);
  if (!needsConvert && file.size <= SHRINK_ABOVE_BYTES) return { name: file.name, contentType: file.type, blob: file };

  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) {
    if (needsConvert) throw new Error(`${file.name}: only photos (JPG, PNG, WebP) and PDFs are allowed.`);
    return { name: file.name, contentType: file.type, blob: file };
  }
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) return { name: file.name, contentType: file.type, blob: file };
  return { name: file.name.replace(/\.[^.]+$/, "") + ".jpg", contentType: "image/jpeg", blob };
}

/** Check the list before uploading; returns a message or null. */
export function checkFiles(files: PreparedFile[]): string | null {
  if (files.length > MAX_UPLOAD_FILES) return `Choose at most ${MAX_UPLOAD_FILES} files.`;
  const big = files.find((f) => f.blob.size > MAX_UPLOAD_BYTES);
  if (big) return `${big.name} is larger than 5 MB. Choose a smaller file.`;
  const bad = files.find((f) => !allowed(f.contentType));
  if (bad) return `${bad.name}: only photos (JPG, PNG, WebP) and PDFs are allowed.`;
  return null;
}

function putWithProgress(url: string, blob: Blob, contentType: string, onProgress: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
    xhr.send(blob);
  });
}

/**
 * Get presigned URLs from the API and upload each file straight to S3.
 * Returns the S3 keys in the same order. Throws an Error with a friendly message.
 */
export async function uploadFiles(
  files: PreparedFile[],
  onProgress?: (perFile: number[]) => void,
): Promise<string[]> {
  const problem = checkFiles(files);
  if (problem) throw new Error(problem);

  const res = await api<{ uploads: { key: string; url: string }[] }>("/uploads", {
    method: "POST",
    body: { files: files.map((f) => ({ name: f.name, contentType: f.contentType, size: f.blob.size })) },
  });
  if (!res.ok) {
    const first = res.error.fields && Object.values(res.error.fields)[0];
    throw new Error(first ?? res.error.message);
  }

  const progress = files.map(() => 0);
  await Promise.all(
    res.data.uploads.map((u, i) =>
      putWithProgress(u.url, files[i].blob, files[i].contentType, (p) => {
        progress[i] = p;
        onProgress?.([...progress]);
      }),
    ),
  );
  return res.data.uploads.map((u) => u.key);
}

export function formatBytes(n: number): string {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}
