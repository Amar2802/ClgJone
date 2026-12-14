import { auth } from "@/config/firebase";

const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

const AUTH_PATHS = [
  "/api/auth/login",
  "/api/auth/signup",
  "/api/auth/register",
  "/api/auth/google",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
];

const isAuthPath = (path = "") =>
  AUTH_PATHS.some((authPath) => path.startsWith(authPath));

const PERMANENT_AUTH_ERROR_CODES = new Set([
  "auth/user-disabled",
  "auth/user-not-found",
  "auth/user-token-expired",
  "auth/invalid-user-token",
  "auth/requires-recent-login",
]);

export const isPermanentAuthError = (error) =>
  Boolean(error?.code && PERMANENT_AUTH_ERROR_CODES.has(error.code));

let refreshPromise = null;

export async function refreshAuthToken() {
  if (!auth?.currentUser) return null;
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const freshToken = await auth.currentUser.getIdToken(true);
      if (freshToken) {
        localStorage.setItem("token", freshToken);
      }
      return freshToken || null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function getAuthToken() {
  if (auth?.currentUser) {
    try {
      const freshToken = await auth.currentUser.getIdToken();
      if (freshToken) {
        localStorage.setItem("token", freshToken);
        return freshToken;
      }
    } catch {
      // Fall back to stored token
    }
  }
  return localStorage.getItem("token");
}

function dispatchUnauthorized(path, status, alreadyRetried = false) {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(
      new CustomEvent("auth:unauthorized", {
        detail: { path, status, alreadyRetried },
      })
    );
  }
}

async function request(path, options = {}) {
  const { _retried = false, ...restOptions } = options;
  const token = await getAuthToken();
  const headers = new Headers(restOptions.headers);

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const fetchOptions = { ...restOptions, headers };

  if (fetchOptions.body && !(fetchOptions.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
    fetchOptions.body = JSON.stringify(fetchOptions.body);
  }

  const response = await fetch(`${BASE_URL}${path}`, fetchOptions);

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const details = Array.isArray(errorData.errors)
      ? errorData.errors
          .map((error) => (error.field ? `${error.field}: ${error.message}` : error.message))
          .filter(Boolean)
          .join("; ")
      : typeof errorData.error === "string"
      ? errorData.error
      : "";

    const errorMessage = [
      errorData.message || `Request failed with status ${response.status}`,
      details,
    ]
      .filter(Boolean)
      .join(" — ");

    const error = new Error(errorMessage);
    error.status = response.status;
    error.data = errorData;
    error.errors = errorData.errors;

    if (response.status === 401 && token && !isAuthPath(path)) {
      if (!_retried && auth?.currentUser) {
        try {
          const refreshed = await refreshAuthToken();
          if (refreshed) {
            return await request(path, { ...restOptions, _retried: true });
          }
        } catch (refreshErr) {
          if (isPermanentAuthError(refreshErr)) {
            dispatchUnauthorized(path, response.status, true);
          }
          throw error;
        }
      }
      dispatchUnauthorized(path, response.status, _retried);
    }

    throw error;
  }

  return response.json();
}

export const api = {
  get: (path, options) =>
    request(path, {
      ...options,
      method: "GET",
    }),
  post: (path, body, options) =>
    request(path, {
      ...options,
      method: "POST",
      body,
    }),
  put: (path, body, options) =>
    request(path, {
      ...options,
      method: "PUT",
      body,
    }),
  patch: (path, body, options) =>
    request(path, {
      ...options,
      method: "PATCH",
      body,
    }),
  delete: (path, options) =>
    request(path, {
      ...options,
      method: "DELETE",
    }),
};
