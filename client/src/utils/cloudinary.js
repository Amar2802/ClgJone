// Upload chat attachments to Cloudinary - the same account and unsigned preset
// the mobile app (clg) uses, so files shared from web open on mobile and vice versa.
// Firestore stores only the resulting URL, never the file itself.

const CLOUD_NAME = process.env.REACT_APP_CLOUDINARY_CLOUD_NAME || "dno7dkoa7";
const UPLOAD_PRESET = process.env.REACT_APP_CLOUDINARY_UPLOAD_PRESET || "clgjone_unsigned";

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

/** "image" | "pdf" | null (unsupported) - same type names the mobile app uses. */
export const getAttachmentKind = (file) => {
  if (!file) return null;
  if (file.type?.startsWith("image/")) return "image";
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name || "")) return "pdf";
  return null;
};

const safeSegment = (value) => String(value || "unknown").replace(/[^a-zA-Z0-9_.-]/g, "_");

/**
 * Upload a chat file. Mirrors mobile's folders:
 *   chat_media/personal/<chatKey>   or   chat_media/community/<roomId>
 * Returns { url, name, mimeType, kind, size }.
 */
export const uploadChatAttachment = async (file, { scope = "personal", key } = {}) => {
  const kind = getAttachmentKind(file);
  if (!kind) throw new Error("Only images and PDF files can be shared.");
  if (file.size > MAX_ATTACHMENT_BYTES) throw new Error("Maximum file size is 5MB.");

  const form = new FormData();
  form.append("file", file);
  form.append("upload_preset", UPLOAD_PRESET);
  form.append("folder", `chat_media/${scope === "community" ? "community" : "personal"}/${safeSegment(key)}`);

  // Mobile uploads PDFs with resource type "image" too - it gives a public, viewable URL.
  const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, {
    method: "POST",
    body: form,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.secure_url) {
    throw new Error(data?.error?.message || "Upload failed. Please try again.");
  }

  return {
    url: data.secure_url,
    name: file.name,
    mimeType: file.type || (kind === "pdf" ? "application/pdf" : "image/jpeg"),
    kind,
    size: file.size,
  };
};
