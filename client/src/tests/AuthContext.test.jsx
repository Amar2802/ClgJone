import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { api } from "@/services/api";
import * as socketUtils from "@/utils/socket";

// Configure React act environment
global.IS_REACT_ACT_ENVIRONMENT = true;

// Mock socket methods
jest.mock("@/utils/socket", () => ({
  initiateSocketConnection: jest.fn(),
  disconnectSocket: jest.fn(),
  getSocket: jest.fn(),
}));

// Helper component to inspect AuthContext values
const AuthConsumer = () => {
  const { user, loading, signIn, signOut, updateUser } = useAuth();

  return (
    <div>
      <div id="loading-state">{loading ? "loading" : "idle"}</div>
      <div id="user-state">{user ? JSON.stringify(user) : "no-user"}</div>
      <button
        id="signin-btn"
        onClick={() =>
          signIn("new_token", { _id: "u1", name: "Alice", email: "alice@college.edu", profileCompleted: true })
        }
      >
        Sign In
      </button>
      <button id="signout-btn" onClick={() => signOut()}>
        Sign Out
      </button>
      <button id="update-btn" onClick={() => updateUser({ name: "Alice Updated" })}>
        Update User
      </button>
    </div>
  );
};

// Helper to create a valid or expired JWT
const createMockJwt = (expInSecondsFromNow) => {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + expInSecondsFromNow;
  const body = Buffer.from(JSON.stringify({ id: "user123", exp })).toString("base64url");
  return `${header}.${body}.mocksignature`;
};

