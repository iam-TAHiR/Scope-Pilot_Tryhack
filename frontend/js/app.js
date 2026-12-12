/**
 * ScopePilot Application Controller
 */
(function () {
  const API = () => window.ScopePilotAPI;
  const S = () => window.ScopePilotState;
  const R = () => window.ScopePilotRender;
  const esc = (v) => S().esc(v);

  function showToast(message, tone = "slate") {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const colors = {
      teal: "bg-teal-900 text-teal-50 border-teal-700",
      amber: "bg-amber-900 text-amber-50 border-amber-700",
      emerald: "bg-emerald-900 text-emerald-50 border-emerald-700",
      rose: "bg-rose-900 text-rose-50 border-rose-700",
      slate: "bg-slate-900 text-white border-slate-700",
    };
    const el = document.createElement("div");
    el.className = `pointer-events-auto px-4 py-2.5 rounded-xl border text-xs font-medium shadow-lg transition-all ${colors[tone] || colors.slate}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 250);
    }, 3400);
  }

  function handleError(err, fallbackMsg = "Action failed") {
    const msg = err?.message || fallbackMsg;
    S().lastError = msg;
    showToast(msg, "rose");
    R().renderAll();
  }

  function setActiveProject(project) {
    S().activeProject = project;
    S().simDraft = null;
    S().lastError = null;
    S().scopeCreepInput = project?.scope_creep_sample || "";
    R().renderAll();
  }

  async function initApp() {
    try {
      const [status, benchmarks, samples] = await Promise.all([
        API().getSystemStatus(),
        API().getBenchmarks(),
        API().getSamples(),
      ]);
      S().systemStatus = status;
      S().benchmarks = benchmarks;
      S().samples = samples;
    } catch (err) {
      S().lastError = "Unable to connect to ScopePilot backend API. Ensure FastAPI is running.";
    }

    const token = API().getToken();
    if (token) {
      try {
        S().user = await API().getMe();
        await refreshProjectsList();
        if (S().projectsList.length > 0) {
          const full = await API().getProject(S().projectsList[0].id);
          setActiveProject(full);
          return;
        }
      } catch (err) {
        API().setToken("");
        S().user = null;
      }
    }

    // Default initial view: first read-only Demo Sample so visitor immediately sees ScopePilot
    if (S().samples.length > 0) {
      const select = document.getElementById("sample-select");
      if (select) select.value = S().samples[0].sample_key;
      setActiveProject(JSON.parse(JSON.stringify(S().samples[0])));
    } else {
      R().renderAll();
    }
  }

  async function refreshProjectsList() {
    if (!S().user) {
      S().projectsList = [];
      return;
    }
    S().projectsList = await API().listProjects();
    R().renderHeaderStatus();
  }

  function ensureSimDraft() {
    const p = S().activeProject;
    if (!S().simDraft) {
      S().simDraft = {
        offered_budget: p.offered_budget,
        deadline_days: p.deadline_days,
        available_hours_per_day: p.available_hours_per_day,
        experience_tier: p.experience_tier,
        includedSet: new Set((p.requirements || []).filter((r) => r.included).map((r) => r.id)),
      };
    }
    return S().simDraft;
  }

  function requireSignedInForSave() {
    if (!S().user) {
      toggleAuthModal(true);
      showToast("Please sign in or launch the Demo Sandbox to save projects.", "amber");
      return false;
    }
    return true;
  }

  function validateIntakeFields(p) {
    if (!p.title || p.title.trim().length < 2) {
      throw new Error("Please enter a Project Title (at least 2 characters).");
    }
    if (!p.client_name || p.client_name.trim().length < 2) {
      throw new Error("Please enter a Client Name (at least 2 characters).");
    }
    if (!p.raw_text || p.raw_text.trim().length < 15) {
      throw new Error("Please paste the client's raw requirements (at least 15 characters).");
    }
    if (Number(p.offered_budget) < 0 || Number.isNaN(Number(p.offered_budget))) {
      throw new Error("Offered budget must be 0 or greater.");
    }
    if (Number(p.deadline_days) < 1 || Number(p.deadline_days) > 730) {
      throw new Error("Requested deadline must be between 1 and 730 days.");
    }
  }

  // ---------------------------------------------------------------------------
  // Navigation & Global Actions
  // ---------------------------------------------------------------------------
  window.goToStep = function (stepNum) {
    S().currentStep = Math.min(7, Math.max(1, Number(stepNum)));
    if (S().currentStep === 6) ensureSimDraft();
    R().renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  window.changeStep = function (delta) {
    window.goToStep(S().currentStep + delta);
  };

  window.toggleExplainer = function () {
    S().explainerOpen = !S().explainerOpen;
    R().renderExplainer();
  };

  window.dismissErrorBanner = function () {
    S().lastError = null;
    R().renderContextBanner();
  };

  window.toggleGuideModal = function (show) {
    const modal = document.getElementById("guide-modal");
    if (modal) modal.classList.toggle("hidden", !show);
  };

  window.openSamplePreview = function (sampleKey) {
    if (!sampleKey) return;
    const found = S().samples.find((s) => s.sample_key === sampleKey);
    if (!found) return;
    S().currentStep = 1;
    setActiveProject(JSON.parse(JSON.stringify(found)));
    showToast(`Loaded read-only demo sample: ${found.title}`, "amber");
  };

  window.startNewBlankProject = function () {
    const curr = S().activeProject?.currency || "INR";
    const select = document.getElementById("sample-select");
    if (select) select.value = "";
    S().currentStep = 1;
    setActiveProject(S().createEmptyDraftProject(curr));
    showToast("Started a new blank project evaluation.", "teal");
  };

  window.cloneActiveSample = async function () {
    const p = S().activeProject;
    if (!p?.is_sample || !p.sample_key) return;
    if (!requireSignedInForSave()) return;
    try {
      const cloned = await API().cloneSample(p.sample_key);
      await refreshProjectsList();
      const select = document.getElementById("sample-select");
      if (select) select.value = "";
      setActiveProject(cloned);
      showToast("Sample cloned into your saved projects!", "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  window.setCurrency = async function (curr) {
    const p = S().activeProject;
    if (!p || p.currency === curr) return;
    const convertedBudget = curr === "USD"
      ? Math.max(200, Math.round((p.offered_budget || 0) / 35))
      : Math.round((p.offered_budget || 0) * 35);
    p.currency = curr;
    p.offered_budget = convertedBudget;
    p.custom_hourly_rate = null;

    if (p.id && !p.is_sample && S().user) {
      try {
        const updated = await API().updateProject(p.id, {
          currency: curr,
          offered_budget: convertedBudget,
          custom_hourly_rate: null,
        });
        setActiveProject(updated);
      } catch (err) {
        handleError(err);
        return;
      }
    } else {
      R().renderAll();
    }
    showToast(`Switched currency benchmark to ${curr}`, "amber");
  };

  // ---------------------------------------------------------------------------
  // Authentication & Projects Modals
  // ---------------------------------------------------------------------------
  let authTab = "login";

  window.toggleAuthModal = function (show) {
    const modal = document.getElementById("auth-modal");
    if (!modal) return;
    modal.classList.toggle("hidden", !show);
    if (show) renderAuthModalBody();
  };

  window.switchAuthTab = function (tab) {
    authTab = tab;
    renderAuthModalBody();
  };

  function renderAuthModalBody() {
    const body = document.getElementById("auth-modal-body");
    if (!body) return;
    const user = S().user;
    if (user) {
      body.innerHTML = `
        <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
          <div class="font-bold text-slate-900 text-sm">${esc(user.name)}</div>
          <div class="text-slate-600 font-mono">${esc(user.email)}</div>
          <div class="text-[11px] text-teal-700">${user.is_demo ? "Evaluator Sandbox Account" : "Registered Workspace Account"}</div>
        </div>
        <div class="flex justify-between gap-2 pt-2">
          <button onclick="toggleAuthModal(false); toggleProjectsModal(true);" class="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold cursor-pointer">
            View My Projects
          </button>
          <button onclick="logoutUser()" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer">
            Sign Out
          </button>
        </div>
      `;
      return;
    }

    body.innerHTML = `
      <div class="flex rounded-xl bg-slate-100 p-1">
        <button onclick="switchAuthTab('login')" class="flex-1 py-1.5 rounded-lg font-semibold cursor-pointer ${authTab === "login" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"}">Sign In</button>
        <button onclick="switchAuthTab('register')" class="flex-1 py-1.5 rounded-lg font-semibold cursor-pointer ${authTab === "register" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"}">Create Account</button>
      </div>

      ${authTab === "register" ? `
        <div class="space-y-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Full Name</label>
            <input id="auth-name" type="text" placeholder="Alex Rivera" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Email</label>
            <input id="auth-email" type="email" placeholder="alex@studio.dev" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Password (min 8 chars)</label>
            <input id="auth-password" type="password" placeholder="••••••••" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <button onclick="submitRegisterForm()" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer">
            Create Workspace Account
          </button>
        </div>
      ` : `
        <div class="space-y-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Email</label>
            <input id="auth-email" type="email" placeholder="alex@studio.dev" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1">Password</label>
            <input id="auth-password" type="password" placeholder="••••••••" class="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm" />
          </div>
          <button onclick="submitLoginForm()" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer">
            Sign In
          </button>
        </div>
      `}

      ${S().systemStatus.demo_account_enabled ? `
        <div class="pt-3 border-t border-slate-200 space-y-2">
          <button onclick="launchDemoAccount()" class="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold cursor-pointer">
            Launch 1-Click Evaluator Sandbox
          </button>
          <p class="text-[11px] text-slate-500 text-center">Creates an isolated sandbox session for quick evaluation.</p>
        </div>
      ` : ""}
    `;
  }

  async function completeAuth(authResp) {
    API().setToken(authResp.access_token);
    S().user = authResp.user;
    toggleAuthModal(false);
    await refreshProjectsList();
    if (S().activeProject?.is_sample) {
      R().renderAll();
    } else if (S().projectsList.length > 0 && !S().activeProject?.id) {
      const full = await API().getProject(S().projectsList[0].id);
      setActiveProject(full);
    } else {
      R().renderAll();
    }
  }

  window.submitLoginForm = async function () {
    const email = document.getElementById("auth-email")?.value || "";
    const password = document.getElementById("auth-password")?.value || "";
    try {
      const resp = await API().login({ email, password });
      await completeAuth(resp);
      showToast(`Signed in as ${resp.user.name}`, "emerald");
    } catch (err) {
      handleError(err, "Login failed");
    }
  };

  window.submitRegisterForm = async function () {
    const name = document.getElementById("auth-name")?.value || "";
    const email = document.getElementById("auth-email")?.value || "";
    const password = document.getElementById("auth-password")?.value || "";
    try {
      const resp = await API().register({ name, email, password });
      await completeAuth(resp);
      showToast(`Welcome, ${resp.user.name}! Workspace created.`, "emerald");
    } catch (err) {
      handleError(err, "Registration failed");
    }
  };

  window.launchDemoAccount = async function () {
    try {
      const resp = await API().demoSession();
      await completeAuth(resp);
      showToast("Signed into Evaluator Sandbox Workspace!", "teal");
    } catch (err) {
      handleError(err, "Demo login failed");
    }
  };

  window.logoutUser = function () {
    API().setToken("");
    S().user = null;
    S().projectsList = [];
    toggleAuthModal(false);
    window.startNewBlankProject();
    showToast("Signed out.", "slate");
  };

  window.toggleProjectsModal = async function (show) {
    const modal = document.getElementById("projects-modal");
    if (!modal) return;
    modal.classList.toggle("hidden", !show);
    if (show) {
      if (S().user) {
        try {
          await refreshProjectsList();
        } catch (err) {
          handleError(err);
        }
      }
      renderProjectsModalBody();
    }
  };

  function renderProjectsModalBody() {
    const body = document.getElementById("projects-modal-body");
    if (!body) return;
    if (!S().user) {
      body.innerHTML = `
        <div class="p-6 text-center space-y-3">
          <div class="text-sm font-bold text-slate-900">Sign in to access your saved projects</div>
          <p class="text-slate-600">Each user's projects are strictly isolated in the database.</p>
          <button onclick="toggleProjectsModal(false); toggleAuthModal(true);" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer">
            Sign In / Launch Demo Sandbox
          </button>
        </div>
      `;
      return;
    }

    const list = S().projectsList || [];
    body.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-slate-600">Showing ${list.length} saved project(s) for <strong>${esc(S().user.email)}</strong></span>
        <button onclick="toggleProjectsModal(false); startNewBlankProject(); goToStep(1);" class="px-3.5 py-1.5 rounded-xl bg-teal-600 text-white font-bold cursor-pointer">
          + New Project
        </button>
      </div>
      ${list.length === 0 ? `
        <div class="p-8 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
          <div class="font-bold text-slate-900">No saved projects yet</div>
          <p class="text-slate-500">Create a new project in Step 1 or clone one of the Demo Samples from the top dropdown.</p>
        </div>
      ` : `
        <div class="space-y-2.5">
          ${list.map((proj) => `
            <div class="p-4 rounded-xl border border-slate-200 hover:border-teal-300 bg-white flex flex-wrap items-center justify-between gap-3">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <strong class="text-sm text-slate-900">${esc(proj.title)}</strong>
                  <span class="px-2 py-0.5 rounded font-mono text-[10px] ${proj.baseline_locked ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}">
                    ${proj.baseline_locked ? "LOCKED" : "DRAFT"}
                  </span>
                  <span class="px-2 py-0.5 rounded font-mono text-[10px] bg-amber-50 text-amber-800 border border-amber-200">
                    Score ${proj.deal_score}/100
                  </span>
                </div>
                <div class="text-slate-500">Client: ${esc(proj.client_name)} • ${proj.requirement_count} requirements • ${S().formatMoney(proj.offered_budget, proj.currency)} / ${proj.deadline_days}d</div>
              </div>
              <div class="flex items-center gap-2">
                <button onclick="openSavedProject('${esc(proj.id)}')" class="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer">Open</button>
                <button onclick="deleteSavedProject('${esc(proj.id)}')" class="px-3 py-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer">Delete</button>
              </div>
            </div>
          `).join("")}
        </div>
      `}
    `;
  }

  window.openSavedProject = async function (id) {
    try {
      const full = await API().getProject(id);
      const select = document.getElementById("sample-select");
      if (select) select.value = "";
      toggleProjectsModal(false);
      setActiveProject(full);
      showToast(`Opened project: ${full.title}`, "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.deleteSavedProject = async function (id) {
    try {
      await API().deleteProject(id);
      await refreshProjectsList();
      if (S().activeProject?.id === id) {
        window.startNewBlankProject();
      }
      renderProjectsModalBody();
      showToast("Project deleted.", "slate");
    } catch (err) {
      handleError(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Step 1: Intake & Save/Analyze
  // ---------------------------------------------------------------------------
  window.updateDraftField = function (field, value) {
    if (!S().activeProject || S().activeProject.is_sample) return;
    S().activeProject[field] = value;
  };

  async function upsertProjectRecord() {
    const p = S().activeProject;
    validateIntakeFields(p);
    const payload = {
      title: p.title.trim(),
      client_name: p.client_name.trim(),
      project_context: (p.project_context || "Web Application").trim(),
      raw_text: p.raw_text.trim(),
      offered_budget: Number(p.offered_budget),
      currency: p.currency,
      deadline_days: parseInt(p.deadline_days, 10),
      experience_tier: p.experience_tier,
      available_hours_per_day: Number(p.available_hours_per_day || 6.5),
      custom_hourly_rate: p.custom_hourly_rate ? Number(p.custom_hourly_rate) : null,
    };

    if (p.id) {
      return await API().updateProject(p.id, payload);
    }
    return await API().createProject(payload);
  }

  window.saveProjectOnly = async function () {
    if (!requireSignedInForSave()) return;
    S().busy.saving = true;
    R().renderStepView();
    try {
      const saved = await upsertProjectRecord();
      await refreshProjectsList();
      setActiveProject(saved);
      showToast("Project saved to database.", "emerald");
    } catch (err) {
      handleError(err);
    } finally {
      S().busy.saving = false;
      R().renderStepView();
    }
  };

  window.saveAndAnalyzeProject = async function () {
    if (!requireSignedInForSave()) return;
    S().busy.analyzing = true;
    R().renderStepView();
    try {
      const saved = await upsertProjectRecord();
      const analyzed = await API().analyzeProject(saved.id, { replace_existing: true, prefer_live_ai: true });
      await refreshProjectsList();
      S().currentStep = 2;
      setActiveProject(analyzed);
      showToast(`Extracted ${analyzed.requirements.length} requirements (${analyzed.extraction_source}).`, "teal");
    } catch (err) {
      handleError(err, "Requirement extraction failed");
    } finally {
      S().busy.analyzing = false;
      R().renderStepView();
    }
  };

  window.reRunAnalysis = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    S().busy.analyzing = true;
    R().renderStepView();
    try {
      const analyzed = await API().analyzeProject(p.id, { replace_existing: true, prefer_live_ai: true });
      await refreshProjectsList();
      setActiveProject(analyzed);
      showToast("Requirements re-extracted.", "teal");
    } catch (err) {
      handleError(err);
    } finally {
      S().busy.analyzing = false;
      R().renderStepView();
    }
  };

  // ---------------------------------------------------------------------------
  // Step 3 & 4: Requirements & Rates
  // ---------------------------------------------------------------------------
  window.cycleRequirementStatus = async function (reqId) {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const req = p.requirements.find((r) => r.id === reqId);
    if (!req) return;
    const order = ["confirmed", "unclear", "missing"];
    const nextStatus = order[(order.indexOf(req.status) + 1) % order.length];
    try {
      const updated = await API().updateRequirement(p.id, reqId, { status: nextStatus });
      setActiveProject(updated);
      showToast(`Updated "${req.title}" to ${nextStatus.toUpperCase()}`, "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  window.adjustRequirementHours = async function (reqId, delta) {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const req = p.requirements.find((r) => r.id === reqId);
    if (!req) return;
    const nextHours = Math.max(1, Number(req.base_hours) + delta);
    try {
      const updated = await API().updateRequirement(p.id, reqId, { base_hours: nextHours });
      setActiveProject(updated);
    } catch (err) {
      handleError(err);
    }
  };

  window.adjustRequirementBuffer = async function (reqId, delta) {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const req = p.requirements.find((r) => r.id === reqId);
    if (!req) return;
    const nextBuf = Math.max(0, Number(req.dep_buffer) + delta);
    try {
      const updated = await API().updateRequirement(p.id, reqId, { dep_buffer: nextBuf });
      setActiveProject(updated);
    } catch (err) {
      handleError(err);
    }
  };

  window.removeRequirement = async function (reqId) {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      const updated = await API().deleteRequirement(p.id, reqId);
      setActiveProject(updated);
      showToast("Requirement removed.", "slate");
    } catch (err) {
      handleError(err);
    }
  };

  window.submitNewRequirement = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const title = (document.getElementById("new-req-title")?.value || "").trim();
    const dep = (document.getElementById("new-req-dep")?.value || "").trim();
    const hours = Math.max(1, Number(document.getElementById("new-req-hours")?.value || 8));
    const status = document.getElementById("new-req-status")?.value || "confirmed";

    if (title.length < 2) {
      showToast("Enter a requirement title (at least 2 characters).", "rose");
      return;
    }
    try {
      const updated = await API().addRequirement(p.id, {
        title,
        dependency_note: dep || "Manually added during scope review",
        base_hours: hours,
        dep_buffer: 2,
        status,
        included: true,
      });
      setActiveProject(updated);
      showToast(`Added "${title}".`, "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  window.selectExperienceTier = async function (tier) {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      const updated = await API().updateProject(p.id, { experience_tier: tier });
      setActiveProject(updated);
      showToast(`Experience tier updated to ${tier}.`, "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.applyCustomHourlyRate = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const raw = Number(document.getElementById("custom-rate-input")?.value || 0);
    if (raw <= 0) {
      showToast("Enter a positive hourly rate.", "rose");
      return;
    }
    try {
      const updated = await API().updateProject(p.id, { custom_hourly_rate: raw });
      setActiveProject(updated);
      showToast("Custom hourly rate applied.", "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.clearCustomHourlyRate = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      const updated = await API().simulateProject(p.id, { clear_custom_rate: true, persist: true });
      setActiveProject(updated.project);
      showToast("Reset to reference benchmark rate.", "slate");
    } catch (err) {
      handleError(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Step 5: Clarification Answers
  // ---------------------------------------------------------------------------
  window.submitClarificationAnswer = async function (reqId) {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const answer = (document.getElementById(`answer-input-${reqId}`)?.value || "").trim();
    const markStatus = document.getElementById(`answer-status-${reqId}`)?.value || "confirmed";
    const hours = Math.max(1, Number(document.getElementById(`answer-hours-${reqId}`)?.value || 8));

    if (!answer) {
      showToast("Enter the client's reply before saving.", "rose");
      return;
    }
    try {
      const updated = await API().answerClarification(p.id, reqId, {
        client_answer: answer,
        mark_status: markStatus,
        adjusted_base_hours: hours,
        include_in_scope: true,
      });
      setActiveProject(updated);
      showToast("Client answer recorded and scope updated!", "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Step 6: Reality Simulator
  // ---------------------------------------------------------------------------
  window.updateSimField = function (field, value) {
    const sim = ensureSimDraft();
    sim[field] = value;
    if (field === "experience_tier") {
      R().renderStepView();
    } else {
      R().updateSimulatorLiveView();
    }
  };

  window.toggleSimRequirement = function (reqId) {
    const sim = ensureSimDraft();
    if (sim.includedSet.has(reqId)) sim.includedSet.delete(reqId);
    else sim.includedSet.add(reqId);
    R().renderStepView();
  };

  window.resetSimulatorDraft = function () {
    S().simDraft = null;
    ensureSimDraft();
    R().renderStepView();
    showToast("Simulator reset to saved project settings.", "slate");
  };

  window.applyAlternative = function (altKey) {
    const p = S().activeProject;
    const alts = p.feasibility?.alternatives || [];
    const alt = alts.find((a) => a.key === altKey);
    if (!alt) return;
    const sim = ensureSimDraft();
    sim.includedSet = new Set(alt.included_requirement_ids || []);
    if (alt.suggested_budget !== undefined) sim.offered_budget = Math.round(alt.suggested_budget);
    if (alt.suggested_deadline_days !== undefined) sim.deadline_days = Math.round(alt.suggested_deadline_days);
    R().renderStepView();
    showToast(`Previewing ${alt.title}. Click "Save Simulation to Project" to persist.`, "teal");
  };

  window.persistSimulation = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const sim = ensureSimDraft();
    S().busy.simulating = true;
    R().renderStepView();
    try {
      const res = await API().simulateProject(p.id, {
        offered_budget: Number(sim.offered_budget),
        deadline_days: parseInt(sim.deadline_days, 10),
        available_hours_per_day: Number(sim.available_hours_per_day),
        experience_tier: sim.experience_tier,
        included_requirement_ids: Array.from(sim.includedSet),
        persist: true,
      });
      await refreshProjectsList();
      setActiveProject(res.project);
      showToast("Simulation trade-offs saved to project!", "emerald");
    } catch (err) {
      handleError(err);
    } finally {
      S().busy.simulating = false;
      R().renderStepView();
    }
  };

  // ---------------------------------------------------------------------------
  // Step 7: Editable Brief, Exports, Baseline Lock & Scope Change Guardian
  // ---------------------------------------------------------------------------
  function collectBriefEdits() {
    const splitLines = (id) =>
      (document.getElementById(id)?.value || "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

    return {
      brief_summary: (document.getElementById("brief-summary-input")?.value || "").trim(),
      exclusions: splitLines("brief-exclusions-input").filter((l) => !l.startsWith("Deferred to Phase 2:")),
      constraints: splitLines("brief-constraints-input"),
      responsibilities: {
        client: splitLines("brief-client-resp"),
        developer: splitLines("brief-dev-resp"),
      },
      acceptance_criteria: splitLines("brief-acceptance-input"),
    };
  }

  window.saveBriefEdits = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      const updated = await API().updateBrief(p.id, collectBriefEdits());
      setActiveProject(updated);
      showToast("Project brief edits saved.", "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function buildLocalSampleMarkdown(p) {
    const f = S().computeLocalFeasibility(p);
    const confirmed = (p.requirements || []).filter((r) => r.included && r.status === "confirmed");
    return [
      `# Project Scope Brief: ${p.title}`,
      `**Client:** ${p.client_name}`,
      `**Cost Range:** ${S().formatMoney(f.cost.min, f.currency)} – ${S().formatMoney(f.cost.max, f.currency)}`,
      `**Timeline:** ~${f.timeline.realistic_calendar_days} calendar days`,
      "",
      "## Confirmed Deliverables",
      ...confirmed.map((r) => `- [x] **${r.title}** — ${r.dependency_note}`),
      "",
      "## Exclusions",
      ...(p.exclusions || []).map((e) => `- ${e}`),
    ].join("\n");
  }

  window.exportBriefMarkdown = async function () {
    const p = S().activeProject;
    try {
      if (p?.id && !p.is_sample) {
        const data = await API().exportBrief(p.id);
        triggerDownload(data.filename, data.markdown, "text/markdown;charset=utf-8");
      } else {
        triggerDownload("scopepilot-sample-brief.md", buildLocalSampleMarkdown(p), "text/markdown;charset=utf-8");
      }
      showToast("Downloaded Markdown brief (.md).", "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.copyBriefMarkdown = async function () {
    const p = S().activeProject;
    try {
      const md = p?.id && !p.is_sample ? (await API().exportBrief(p.id)).markdown : buildLocalSampleMarkdown(p);
      await copyString(md, "Markdown brief copied to clipboard!");
    } catch (err) {
      handleError(err);
    }
  };

  window.exportBriefJson = async function () {
    const p = S().activeProject;
    try {
      const payload = p?.id && !p.is_sample ? (await API().exportBrief(p.id)).json_brief : p;
      triggerDownload(`scopepilot-brief-${(p.id || "sample").slice(0, 8)}.json`, JSON.stringify(payload, null, 2), "application/json");
      showToast("Downloaded JSON brief.", "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.lockProjectBaseline = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      // Save latest brief edits before locking
      await API().updateBrief(p.id, collectBriefEdits());
      const locked = await API().lockBaseline(p.id, "Approved via ScopePilot Brief");
      await refreshProjectsList();
      setActiveProject(locked);
      showToast("Scope Baseline locked! Scope Change Guardian is now active.", "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  window.submitScopeChangeCheck = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const msg = (document.getElementById("creep-input")?.value || S().scopeCreepInput || "").trim();
    if (msg.length < 5) {
      showToast("Enter a client message (at least 5 characters) to compare.", "rose");
      return;
    }
    S().scopeCreepInput = msg;
    S().busy.checkingCreep = true;
    R().renderStepView();
    try {
      const updated = await API().checkScopeChange(p.id, msg);
      setActiveProject(updated);
      showToast("Scope change evaluated against locked baseline.", "teal");
    } catch (err) {
      handleError(err);
    } finally {
      S().busy.checkingCreep = false;
      R().renderStepView();
    }
  };

  window.submitScopeDecision = async function (changeId, decision) {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      const updated = await API().decideScopeChange(p.id, changeId, decision);
      await refreshProjectsList();
      setActiveProject(updated);
      showToast(
        decision === "approved"
          ? "Change request approved & new baseline version locked!"
          : `Change request marked ${decision}. Baseline unchanged.`,
        decision === "approved" ? "emerald" : "slate"
      );
    } catch (err) {
      handleError(err);
    }
  };

  window.copyScopeReply = async function (changeId) {
    const p = S().activeProject;
    const record = (p?.scope_changes || []).find((c) => c.id === changeId);
    if (!record?.suggested_reply) return;
    await copyString(record.suggested_reply, "Suggested reply copied!");
  };

  async function copyString(text, successMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      showToast(successMsg, "teal");
    } catch (err) {
      showToast("Could not copy automatically—please copy manually.", "rose");
    }
  }

  window.copyFromElement = function (elId, msg) {
    const el = document.getElementById(elId);
    if (el) copyString(el.value, msg);
  };

  window.addEventListener("DOMContentLoaded", initApp);
})();
