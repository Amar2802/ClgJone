import zlib from "zlib";
import { getFirestoreDb, FieldValue } from "../config/firebaseAdmin.js";
import { docToObj } from "../utils/firestoreHelpers.js";
import { generateGeminiEmbedding } from "./aiProvider.js";
import logger from "../utils/logger.js";

export const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PDF_PAGES = 50;

export const isValidPdfBuffer = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return false;
  return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
};

const decodePdfLiteral = (str) =>
  str
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\")
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));

const extractTextFromContentStream = (streamText) => {
  const parts = [];
  // Match Tj: (text) Tj
  const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let m;
  while ((m = tjRegex.exec(streamText)) !== null) {
    parts.push(decodePdfLiteral(m[1]));
  }
  // Match TJ: [(text) -20 (more)] TJ
  const tjArrayRegex = /\[([^\]]+)\]\s*TJ/g;
  while ((m = tjArrayRegex.exec(streamText)) !== null) {
    const inner = m[1];
    const strRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
    let s;
    const line = [];
    while ((s = strRegex.exec(inner)) !== null) {
      line.push(decodePdfLiteral(s[1]));
    }
    if (line.length) parts.push(line.join(""));
  }
  return parts
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
};

export const extractPdfPages = (buffer) => {
  if (!isValidPdfBuffer(buffer)) {
    throw new Error("Invalid PDF file. Please upload a valid PDF document.");
  }
  if (buffer.length > MAX_PDF_BYTES) {
    throw new Error("PDF exceeds the 10MB size limit.");
  }

  const raw = buffer.toString("latin1");
  const pageMatches = raw.match(/\/Type\s*\/Page\b(?!s)/g) || [];
  const estimatedPages = Math.max(1, pageMatches.length);
  if (estimatedPages > MAX_PDF_PAGES) {
    throw new Error(`PDF exceeds the maximum limit of ${MAX_PDF_PAGES} pages.`);
  }

  const pages = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  let pageNum = 1;

  while ((match = streamRegex.exec(raw)) !== null) {
    const streamBody = Buffer.from(match[1], "latin1");
    let decodedText = "";

    // Try FlateDecode decompression first, then raw text
    for (const fn of [(b) => zlib.inflateSync(b), (b) => zlib.inflateRawSync(b)]) {
      try {
        const inflated = fn(streamBody).toString("latin1");
        const extracted = extractTextFromContentStream(inflated);
        if (extracted.length > 0) {
          decodedText = extracted;
          break;
        }
      } catch {
        // Not compressed with this method
      }
    }

    if (!decodedText) {
      const direct = extractTextFromContentStream(match[1]);
      if (direct.length > 0) decodedText = direct;
    }

    if (decodedText && decodedText.length > 10) {
      pages.push({ pageNumber: pageNum, text: decodedText });
      pageNum += 1;
    }
  }

  if (pages.length === 0) {
    // Fallback: extract readable ASCII runs if PDF uses non-standard encoding
    const readable = raw
      .replace(/[^\x20-\x7E\n]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (readable.length > 40) {
      pages.push({ pageNumber: 1, text: readable.slice(0, 12000) });
    }
  }

  return {
    pageCount: Math.max(estimatedPages, pages.length),
    pages,
  };
};

export const chunkDocumentPages = (pages = [], chunkSize = 900, overlap = 150) => {
  const chunks = [];
  let index = 0;

  for (const page of pages) {
    const text = String(page.text || "").trim();
    if (!text) continue;
    let start = 0;
    while (start < text.length) {
      const end = Math.min(text.length, start + chunkSize);
      const slice = text.slice(start, end).trim();
      if (slice.length > 20) {
        chunks.push({
          chunkIndex: index++,
          pageNumber: page.pageNumber || 1,
          text: slice,
        });
      }
      if (end >= text.length) break;
      start = Math.max(0, end - overlap);
    }
  }
  return chunks;
};

const cosineSimilarity = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
};