// Helper to flush microtasks and promises
const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("AuthContext Session Persistence & Lifecycle", () => {
  let container;
  let root;

  beforeEach(() => {
    localStorage.clear();
    jest.clearAllMocks();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    container = null;
  });

  it("should initialize as unauthenticated and not loading when no token exists", async () => {
    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    expect(container.querySelector("#loading-state").textContent).toBe("idle");
    expect(container.querySelector("#user-state").textContent).toBe("no-user");
  });

  it("should immediately clean up expired token on startup without calling server", async () => {
    const expiredToken = createMockJwt(-3600); // expired 1 hour ago
    localStorage.setItem("token", expiredToken);
    localStorage.setItem("user", JSON.stringify({ _id: "user123", name: "Expired User" }));

    const getSpy = jest.spyOn(api, "get");

    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    expect(container.querySelector("#loading-state").textContent).toBe("idle");
    expect(container.querySelector("#user-state").textContent).toBe("no-user");
    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("user")).toBeNull();
    expect(getSpy).not.toHaveBeenCalled();

    getSpy.mockRestore();
  });

  it("should restore cached user immediately and update with fresh data on successful fetch", async () => {
    const validToken = createMockJwt(3600); // expires in 1 hour
    const cachedUser = { _id: "user123", name: "Cached User", profileCompleted: true };
    const freshUser = { _id: "user123", name: "Fresh User from Server", profileCompleted: true };

    localStorage.setItem("token", validToken);
    localStorage.setItem("user", JSON.stringify(cachedUser));

    const getSpy = jest.spyOn(api, "get").mockResolvedValue(freshUser);

    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    // Initial state has cached user and loading is true while verifying
    expect(container.querySelector("#user-state").textContent).toContain("Cached User");
    expect(container.querySelector("#loading-state").textContent).toBe("loading");

    // Wait for async fetchCurrentUser to complete
    await act(async () => {
      await flushPromises();
    });

    expect(container.querySelector("#loading-state").textContent).toBe("idle");
    expect(container.querySelector("#user-state").textContent).toContain("Fresh User from Server");
    expect(JSON.parse(localStorage.getItem("user")).name).toBe("Fresh User from Server");
    expect(localStorage.getItem("token")).toBe(validToken);
    expect(socketUtils.initiateSocketConnection).toHaveBeenCalledWith("user123");

    getSpy.mockRestore();
  });

  it("should PRESERVE valid stored token and cached user on temporary network errors", async () => {
    const validToken = createMockJwt(3600);
    const cachedUser = { _id: "user123", name: "Persisted User", profileCompleted: true };

    localStorage.setItem("token", validToken);
    localStorage.setItem("user", JSON.stringify(cachedUser));

    // Simulate network error (fetch rejects with TypeError without status)
    const networkError = new TypeError("Failed to fetch");
    const getSpy = jest.spyOn(api, "get").mockRejectedValue(networkError);

    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    await act(async () => {
      await flushPromises();
    });

    expect(container.querySelector("#loading-state").textContent).toBe("idle");
    // Token and cached user must NOT be erased!
    expect(localStorage.getItem("token")).toBe(validToken);
    expect(localStorage.getItem("user")).not.toBeNull();
    expect(container.querySelector("#user-state").textContent).toContain("Persisted User");

    getSpy.mockRestore();
  });

  it("should PRESERVE valid stored token and cached user on 500/502/503 server errors", async () => {
    const validToken = createMockJwt(3600);
    const cachedUser = { _id: "user123", name: "Persisted User", profileCompleted: true };

    localStorage.setItem("token", validToken);
    localStorage.setItem("user", JSON.stringify(cachedUser));

    // Simulate Render cold start 502 Bad Gateway
    const serverError = new Error("Bad Gateway");
    serverError.status = 502;
    const getSpy = jest.spyOn(api, "get").mockRejectedValue(serverError);

    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    await act(async () => {
      await flushPromises();
    });

    expect(container.querySelector("#loading-state").textContent).toBe("idle");
    // Token and user must NOT be erased!
    expect(localStorage.getItem("token")).toBe(validToken);
    expect(localStorage.getItem("user")).not.toBeNull();
    expect(container.querySelector("#user-state").textContent).toContain("Persisted User");

    getSpy.mockRestore();
  });

  it("should CLEAR stored credentials and user when server explicitly returns 401 (unauthorized)", async () => {
    const validToken = createMockJwt(3600);
    localStorage.setItem("token", validToken);
    localStorage.setItem("user", JSON.stringify({ _id: "user123", name: "User" }));

    // Simulate 401 response from backend
    const authError = new Error("Not authorized, token verification failed");
    authError.status = 401;
    const getSpy = jest.spyOn(api, "get").mockRejectedValue(authError);

    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    await act(async () => {
      await flushPromises();
    });

    expect(container.querySelector("#loading-state").textContent).toBe("idle");
    // Stored credentials must be cleared
    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("user")).toBeNull();
    expect(container.querySelector("#user-state").textContent).toBe("no-user");
    expect(socketUtils.disconnectSocket).toHaveBeenCalled();

    getSpy.mockRestore();
  });

  it("should persist session on signIn and clear session on explicit signOut", async () => {
    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    // Click Sign In
    act(() => {
      container.querySelector("#signin-btn").click();
    });

    expect(localStorage.getItem("token")).toBe("new_token");
    expect(JSON.parse(localStorage.getItem("user")).name).toBe("Alice");
    expect(container.querySelector("#user-state").textContent).toContain("Alice");
    expect(socketUtils.initiateSocketConnection).toHaveBeenCalledWith("u1");

    // Click Sign Out
    const postSpy = jest.spyOn(api, "post").mockResolvedValue({ message: "Logged out" });

    act(() => {
      container.querySelector("#signout-btn").click();
    });

    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("user")).toBeNull();
    expect(container.querySelector("#user-state").textContent).toBe("no-user");
    expect(socketUtils.disconnectSocket).toHaveBeenCalled();

    postSpy.mockRestore();
  });

  it("should update user in state and sync with localStorage on updateUser", async () => {
    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    // First Sign In
    act(() => {
      container.querySelector("#signin-btn").click();
    });

    // Now Update User
    act(() => {
      container.querySelector("#update-btn").click();
    });

    expect(JSON.parse(localStorage.getItem("user")).name).toBe("Alice Updated");
    expect(container.querySelector("#user-state").textContent).toContain("Alice Updated");
  });

  it("should clear session when 'auth:unauthorized' window event is dispatched", async () => {
    const validToken = createMockJwt(3600);
    localStorage.setItem("token", validToken);
    localStorage.setItem("user", JSON.stringify({ _id: "u1", name: "Alice" }));

    const getSpy = jest.spyOn(api, "get").mockResolvedValue({ _id: "u1", name: "Alice" });

    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    await act(async () => {
      await flushPromises();
    });

    expect(container.querySelector("#user-state").textContent).toContain("Alice");

    // Dispatch global unauthorized event
    act(() => {
      window.dispatchEvent(new CustomEvent("auth:unauthorized", { detail: { path: "/api/chat" } }));
    });

    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("user")).toBeNull();
    expect(container.querySelector("#user-state").textContent).toBe("no-user");

    getSpy.mockRestore();
  });

  it("should PRESERVE stored token and cached user on 403 forbidden error", async () => {
    const validToken = createMockJwt(3600);
    const cachedUser = { _id: "user123", name: "Persisted User", profileCompleted: true };
    localStorage.setItem("token", validToken);
    localStorage.setItem("user", JSON.stringify(cachedUser));

    const forbiddenError = new Error("Forbidden");
    forbiddenError.status = 403;
    const getSpy = jest.spyOn(api, "get").mockRejectedValue(forbiddenError);

    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    await act(async () => {
      await flushPromises();
    });

    expect(localStorage.getItem("token")).toBe(validToken);
    expect(container.querySelector("#user-state").textContent).toContain("Persisted User");
    getSpy.mockRestore();
  });

  it("should sync signOut across tabs when localStorage token is removed", async () => {
    const validToken = createMockJwt(3600);
    localStorage.setItem("token", validToken);
    localStorage.setItem("user", JSON.stringify({ _id: "user123", name: "Tab User", profileCompleted: true }));

    const getSpy = jest.spyOn(api, "get").mockResolvedValue({ _id: "user123", name: "Tab User", profileCompleted: true });

    act(() => {
      root.render(
        <AuthProvider>
          <AuthConsumer />
        </AuthProvider>
      );
    });

    await act(async () => {
      await flushPromises();
    });

    expect(container.querySelector("#user-state").textContent).toContain("Tab User");

    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "token", oldValue: validToken, newValue: null }));
    });

    expect(container.querySelector("#user-state").textContent).toBe("no-user");
    expect(socketUtils.disconnectSocket).toHaveBeenCalled();
    getSpy.mockRestore();
  });
});
