/**
 * ScopePilot Backend API Client
 * Communicates strictly with the FastAPI backend. No LLM API keys are stored in the browser.
 */
(function () {
  const TOKEN_STORAGE_KEY = "scopepilot_session_token";

  function getBaseUrl() {
    return (window.SCOPEPILOT_CONFIG && window.SCOPEPILOT_CONFIG.API_BASE_URL) || "";
  }

  function getToken() {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || "";
  }

  function setToken(token) {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  }

  async function request(path, options = {}) {
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs || 60000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    };
    const token = getToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    try {
      const res = await fetch(`${getBaseUrl()}${path}`, {
        method: options.method || "GET",
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      if (res.status === 204) {
        return null;
      }

      let data = null;
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        data = await res.json();
      } else {
        data = { message: await res.text() };
      }

      if (!res.ok) {
        const msg =
          data?.error?.message ||
          (typeof data?.detail === "string" ? data.detail : null) ||
          (Array.isArray(data?.detail)
            ? data.detail.map((d) => `${d.loc?.slice(-1)[0] || "field"}: ${d.msg}`).join("; ")
            : null) ||
          `Request failed (HTTP ${res.status})`;
        const err = new Error(msg);
        err.status = res.status;
        err.payload = data;
        throw err;
      }

      return data;
    } catch (err) {
      if (err.name === "AbortError") {
        throw new Error("Request timed out while waiting for the server. Please retry.");
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  window.ScopePilotAPI = {
    getToken,
    setToken,
    getSystemStatus: () => request("/api/system/status"),
    getBenchmarks: () => request("/api/benchmarks"),
    getSamples: () => request("/api/samples"),
    simulateSample: (sampleKey, payload) =>
      request(`/api/samples/${encodeURIComponent(sampleKey)}/simulate`, { method: "POST", body: payload }),

    // Auth
    register: (payload) => request("/api/auth/register", { method: "POST", body: payload }),
    login: (payload) => request("/api/auth/login", { method: "POST", body: payload }),
    demoSession: () => request("/api/auth/demo-session", { method: "POST" }),
    getMe: () => request("/api/auth/me"),

    // Projects
    listProjects: () => request("/api/projects"),
    createProject: (payload) => request("/api/projects", { method: "POST", body: payload }),
    cloneSample: (sampleKey) => request(`/api/projects/from-sample/${encodeURIComponent(sampleKey)}`, { method: "POST" }),
    getProject: (id) => request(`/api/projects/${encodeURIComponent(id)}`),
    updateProject: (id, payload) => request(`/api/projects/${encodeURIComponent(id)}`, { method: "PATCH", body: payload }),
    deleteProject: (id) => request(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" }),

    // Analysis & Requirements
    analyzeProject: (id, payload = { replace_existing: true, prefer_live_ai: true }) =>
      request(`/api/projects/${encodeURIComponent(id)}/analyze`, { method: "POST", body: payload, timeoutMs: 45000 }),
    addRequirement: (id, payload) =>
      request(`/api/projects/${encodeURIComponent(id)}/requirements`, { method: "POST", body: payload }),
    updateRequirement: (id, reqId, payload) =>
      request(`/api/projects/${encodeURIComponent(id)}/requirements/${encodeURIComponent(reqId)}`, { method: "PATCH", body: payload }),
    deleteRequirement: (id, reqId) =>
      request(`/api/projects/${encodeURIComponent(id)}/requirements/${encodeURIComponent(reqId)}`, { method: "DELETE" }),
    answerClarification: (id, reqId, payload) =>
      request(`/api/projects/${encodeURIComponent(id)}/requirements/${encodeURIComponent(reqId)}/answer`, { method: "POST", body: payload }),

    // Simulator, Brief & Guardian
    simulateProject: (id, payload) =>
      request(`/api/projects/${encodeURIComponent(id)}/simulate`, { method: "POST", body: payload }),
    updateBrief: (id, payload) =>
      request(`/api/projects/${encodeURIComponent(id)}/brief`, { method: "PATCH", body: payload }),
    exportBrief: (id) =>
      request(`/api/projects/${encodeURIComponent(id)}/brief/export`),
    lockBaseline: (id, notes = "") =>
      request(`/api/projects/${encodeURIComponent(id)}/lock`, { method: "POST", body: { notes } }),
    checkScopeChange: (id, requestText) =>
      request(`/api/projects/${encodeURIComponent(id)}/scope-changes`, {
        method: "POST",
        body: { request_text: requestText },
        timeoutMs: 45000,
      }),
    decideScopeChange: (id, changeId, decision, decisionNote = "", clarificationQuestion = null) =>
      request(`/api/projects/${encodeURIComponent(id)}/scope-changes/${encodeURIComponent(changeId)}/decision`, {
        method: "POST",
        body: {
          decision,
          decision_note: decisionNote,
          ...(clarificationQuestion ? { clarification_question: clarificationQuestion } : {}),
        },
      }),
  };
})();