const lexicalScore = (query, text) => {
  const qTerms = String(query || "")
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2);
  if (qTerms.length === 0) return 0;
  const hay = String(text || "").toLowerCase();
  let hits = 0;
  for (const t of qTerms) {
    if (hay.includes(t)) hits += 1;
  }
  return hits / qTerms.length;
};

export const uploadAndIndexDocument = async ({ userId, fileName, buffer }) => {
  if (!userId) throw new Error("Authentication required.");
  const { pageCount, pages } = extractPdfPages(buffer);
  const chunks = chunkDocumentPages(pages);

  if (chunks.length === 0) {
    throw new Error("Could not extract readable text from this PDF. Please upload a text-based PDF.");
  }

  const db = getFirestoreDb();
  const now = FieldValue.serverTimestamp();
  const docRef = await db.collection("ai_documents").add({
    userId,
    fileName: String(fileName || "document.pdf").slice(0, 180),
    pageCount,
    chunkCount: chunks.length,
    sizeBytes: buffer.length,
    createdAt: now,
    updatedAt: now,
  });

  // Generate embeddings for up to 30 chunks (keeping latency & quota safe)
  const limitedChunks = chunks.slice(0, 40);
  const batch = db.batch();
  for (const chunk of limitedChunks) {
    const embedding = chunk.chunkIndex < 20 ? await generateGeminiEmbedding(chunk.text) : null;
    const chunkRef = db.collection("ai_document_chunks").doc();
    batch.set(chunkRef, {
      documentId: docRef.id,
      userId,
      fileName: String(fileName || "document.pdf").slice(0, 180),
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber,
      text: chunk.text,
      embedding: embedding || null,
      createdAt: now,
    });
  }
  await batch.commit();

  const saved = await docRef.get();
  return docToObj(saved);
};

export const listUserDocuments = async (userId) => {
  const db = getFirestoreDb();
  const snap = await db.collection("ai_documents").where("userId", "==", userId).get();
  return snap.docs
    .map(docToObj)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
};

export const deleteUserDocument = async (userId, documentId) => {
  const db = getFirestoreDb();
  const docRef = db.collection("ai_documents").doc(documentId);
  const doc = await docRef.get();
  if (!doc.exists || doc.data()?.userId !== userId) {
    const err = new Error("Document not found");
    err.status = 404;
    throw err;
  }

  const chunksSnap = await db
    .collection("ai_document_chunks")
    .where("documentId", "==", documentId)
    .where("userId", "==", userId)
    .get();

  const batch = db.batch();
  chunksSnap.docs.forEach((d) => batch.delete(d.ref));
  batch.delete(docRef);
  await batch.commit();

  return { deleted: true, id: documentId, removedChunks: chunksSnap.docs.length };
};

export const retrieveRelevantChunks = async ({ userId, query, documentIds = [], topK = 5 }) => {
  if (!userId || !query) return [];
  const db = getFirestoreDb();
  const snap = await db.collection("ai_document_chunks").where("userId", "==", userId).get();
  if (snap.empty) return [];

  let chunks = snap.docs.map(docToObj);
  if (Array.isArray(documentIds) && documentIds.length > 0) {
    const idSet = new Set(documentIds.map(String));
    chunks = chunks.filter((c) => idSet.has(c.documentId));
  }
  if (chunks.length === 0) return [];

  const queryEmbedding = chunks.some((c) => Array.isArray(c.embedding))
    ? await generateGeminiEmbedding(query)
    : null;

  const scored = chunks.map((c) => {
    const vecScore = queryEmbedding && Array.isArray(c.embedding) ? cosineSimilarity(queryEmbedding, c.embedding) : 0;
    const lexScore = lexicalScore(query, c.text);
    const score = vecScore > 0 ? vecScore * 0.7 + lexScore * 0.3 : lexScore;
    return { ...c, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .filter((c) => c.score > 0 || chunks.length <= topK)
    .map((c) => ({
      documentId: c.documentId,
      fileName: c.fileName,
      pageNumber: c.pageNumber,
      text: c.text,
    }));
};
