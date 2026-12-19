// Upload chat attachments to Cloudinary - the same account and unsigned preset
// the mobile app (clg) uses, so files shared from web open on mobile and vice versa.
// Firestore stores only the resulting URL, never the file itself.

const CLOUD_NAME = process.env.REACT_APP_CLOUDINARY_CLOUD_NAME || "dno7dkoa7";
const UPLOAD_PRESET = process.env.REACT_APP_CLOUDINARY_UPLOAD_PRESET || "clgjone_unsigned";

export const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB

/** "image" | "video" | "audio" | "pdf" | "file" | null (unsupported) */
export const getAttachmentKind = (file) => {
  if (!file) return null;
  const type = file.type || "";
  const name = file.name || "";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(name)) return "video";
  if (type.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|webm)$/i.test(name)) return "audio";
  if (type === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
  if (/\.(docx?|pptx?|xlsx?|txt|csv|zip)$/i.test(name)) return "file";
  return null;
};

const safeSegment = (value) => String(value || "unknown").replace(/[^a-zA-Z0-9_.-]/g, "_");

export const compressImageFile = async (file, maxDim = 1440, quality = 0.82) => {
  if (!file || !file.type?.startsWith("image/") || file.type === "image/gif") return file;
  if (file.size < 250 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" });
  } catch {
    return file;
  }
};

/**
 * Upload a chat file with progress & cancellation support.
 * Returns { url, name, mimeType, kind, size }.
 */
export const uploadChatAttachment = async (
  rawFile,
  { scope = "personal", key, onProgress, signal } = {}
) => {
  const kind = getAttachmentKind(rawFile);
  if (!kind) {
    throw new Error("Unsupported file type. Share images, videos, audio, PDFs, or office documents.");
  }
  const file = kind === "image" ? await compressImageFile(rawFile) : rawFile;
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("Maximum file size is 15MB.");
  }

  const form = new FormData();
  form.append("file", file);
  form.append("upload_preset", UPLOAD_PRESET);
  form.append("folder", `chat_media/${scope === "community" ? "community" : "personal"}/${safeSegment(key)}`);

  // Cloudinary: image/pdf use "image", video/audio use "video", other docs use "raw"
  const resourceType =
    kind === "video" || kind === "audio" ? "video" : kind === "file" ? "raw" : "image";

  const data = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/upload`);

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };
    if (signal) {
      if (signal.aborted) return onAbort();
      signal.addEventListener("abort", onAbort, { once: true });
    }

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && typeof onProgress === "function") {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      try {
        const parsed = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300 && parsed.secure_url) {
          resolve(parsed);
        } else {
          reject(new Error(parsed?.error?.message || "Upload failed. Please try again."));
        }
      } catch {
        reject(new Error("Upload failed. Please try again."));
      }
    };

    xhr.onerror = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(new Error("Network error during upload."));
    };

    xhr.send(form);
  });

  return {
    url: data.secure_url,
    name: file.name || `attachment.${kind}`,
    mimeType: file.type || (kind === "pdf" ? "application/pdf" : `${kind}/*`),
    kind,
    size: file.size,
  };
};
