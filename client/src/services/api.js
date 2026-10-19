const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";
async function request(path, options = {}) {
  const token = localStorage.getItem("token");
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
    headers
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
    throw error;
  }
  return response.json();
}
export const api = {
  get: (path, options) => request(path, {
    ...options,
    method: "GET"
  }),
  post: (path, body, options) => request(path, {
    ...options,
    method: "POST",
    body
  }),
  put: (path, body, options) => request(path, {
    ...options,
    method: "PUT",
    body
  }),
  patch: (path, body, options) => request(path, {
    ...options,
    method: "PATCH",
    body
  }),
  delete: (path, options) => request(path, {
    ...options,
    method: "DELETE"
  })
};