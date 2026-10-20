/**
 * Safely decodes a JWT token payload.
 * Supports standard browser environments and Node/testing environments.
 * Returns null if token is invalid, malformed, or missing.
 */
export const decodeToken = (token) => {
  if (!token || typeof token !== "string") return null;

  try {
    const parts = token.trim().split(".");
    if (parts.length !== 3) return null;

    const base64Url = parts[1];
    if (!base64Url) return null;

    // Pad base64Url if needed
    const padLength = (4 - (base64Url.length % 4)) % 4;
    const base64 = (base64Url + "=".repeat(padLength))
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    let decodedStr = "";
    if (typeof atob === "function") {
      decodedStr = atob(base64);
    } else if (typeof Buffer !== "undefined") {
      decodedStr = Buffer.from(base64, "base64").toString("binary");
    } else {
      return null;
    }

    const jsonPayload = decodeURIComponent(
      decodedStr
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );

    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
};

/**
 * Checks if a JWT token is expired.
 * Returns true if the token is invalid, unparseable, or its exp timestamp is in the past.
 * Returns false if the token has a valid future expiration (or no exp field).
 */
export const isTokenExpired = (token) => {
  if (!token) return true;
  const decoded = decodeToken(token);
  if (!decoded) return true;
  if (typeof decoded.exp !== "number") return false;
  // exp is in seconds, Date.now() is in milliseconds
  return decoded.exp * 1000 <= Date.now();
};
