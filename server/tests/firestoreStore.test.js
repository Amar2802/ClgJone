import { jest } from "@jest/globals";

const mockGet = jest.fn();
const mockCreate = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
const mockTransaction = jest.fn();
const mockDoc = jest.fn(() => ({
  get: mockGet,
  create: mockCreate,
  delete: mockDelete,
}));
const mockCollection = jest.fn(() => ({ doc: mockDoc }));
const mockDb = {
  collection: mockCollection,
  runTransaction: mockTransaction,
};

jest.unstable_mockModule("../utils/firestore.js", () => ({ db: mockDb }));
jest.unstable_mockModule("firebase-admin/firestore", () => ({
  FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP" },
}));

const { createDocument, getDocument, deleteDocument, updateDocument } =
  await import("../utils/firestoreStore.js");

describe("Firestore store helpers", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDoc.mockReturnValue({
      get: mockGet,
      create: mockCreate,
      update: mockUpdate,
      delete: mockDelete,
    });
  });

  test("returns null for a missing document", async () => {
    mockGet.mockResolvedValue({ exists: false });
    await expect(getDocument("users", "missing")).resolves.toBeNull();
  });

  test("adds stable id aliases when reading a document", async () => {
    mockGet.mockResolvedValue({ exists: true, id: "u1", data: () => ({ name: "Ada" }) });
    await expect(getDocument("users", "u1")).resolves.toEqual({
      name: "Ada", _id: "u1", id: "u1",
    });
  });

  test("rejects invalid document payloads", async () => {
    await expect(createDocument("users", null)).rejects.toThrow("Document data must be an object.");
  });

  test("rejects slash-containing document IDs", async () => {
    await expect(getDocument("users", "a/b")).resolves.toBeNull();
    await expect(deleteDocument("users", "a/b")).rejects.toThrow("A valid document ID is required.");
  });

  test("does not allow caller-provided id fields to override the Firestore ID", async () => {
    mockCreate.mockResolvedValue(undefined);
    mockGet.mockResolvedValue({ exists: true, id: "u1", data: () => ({ name: "Ada" }) });
    await createDocument("users", { id: "spoofed", _id: "spoofed", name: "Ada" }, "u1");
    expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
      name: "Ada", createdAt: "SERVER_TIMESTAMP", updatedAt: "SERVER_TIMESTAMP",
    }));
    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty("id");
    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty("_id");
  });
});
