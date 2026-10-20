import { decodeToken, isTokenExpired } from "@/utils/token";

describe("token utility", () => {
  // Helper to create simple JWT tokens for testing
  const createMockJwt = (payload) => {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = "mocksignature123";
    return `${header}.${body}.${signature}`;
  };

  describe("decodeToken", () => {
    it("should return null for null, undefined, or empty token", () => {
      expect(decodeToken(null)).toBeNull();
      expect(decodeToken(undefined)).toBeNull();
      expect(decodeToken("")).toBeNull();
    });

    it("should return null for malformed tokens", () => {
      expect(decodeToken("not.a.valid.jwt.token")).toBeNull();
      expect(decodeToken("onlytwoparts.here")).toBeNull();
      expect(decodeToken("part1.invalidbase64@@@.part3")).toBeNull();
    });

    it("should correctly decode valid token payload", () => {
      const payload = { id: "user123", email: "test@college.edu" };
      const token = createMockJwt(payload);
      const decoded = decodeToken(token);

      expect(decoded).not.toBeNull();
      expect(decoded.id).toBe("user123");
      expect(decoded.email).toBe("test@college.edu");
    });

    it("should handle UTF-8 characters in payload", () => {
      const payload = { id: "user_utf8", name: "Rahul Sharma 🎉" };
      const token = createMockJwt(payload);
      const decoded = decodeToken(token);

      expect(decoded).not.toBeNull();
      expect(decoded.name).toBe("Rahul Sharma 🎉");
    });
  });

  describe("isTokenExpired", () => {
    it("should return true for missing or invalid tokens", () => {
      expect(isTokenExpired(null)).toBe(true);
      expect(isTokenExpired("")).toBe(true);
      expect(isTokenExpired("invalid.token")).toBe(true);
    });

    it("should return false for valid token expiring in future", () => {
      const futureExp = Math.floor(Date.now() / 1000) + 3600; // 1 hour from now
      const token = createMockJwt({ id: "user123", exp: futureExp });
      expect(isTokenExpired(token)).toBe(false);
    });

    it("should return true for expired token", () => {
      const pastExp = Math.floor(Date.now() / 1000) - 3600; // 1 hour ago
      const token = createMockJwt({ id: "user123", exp: pastExp });
      expect(isTokenExpired(token)).toBe(true);
    });

    it("should return false if token has no exp field", () => {
      const token = createMockJwt({ id: "user123" });
      expect(isTokenExpired(token)).toBe(false);
    });
  });
});
