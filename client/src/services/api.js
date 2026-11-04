import { auth } from "@/firebase";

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

export async function getAuthToken() {
  if (auth?.currentUser) {
    try {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        localStorage.setItem("token", idToken);
        return idToken;
      }
    } catch (e) {
      console.warn("Could not retrieve fresh Firebase ID token:", e);
    }
  }
  return localStorage.getItem("token");
}

async function request(path, options = {}) {
  const token = await getAuthToken();
  const headers = new Headers(options.headers);

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
    options.body = JSON.stringify(options.body);
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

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

    // Dispatch unauthorized event ONLY for authenticated, non-auth endpoints
    // This prevents wrong credentials on /login or /signup from triggering global logout
    if (response.status === 401 && token && !isAuthPath(path)) {
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(
          new CustomEvent("auth:unauthorized", {
            detail: { path, status: response.status },
          })
        );
      }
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
