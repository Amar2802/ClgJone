import { __setFirebaseTestOverrides } from "../config/firebaseAdmin.js";
import { protect, protectTokenOnly } from "../middleware/auth.js";

// Run a middleware and capture the status it sets
const run = async (mw, token = "abc") => {
  const req = { headers: { authorization: `Bearer ${token}` } };
  let status = 200;
  const res = { status(c) { status = c; return this; } };
  let err = null;
  await mw(req, res, (e) => { err = e || null; });
  return { status: err ? status : 200, err, req };
};
const withAuth = (verifyIdToken, db) => __setFirebaseTestOverrides({
  auth: { verifyIdToken },
  db: db || { collection: () => ({ doc: () => ({ get: async () => ({ exists: true, id: "u1", data: () => ({ name: "A" }) }) }) }) },
});
const fail = (code, msg = "x") => async () => { const e = new Error(msg); if (code) e.code = code; throw e; };

describe("login check: only a bad login gives 401 (which logs the user out)", () => {
  it("expired / revoked / invalid login -> 401", async () => {
    for (const code of ["auth/id-token-expired", "auth/id-token-revoked", "auth/argument-error"]) {
      withAuth(fail(code));
      expect((await run(protect)).status).toBe(401);
      expect((await run(protectTokenOnly)).status).toBe(401);
    }
  });
  it("server problem while checking the login -> 503, not 401", async () => {
    withAuth(fail(null, "socket hang up"));
    expect((await run(protect)).status).toBe(503);
    expect((await run(protectTokenOnly)).status).toBe(503);
  });
  it("valid login but database read fails -> 503, not 401", async () => {
    withAuth(async () => ({ uid: "u1" }), { collection: () => ({ doc: () => ({ get: fail(null, "DEADLINE_EXCEEDED") }) }) });
    expect((await run(protect)).status).toBe(503);
  });
  it("valid login and profile -> passes", async () => {
    withAuth(async () => ({ uid: "u1" }));
    const r = await run(protect);
    expect(r.err).toBe(null);
    expect(r.req.user).toBeTruthy();
  });
  it("no token -> 401", async () => {
    const req = { headers: {} }; let status; const res = { status(c) { status = c; return this; } };
    await protect(req, res, () => {});
    expect(status).toBe(401);
  });
});
