/**
 * ScopePilot Runtime Frontend Configuration
 *
 * No secrets or API keys belong in this file.
 * - On Netlify with netlify.toml /api/* proxy, leave PRODUCTION_API_URL as "" (same-origin proxy).
 * - If calling Render directly across origins, set PRODUCTION_API_URL to your Render URL
 *   (e.g. "https://scopepilot-api.onrender.com") and include your Netlify URL in backend CORS_ORIGINS.
 */
(function () {
  const PRODUCTION_API_URL = "";
  const host = window.location.hostname;
  const port = window.location.port;

  let apiBase = PRODUCTION_API_URL;
  if ((host === "localhost" || host === "127.0.0.1") && port && port !== "8000") {
    apiBase = "http://127.0.0.1:8000";
  }

  window.SCOPEPILOT_CONFIG = {
    API_BASE_URL: apiBase.replace(/\/+$/, ""),
  };
})();
