import { api } from "@/services/api";
import * as firebaseConfig from "@/config/firebase";

describe("api service", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    firebaseConfig.auth = null;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("should attach Authorization header when token is stored", async () => {
    localStorage.setItem("token", "stored_test_token_123");

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });

    await api.get("/api/users/me");

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toContain("/api/users/me");
    expect(options.headers.get("Authorization")).toBe("Bearer stored_test_token_123");
  });

  it("should not attach Authorization header when token is absent", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });

    await api.get("/api/health");

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [, options] = global.fetch.mock.calls[0];
    expect(options.headers.get("Authorization")).toBeNull();
  });

  it("should dispatch 'auth:unauthorized' event when protected request returns 401", async () => {
    localStorage.setItem("token", "expired_token_123");

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: "Not authorized, token verification failed" }),
    });

    const unauthorizedHandler = jest.fn();
    window.addEventListener("auth:unauthorized", unauthorizedHandler);

    await expect(api.get("/api/users/me")).rejects.toThrow("Not authorized, token verification failed");

    expect(unauthorizedHandler).toHaveBeenCalledTimes(1);
    const eventDetail = unauthorizedHandler.mock.calls[0][0].detail;
    expect(eventDetail.path).toBe("/api/users/me");
    expect(eventDetail.status).toBe(401);

    window.removeEventListener("auth:unauthorized", unauthorizedHandler);
  });

  it("should NOT dispatch 'auth:unauthorized' when /api/auth/login returns 401 for bad password", async () => {
    localStorage.setItem("token", "some_token");

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: "Invalid email or password" }),
    });

    const unauthorizedHandler = jest.fn();
    window.addEventListener("auth:unauthorized", unauthorizedHandler);

    await expect(api.post("/api/auth/login", { email: "u@c.edu", password: "bad" })).rejects.toThrow(
      "Invalid email or password"
    );

    expect(unauthorizedHandler).not.toHaveBeenCalled();

    window.removeEventListener("auth:unauthorized", unauthorizedHandler);
  });

  it("should NOT dispatch 'auth:unauthorized' on 500 server errors", async () => {
    localStorage.setItem("token", "valid_token");

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ message: "Internal server error" }),
    });

    const unauthorizedHandler = jest.fn();
    window.addEventListener("auth:unauthorized", unauthorizedHandler);

    await expect(api.get("/api/users/me")).rejects.toThrow("Internal server error");

    expect(unauthorizedHandler).not.toHaveBeenCalled();

    window.removeEventListener("auth:unauthorized", unauthorizedHandler);
  });

  it("should NOT dispatch 'auth:unauthorized' on 403 forbidden errors", async () => {
    localStorage.setItem("token", "valid_token");

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ message: "Forbidden" }),
    });

    const unauthorizedHandler = jest.fn();
    window.addEventListener("auth:unauthorized", unauthorizedHandler);

    await expect(api.get("/api/communities/1/messages")).rejects.toThrow("Forbidden");

    expect(unauthorizedHandler).not.toHaveBeenCalled();
    window.removeEventListener("auth:unauthorized", unauthorizedHandler);
  });

  it("should force-refresh token once across concurrent 401s and retry each request", async () => {
    let currentToken = "expired_token_1";
    const getIdToken = jest.fn(async (force) => {
      if (force) {
        currentToken = "fresh_token_2";
      }
      return currentToken;
    });
    firebaseConfig.auth = { currentUser: { getIdToken } };

    global.fetch = jest.fn(async (_url, options) => {
      const authHeader = options.headers.get("Authorization");
      if (authHeader === "Bearer fresh_token_2") {
        return { ok: true, json: async () => ({ ok: true }) };
      }
      return {
        ok: false,
        status: 401,
        json: async () => ({ message: "Token expired" }),
      };
    });

    const unauthorizedHandler = jest.fn();
    window.addEventListener("auth:unauthorized", unauthorizedHandler);

    const [r1, r2] = await Promise.all([api.get("/api/users/me"), api.get("/api/events")]);

    expect(r1).toEqual({ ok: true });
    expect(r2).toEqual({ ok: true });
    // Single-flight: only 1 forced refresh despite 2 concurrent 401s
    expect(getIdToken.mock.calls.filter(([force]) => force === true)).toHaveLength(1);
    expect(localStorage.getItem("token")).toBe("fresh_token_2");
    expect(unauthorizedHandler).not.toHaveBeenCalled();

    window.removeEventListener("auth:unauthorized", unauthorizedHandler);
  });

  it("should NOT dispatch 'auth:unauthorized' when forced refresh fails due to network error", async () => {
    const getIdToken = jest.fn(async (force) => {
      if (force) {
        const err = new Error("Network error");
        err.code = "auth/network-request-failed";
        throw err;
      }
      return "stale_token";
    });
    firebaseConfig.auth = { currentUser: { getIdToken } };

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: "Token expired" }),
    });

    const unauthorizedHandler = jest.fn();
    window.addEventListener("auth:unauthorized", unauthorizedHandler);

    await expect(api.get("/api/users/me")).rejects.toThrow("Token expired");

    expect(unauthorizedHandler).not.toHaveBeenCalled();
    window.removeEventListener("auth:unauthorized", unauthorizedHandler);
  });

  it("should dispatch 'auth:unauthorized' when forced refresh fails with permanent auth error", async () => {
    const getIdToken = jest.fn(async (force) => {
      if (force) {
        const err = new Error("User token expired");
        err.code = "auth/user-token-expired";
        throw err;
      }
      return "stale_token";
    });
    firebaseConfig.auth = { currentUser: { getIdToken } };

    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: "Token revoked" }),
    });

    const unauthorizedHandler = jest.fn();
    window.addEventListener("auth:unauthorized", unauthorizedHandler);

    await expect(api.get("/api/users/me")).rejects.toThrow("Token revoked");

    expect(unauthorizedHandler).toHaveBeenCalledTimes(1);
    window.removeEventListener("auth:unauthorized", unauthorizedHandler);
  });
});
