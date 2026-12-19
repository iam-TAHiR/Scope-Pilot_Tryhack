/**
 * ScopePilot Application Controller
 */
(function () {
  const API = () => window.ScopePilotAPI;
  const S = () => window.ScopePilotState;
  const R = () => window.ScopePilotRender;
  const esc = (v) => S().esc(v);

  let simTimer = null;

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

  function handleError(err, fallbackMsg = "Something went wrong. Please try again.") {
    const msg = err?.message || fallbackMsg;
    S().lastError = msg;
    showToast(msg, "rose");
    R().renderAll();
  }

  function setActiveProject(project) {
    if (project?.id && !project?.is_sample) {
      S().projectDetailsById[project.id] = project;
    }
    S().activeProject = project;
    S().simState = null;
    S().lastError = null;
    S().scopeCreepInput = project?.scope_creep_sample || "";
    if (S().currentStep === 6) initSimState();
    R().renderAll();
  }

  function initSimState() {
    const p = S().activeProject;
    const f = S().getActiveFeasibility(p);
    const devLoc = p.developer_location || S().inferDefaultDevLocation(p.currency);
    const cliLoc = p.client_location || devLoc;
    S().simState = {
      draft: {
        offered_budget: p.offered_budget,
        deadline_days: p.deadline_days,
        available_hours_per_day: p.available_hours_per_day,
        experience_tier: p.experience_tier,
        developer_location: devLoc,
        client_location: cliLoc,
        market_segment: p.market_segment || S().inferMarketSegment(devLoc, cliLoc),
        pricing_mode: p.pricing_mode || "multi_role_team",
        revision_buffer_pct: p.revision_buffer_pct ?? 10,
        contingency_buffer_pct: p.contingency_buffer_pct ?? 0,
        includedMap: Object.fromEntries((p.requirements || []).map((r) => [r.id, Boolean(r.included)])),
        complexityMap: Object.fromEntries((p.requirements || []).map((r) => [r.id, r.complexity || "medium"])),
        addedFeatures: [],
      },
      originalFeasibility: f,
      simulatedFeasibility: f,
    };
  }

  async function runBackendSimulation(immediate = false) {
    const exec = async () => {
      const p = S().activeProject;
      const sim = S().simState;
      if (!p || !sim) return;
      const d = sim.draft;
      const reqs = p.requirements || [];
      const payload = {
        offered_budget: Number(d.offered_budget),
        deadline_days: parseInt(d.deadline_days, 10),
        available_hours_per_day: Number(d.available_hours_per_day),
        experience_tier: d.experience_tier,
        developer_location: d.developer_location,
        client_location: d.client_location,
        market_segment: d.market_segment,
        pricing_mode: d.pricing_mode || "multi_role_team",
        currency: p.currency,
        revision_buffer_pct: Number(d.revision_buffer_pct),
        contingency_buffer_pct: Number(d.contingency_buffer_pct),
        feature_overrides: reqs.map((r) => ({
          id: r.id,
          included: Boolean(d.includedMap[r.id]),
          complexity: d.complexityMap[r.id] || r.complexity || "medium",
        })),
        added_features: d.addedFeatures || [],
        persist: false,
      };
      try {
        let res;
        if (p.id && !p.is_sample) {
          res = await API().simulateProject(p.id, payload);
        } else if (p.is_sample && p.sample_key) {
          res = await API().simulateSample(p.sample_key, payload);
        } else {
          return;
        }
        sim.originalFeasibility = res.original_feasibility;
        sim.simulatedFeasibility = res.feasibility;
        R().updateSimulatorLiveView();
      } catch (err) {
        // Keep UI responsive; show notice if explicit failure
        showToast(err.message || "Simulation failed", "rose");
      }
    };

    if (simTimer) clearTimeout(simTimer);
    if (immediate) {
      await exec();
    } else {
      simTimer = setTimeout(exec, 120);
    }
  }

  async function initApp() {
    S().activeView = "dashboard";
    try {
      const [status, benchmarks, samples] = await Promise.all([
        API().getSystemStatus(),
        API().getBenchmarks(),
        API().getSamples(),
      ]);
      S().systemStatus = status;
      S().benchmarkCatalog = benchmarks || null;
      S().benchmarks = benchmarks?.currencies || benchmarks || S().DEFAULT_BENCHMARKS;
      S().samples = samples;
    } catch (err) {
      S().lastError = "Unable to connect to the ScopePilot server. Please verify the service is running.";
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

    if (S().samples.length > 0) {
      setActiveProject(JSON.parse(JSON.stringify(S().samples[0])));
    } else {
      R().renderAll();
    }
  }

  async function refreshProjectsList() {
    if (!S().user) {
      S().projectsList = [];
      S().projectDetailsById = {};
      R().renderHeaderStatus();
      R().renderSidebarStatus();
      return;
    }
    const list = await API().listProjects();
    S().projectsList = list;
    R().renderHeaderStatus();
    R().renderSidebarStatus();

    // Hydrate recent projects with real backend feasibility metrics (estimated cost & timeline)
    const missing = list.slice(0, 8).filter((p) => !S().projectDetailsById[p.id]);
    if (missing.length > 0) {
      Promise.all(
        missing.map((p) =>
          API()
            .getProject(p.id)
            .then((full) => {
              S().projectDetailsById[p.id] = full;
            })
            .catch(() => {})
        )
      ).then(() => {
        if (S().activeView === "dashboard" || S().activeView === "projects") {
          R().renderAll();
        }
      });
    }
  }

  function requireSignedInForSave() {
    if (!S().user) {
      toggleAuthModal(true);
      showToast("Sign in or use the Demo Account to save projects.", "amber");
      return false;
    }
    return true;
  }

  function validateIntakeFields(p) {
    if (!p.title || p.title.trim().length < 2) {
      throw new Error("Please enter a Project Name (at least 2 characters).");
    }
    if (!p.client_name || p.client_name.trim().length < 2) {
      throw new Error("Please enter a Client Name (at least 2 characters).");
    }
    if (!p.raw_text || p.raw_text.trim().length < 15) {
      throw new Error("Please paste the client's request or notes (at least 15 characters).");
    }
    if (Number(p.offered_budget) < 0 || Number.isNaN(Number(p.offered_budget))) {
      throw new Error("Client budget must be 0 or greater.");
    }
    if (Number(p.deadline_days) < 1 || Number(p.deadline_days) > 730) {
      throw new Error("Target deadline must be between 1 and 730 days.");
    }
  }

  // ---------------------------------------------------------------------------
  // Navigation, Sidebar & View Toggles
  // ---------------------------------------------------------------------------
  window.toggleSidebar = function (show) {
    const sidebar = document.getElementById("app-sidebar");
    const backdrop = document.getElementById("sidebar-backdrop");
    if (!sidebar) return;
    const isOpen = !sidebar.classList.contains("-translate-x-full");
    const targetOpen = show !== undefined ? Boolean(show) : !isOpen;
    sidebar.classList.toggle("-translate-x-full", !targetOpen);
    if (backdrop) backdrop.classList.toggle("hidden", !targetOpen);
  };

  window.goToView = function (view) {
    S().activeView = view || "dashboard";
    window.toggleSidebar(false);
    R().renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  window.setProjectSearch = function (query, sourceElId) {
    S().projectSearchQuery = query || "";
    if (S().activeView !== "dashboard" && S().activeView !== "projects") {
      S().activeView = "dashboard";
    }
    R().renderAll();
    if (sourceElId) {
      const el = document.getElementById(sourceElId);
      if (el && typeof el.focus === "function") {
        el.focus();
        const len = el.value.length;
        if (typeof el.setSelectionRange === "function") el.setSelectionRange(len, len);
      }
    }
  };

  window.setProjectStatusFilter = function (filterKey) {
    S().projectStatusFilter = filterKey || "all";
    R().renderAll();
  };

  window.openScopeAnalysis = function () {
    const p = S().activeProject;
    const hasReqs = (p?.requirements || []).length > 0;
    S().activeView = "workflow";
    S().currentStep = hasReqs ? 5 : 1;
    window.toggleSidebar(false);
    R().renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (!hasReqs) {
      showToast("Enter and analyze client requirements in Step 1 first.", "teal");
    }
  };

  window.goToStep = function (stepNum) {
    S().activeView = "workflow";
    S().currentStep = Math.min(8, Math.max(1, Number(stepNum)));
    if (S().currentStep === 6 && !S().simState) initSimState();
    R().renderAll();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  window.changeStep = function (delta) {
    if (delta > 0 && S().currentStep === 8) {
      const p = S().activeProject;
      if (p?.is_sample) {
        window.cloneActiveSample();
      } else if (!p?.baseline_locked) {
        window.goToStep(7);
      }
      return;
    }
    window.goToStep(S().currentStep + delta);
  };

  window.toggleAdvancedIntake = function () {
    S().showAdvancedIntake = !S().showAdvancedIntake;
    R().renderStepView();
  };

  window.toggleReqDetails = function (reqId) {
    const set = S().expandedReqIds;
    if (set.has(reqId)) set.delete(reqId);
    else set.add(reqId);
    R().renderStepView();
  };

  window.toggleRevisedProposal = function (changeId) {
    const set = S().expandedProposalIds;
    if (set.has(changeId)) set.delete(changeId);
    else set.add(changeId);
    R().renderStepView();
  };

  window.dismissErrorBanner = function () {
    S().lastError = null;
    R().renderGlobalErrorBanner();
  };

  window.openSamplePreview = function (sampleKey) {
    if (!sampleKey) return;
    const found = S().samples.find((s) => s.sample_key === sampleKey);
    if (!found) return;
    S().activeView = "workflow";
    S().currentStep = 1;
    window.toggleSidebar(false);
    setActiveProject(JSON.parse(JSON.stringify(found)));
    showToast(`Loaded example: ${found.title}`, "teal");
  };

  window.startNewBlankProject = function () {
    const curr = S().preferredCurrency || S().activeProject?.currency || "INR";
    const select = document.getElementById("sample-select");
    if (select) select.value = "";
    S().activeView = "workflow";
    S().currentStep = 1;
    window.toggleSidebar(false);
    setActiveProject(S().createEmptyDraftProject(curr));
    showToast("Started a new project.", "teal");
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
      S().activeView = "workflow";
      setActiveProject(cloned);
      showToast("Saved an editable copy to your projects!", "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  window.setCurrency = async function (curr) {
    S().preferredCurrency = curr;
    const p = S().activeProject;
    if (!p || p.currency === curr) {
      R().renderAll();
      return;
    }
    const fxFromUsd = S().benchmarkCatalog?.billing_fx_from_usd || { USD: 1.0, INR: 84.0, EUR: 0.92, GBP: 0.79 };
    const prevRate = fxFromUsd[p.currency] || 1.0;
    const nextRate = fxFromUsd[curr] || 1.0;
    const convertedBudget = Math.max(0, Math.round(((p.offered_budget || 0) / prevRate) * nextRate));

    p.currency = curr;
    p.offered_budget = convertedBudget;

    if (p.id && !p.is_sample && S().user) {
      try {
        const updated = await API().updateProject(p.id, {
          currency: curr,
          offered_budget: convertedBudget,
        });
        setActiveProject(updated);
      } catch (err) {
        handleError(err);
        return;
      }
    } else if (p.is_sample && p.sample_key) {
      try {
        const simRes = await API().simulateSample(p.sample_key, {
          currency: curr,
          offered_budget: convertedBudget,
          developer_location: p.developer_location,
          client_location: p.client_location,
          market_segment: p.market_segment,
          pricing_mode: p.pricing_mode || "multi_role_team",
          persist: false,
        });
        p.feasibility = simRes.feasibility;
        R().renderAll();
      } catch (err) {
        R().renderAll();
      }
    } else {
      R().renderAll();
    }
    showToast(`Billing currency set to ${curr} (regional market rates preserved)`, "teal");
  };

  window.selectBenchmarkExplorerMarket = function (marketKey) {
    S().selectedBenchmarkMarketKey = marketKey || "IN_domestic";
    R().renderAll();
  };

  window.selectBenchmarkExplorerTier = function (tier) {
    S().selectedBenchmarkTier = tier || "mid";
    R().renderAll();
  };

  // ---------------------------------------------------------------------------
  // Account & Projects Modals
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
          <div class="text-slate-600">${esc(user.email)}</div>
          <div class="text-[11px] text-teal-700">${user.is_demo ? "Isolated Demo Workspace (preloaded examples)" : "Registered User Account"}</div>
        </div>
        <div class="flex justify-between gap-2 pt-2">
          <button onclick="toggleAuthModal(false); toggleProjectsModal(true);" class="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold cursor-pointer">
            My Projects
          </button>
          <button onclick="logoutUser()" class="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer">
            Sign Out
          </button>
        </div>
      `;
      return;
    }

    const creds = S().systemStatus.demo_credentials;
    body.innerHTML = `
      <div class="flex rounded-lg bg-slate-100 p-1" role="tablist">
        <button type="button" role="tab" aria-selected="${authTab === "login"}" onclick="switchAuthTab('login')" class="flex-1 py-1.5 rounded-md font-semibold cursor-pointer ${authTab === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}">Sign In</button>
        <button type="button" role="tab" aria-selected="${authTab === "register"}" onclick="switchAuthTab('register')" class="flex-1 py-1.5 rounded-md font-semibold cursor-pointer ${authTab === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}">Create Account</button>
      </div>

      ${authTab === "register" ? `
        <form class="space-y-3" onsubmit="submitRegisterForm(); return false;">
          <div>
            <label for="auth-name" class="block font-semibold text-slate-700 mb-1">Full Name</label>
            <input id="auth-name" type="text" required placeholder="Alex Rivera" class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
          </div>
          <div>
            <label for="auth-email" class="block font-semibold text-slate-700 mb-1">Email</label>
            <input id="auth-email" type="email" required placeholder="alex@studio.dev" class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
          </div>
          <div>
            <label for="auth-password" class="block font-semibold text-slate-700 mb-1">Password (at least 8 characters)</label>
            <input id="auth-password" type="password" required minlength="8" placeholder="••••••••" class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
          </div>
          <button type="submit" class="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer">
            Create Account
          </button>
        </form>
      ` : `
        <form class="space-y-3" onsubmit="submitLoginForm(); return false;">
          <div>
            <label for="auth-email" class="block font-semibold text-slate-700 mb-1">Email</label>
            <input id="auth-email" type="email" required placeholder="alex@studio.dev" class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
          </div>
          <div>
            <label for="auth-password" class="block font-semibold text-slate-700 mb-1">Password</label>
            <input id="auth-password" type="password" required placeholder="••••••••" class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
          </div>
          <button type="submit" class="w-full h-10 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer">
            Sign In
          </button>
        </form>
      `}

      ${S().systemStatus.demo_account_enabled ? `
        <div class="pt-3 border-t border-slate-200 space-y-2.5">
          <div class="p-3 rounded-lg bg-teal-50/70 border border-teal-200 space-y-1">
            <div class="font-semibold text-teal-950">Judge Demo Account (Isolated Workspace)</div>
            <p class="text-[11px] text-teal-900 leading-relaxed">Includes preloaded sample projects and is completely isolated from private registered user accounts.</p>
            ${creds ? `
              <div class="font-mono text-[11px] text-slate-800 pt-1">
                Email: <strong>${esc(creds.email)}</strong><br/>
                Password: <strong>${esc(creds.password)}</strong>
              </div>
            ` : ""}
          </div>
          <button type="button" onclick="launchDemoAccount()" class="w-full h-10 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer">
            1-Click Demo Workspace Login
          </button>
        </div>
      ` : ""}
    `;
  }

  async function completeAuth(authResp) {
    API().setToken(authResp.access_token);
    S().user = authResp.user;
    toggleAuthModal(false);
    await refreshProjectsList();
    if (S().projectsList.length > 0 && (!S().activeProject?.id || S().activeProject?.is_sample)) {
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
      showToast(`Welcome, ${resp.user.name}!`, "emerald");
    } catch (err) {
      handleError(err, "Could not create account");
    }
  };

  window.launchDemoAccount = async function () {
    try {
      const resp = await API().demoSession();
      await completeAuth(resp);
      showToast("Signed in to Demo Workspace with preloaded projects", "teal");
    } catch (err) {
      handleError(err, "Could not start demo workspace");
    }
  };

  window.logoutUser = function () {
    API().setToken("");
    S().user = null;
    S().projectsList = [];
    S().projectDetailsById = {};
    S().activeView = "dashboard";
    S().currentStep = 1;
    toggleAuthModal(false);
    setActiveProject(S().createEmptyDraftProject(S().preferredCurrency || "INR"));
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
          <div class="text-sm font-bold text-slate-900">Sign in to view your saved projects</div>
          <p class="text-slate-500">Each user's projects are strictly isolated in the database.</p>
          <button onclick="toggleProjectsModal(false); toggleAuthModal(true);" class="px-4 py-2 rounded-lg bg-teal-600 text-white font-semibold cursor-pointer">
            Sign In or Use Demo Account
          </button>
        </div>
      `;
      return;
    }

    const list = S().projectsList || [];
    body.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-slate-600">${list.length} saved project(s)</span>
        <button onclick="toggleProjectsModal(false); startNewBlankProject(); goToStep(1);" class="px-3.5 py-1.5 rounded-lg bg-teal-600 text-white font-semibold cursor-pointer">
          + New Project
        </button>
      </div>
      ${list.length === 0 ? `
        <div class="p-8 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2">
          <div class="font-bold text-slate-900">No saved projects yet</div>
          <p class="text-slate-500">Enter a new client request in Step 1 or save a copy of an example project.</p>
        </div>
      ` : `
        <div class="space-y-2.5">
          ${list.map((proj) => `
            <div class="p-4 rounded-xl border border-slate-200 hover:border-teal-300 bg-white flex flex-wrap items-center justify-between gap-3">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <strong class="text-sm text-slate-900">${esc(proj.title)}</strong>
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${proj.baseline_locked ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}">
                    ${proj.baseline_locked ? "Brief Locked" : "Draft"}
                  </span>
                </div>
                <div class="text-slate-500">Client: ${esc(proj.client_name)} • ${proj.requirement_count} items • ${S().formatMoney(proj.offered_budget, proj.currency)} / ${proj.deadline_days}d</div>
              </div>
              <div class="flex items-center gap-2">
                <button onclick="openSavedProject('${esc(proj.id)}')" class="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">Open</button>
                <button onclick="deleteSavedProject('${esc(proj.id)}')" class="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer">Delete</button>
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
      window.toggleSidebar(false);
      const f = S().getActiveFeasibility(full);
      const summary = S().getProjectDashboardSummary(full, f);
      S().activeView = "workflow";
      S().currentStep = (full.requirements || []).length > 0 ? summary.nextStep : 1;
      setActiveProject(full);
      showToast(`Opened ${full.title}`, "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.deleteSavedProject = async function (id) {
    try {
      await API().deleteProject(id);
      if (S().projectDetailsById && S().projectDetailsById[id]) {
        delete S().projectDetailsById[id];
      }
      await refreshProjectsList();
      if (S().activeProject?.id === id) {
        setActiveProject(S().createEmptyDraftProject(S().preferredCurrency || "INR"));
      } else {
        R().renderAll();
      }
      renderProjectsModalBody();
      showToast("Project deleted.", "slate");
    } catch (err) {
      handleError(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Step 1 & 2: Intake & Requirement Analysis
  // ---------------------------------------------------------------------------
  window.updateDraftField = function (field, value) {
    const p = S().activeProject;
    if (!p || p.is_sample) return;
    p[field] = value;
    if (field === "developer_location" || field === "client_location") {
      p.market_segment = S().inferMarketSegment(
        p.developer_location || "IN",
        p.client_location || p.developer_location || "IN"
      );
      R().renderStepView();
    } else if (field === "market_segment" || field === "pricing_mode") {
      R().renderStepView();
    }
  };

  async function upsertProjectRecord() {
    const p = S().activeProject;
    validateIntakeFields(p);
    const devLoc = p.developer_location || S().inferDefaultDevLocation(p.currency);
    const cliLoc = p.client_location || devLoc;
    const payload = {
      title: p.title.trim(),
      client_name: p.client_name.trim(),
      project_context: (p.project_context || "Web Application").trim(),
      project_category: p.project_category || "web_app",
      raw_text: p.raw_text.trim(),
      offered_budget: Number(p.offered_budget),
      currency: p.currency,
      developer_location: devLoc,
      client_location: cliLoc,
      market_segment: p.market_segment || S().inferMarketSegment(devLoc, cliLoc),
      pricing_mode: p.pricing_mode || "multi_role_team",
      deadline_days: parseInt(p.deadline_days, 10),
      experience_tier: p.experience_tier,
      available_hours_per_day: Number(p.available_hours_per_day || 6.5),
      custom_hourly_rate: p.custom_hourly_rate ? Number(p.custom_hourly_rate) : null,
      revision_limit: parseInt(p.revision_limit ?? 2, 10),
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
      showToast("Project draft saved.", "emerald");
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
      showToast(`Extracted ${analyzed.requirements.length} evidence-grounded requirements.`, "teal");
    } catch (err) {
      handleError(err, "Could not analyze project requirements");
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
      showToast("Requirements updated.", "teal");
    } catch (err) {
      handleError(err);
    } finally {
      S().busy.analyzing = false;
      R().renderStepView();
    }
  };

  // ---------------------------------------------------------------------------
  // Step 3 & 5: Requirements & Rates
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
      showToast(`Marked "${req.title}" as ${nextStatus}`, "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  window.updateRequirementComplexity = async function (reqId, complexity) {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      const updated = await API().updateRequirement(p.id, reqId, { complexity });
      setActiveProject(updated);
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
    const complexity = document.getElementById("new-req-complexity")?.value || "medium";
    const hours = Math.max(1, Number(document.getElementById("new-req-hours")?.value || 8));
    const status = document.getElementById("new-req-status")?.value || "confirmed";

    if (title.length < 2) {
      showToast("Enter a requirement title.", "rose");
      return;
    }
    try {
      const updated = await API().addRequirement(p.id, {
        title,
        dependency_note: dep || "Added during scope review",
        complexity,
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
      showToast("Experience level updated.", "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.updateProjectPricingConfig = async function (field, value) {
    const p = S().activeProject;
    if (!p || p.is_sample) return;
    if (!p.id) {
      updateDraftField(field, value);
      return;
    }
    const patch = { [field]: value };
    if (field === "developer_location" || field === "client_location") {
      const nextDev = field === "developer_location" ? value : (p.developer_location || "IN");
      const nextCli = field === "client_location" ? value : (p.client_location || nextDev);
      patch.market_segment = S().inferMarketSegment(nextDev, nextCli);
    }
    try {
      const updated = await API().updateProject(p.id, patch);
      setActiveProject(updated);
      showToast("Pricing market & mode updated.", "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.applyCustomHourlyRate = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const raw = Number(document.getElementById("custom-rate-input")?.value || 0);
    if (raw <= 0) {
      showToast("Enter a valid hourly rate above 0.", "rose");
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
      showToast("Reset to benchmark rate.", "slate");
    } catch (err) {
      handleError(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Step 4: Client Clarification Answers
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
      showToast("Client answer saved and estimates recalculated!", "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  // ---------------------------------------------------------------------------
  // Step 6: Reality Simulator (Unified Backend Calculations)
  // ---------------------------------------------------------------------------
  window.updateSimField = function (field, value) {
    if (!S().simState) initSimState();
    S().simState.draft[field] = value;
    R().updateSimulatorLiveView();
    runBackendSimulation(false);
  };

  window.toggleSimRequirement = function (reqId) {
    if (!S().simState) initSimState();
    const map = S().simState.draft.includedMap;
    map[reqId] = !map[reqId];
    R().renderStepView();
    runBackendSimulation(true);
  };

  window.changeSimComplexity = function (reqId, complexity) {
    if (!S().simState) initSimState();
    S().simState.draft.complexityMap[reqId] = complexity;
    runBackendSimulation(true);
  };

  window.addSimFeature = function () {
    const title = (document.getElementById("sim-add-title")?.value || "").trim();
    const complexity = document.getElementById("sim-add-complexity")?.value || "medium";
    const base_hours = Math.max(1, Number(document.getElementById("sim-add-hours")?.value || 10));
    if (title.length < 2) {
      showToast("Enter a feature name to simulate.", "rose");
      return;
    }
    if (!S().simState) initSimState();
    S().simState.draft.addedFeatures.push({
      title,
      complexity,
      base_hours,
      dep_buffer: 2,
      status: "confirmed",
    });
    R().renderStepView();
    runBackendSimulation(true);
  };

  window.removeSimAddedFeature = function (idx) {
    if (!S().simState) return;
    S().simState.draft.addedFeatures.splice(idx, 1);
    R().renderStepView();
    runBackendSimulation(true);
  };

  window.resetSimulatorDraft = function () {
    initSimState();
    R().renderStepView();
    showToast("Simulator reset.", "slate");
  };

  window.applyAlternative = function (altKey) {
    if (!S().simState) initSimState();
    const p = S().activeProject;
    const alts = S().simState.simulatedFeasibility?.alternatives || p.feasibility?.alternatives || [];
    const alt = alts.find((a) => a.key === altKey);
    if (!alt) return;
    const d = S().simState.draft;
    const incSet = new Set(alt.included_requirement_ids || []);
    (p.requirements || []).forEach((r) => {
      d.includedMap[r.id] = incSet.has(r.id);
    });
    if (alt.suggested_budget !== undefined) d.offered_budget = Math.round(alt.suggested_budget);
    if (alt.suggested_deadline_days !== undefined) d.deadline_days = Math.round(alt.suggested_deadline_days);
    R().renderStepView();
    runBackendSimulation(true);
    showToast("Previewing option. Click 'Save Changes to Project' to keep it.", "teal");
  };

  window.persistSimulation = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample || !S().simState) return;
    const d = S().simState.draft;
    S().busy.simulating = true;
    R().renderStepView();
    try {
      const res = await API().simulateProject(p.id, {
        offered_budget: Number(d.offered_budget),
        deadline_days: parseInt(d.deadline_days, 10),
        available_hours_per_day: Number(d.available_hours_per_day),
        experience_tier: d.experience_tier,
        developer_location: d.developer_location,
        client_location: d.client_location,
        market_segment: d.market_segment,
        pricing_mode: d.pricing_mode || "multi_role_team",
        revision_buffer_pct: Number(d.revision_buffer_pct),
        contingency_buffer_pct: Number(d.contingency_buffer_pct),
        feature_overrides: (p.requirements || []).map((r) => ({
          id: r.id,
          included: Boolean(d.includedMap[r.id]),
          complexity: d.complexityMap[r.id] || r.complexity || "medium",
        })),
        added_features: d.addedFeatures || [],
        persist: true,
      });
      await refreshProjectsList();
      setActiveProject(res.project);
      showToast("Simulation changes saved to project!", "emerald");
    } catch (err) {
      handleError(err);
    } finally {
      S().busy.simulating = false;
      R().renderStepView();
    }
  };

  // ---------------------------------------------------------------------------
  // Step 7 & 8: Project Brief, Exports, Lock & Scope Monitor
  // ---------------------------------------------------------------------------
  function collectBriefEdits() {
    const splitLines = (id) =>
      (document.getElementById(id)?.value || "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

    const revInput = document.getElementById("brief-revision-limit");
    return {
      brief_summary: (document.getElementById("brief-summary-input")?.value || "").trim(),
      exclusions: splitLines("brief-exclusions-input").filter((l) => !l.startsWith("Deferred to Phase 2:")),
      constraints: splitLines("brief-constraints-input"),
      responsibilities: {
        client: splitLines("brief-client-resp"),
        developer: splitLines("brief-dev-resp"),
      },
      acceptance_criteria: splitLines("brief-acceptance-input"),
      ...(revInput ? { revision_limit: Math.max(0, parseInt(revInput.value || "2", 10)) } : {}),
    };
  }

  window.saveBriefEdits = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      const updated = await API().updateBrief(p.id, collectBriefEdits());
      setActiveProject(updated);
      showToast("Project brief saved.", "emerald");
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
    const f = S().getActiveFeasibility(p);
    const mp = f.market_profile || {};
    const bench = f.benchmark || {};
    const confirmed = (p.requirements || []).filter((r) => r.included && r.status === "confirmed");
    return [
      `# Project Scope Brief: ${p.title}`,
      `**Client:** ${p.client_name}`,
      `**Estimated Cost:** ${S().formatMoney(f.cost.min, f.currency)} – ${S().formatMoney(f.cost.max, f.currency)}`,
      `**Estimated Timeline:** ~${f.timeline.total_working_days} working days (~${f.timeline.realistic_calendar_days} calendar days)`,
      "",
      "## Confirmed Deliverables",
      ...confirmed.map((r) => `- [x] **${r.title}** — ${r.dependency_note}`),
      "",
      "## Exclusions",
      ...(p.exclusions || []).map((e) => `- ${e}`),
      "",
      "## Market Pricing & Benchmark Provenance",
      `- **Market:** ${mp.developer_location_label || "India"} (${mp.market_segment_label || "Domestic"}) -> Client: ${mp.client_location_label || "India"}`,
      `- **Pricing Mode & Level:** ${mp.pricing_mode_label || "Multi-Role Team"} | ${f.assumptions?.tier_label || p.experience_tier}`,
      `- **Billing Currency Alignment:** Native ${mp.native_currency || f.currency} -> Billing ${f.currency}${mp.billing_fx_applied ? ` via static FX ${mp.fx_rate} (updated ${mp.billing_fx_updated_date || "2026-12-19"}; not live FX)` : " (zero FX)"}`,
      `- **Primary Source:** ${mp.primary_source_name || bench.source_name || "Market Benchmark"} (${mp.primary_publication_date || ""} | Verified ${mp.last_verified_date || "2026-12-19"})`,
      `- **Disclaimer:** ${mp.salary_disclaimer || bench.salary_disclaimer || ""}`,
    ].join("\n");
  }

  window.exportBriefMarkdown = async function () {
    const p = S().activeProject;
    try {
      if (p?.id && !p.is_sample) {
        const data = await API().exportBrief(p.id);
        triggerDownload(data.filename, data.markdown, "text/markdown;charset=utf-8");
      } else {
        triggerDownload("scopepilot-brief.md", buildLocalSampleMarkdown(p), "text/markdown;charset=utf-8");
      }
      showToast("Downloaded brief (.md).", "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.copyBriefMarkdown = async function () {
    const p = S().activeProject;
    try {
      const md = p?.id && !p.is_sample ? (await API().exportBrief(p.id)).markdown : buildLocalSampleMarkdown(p);
      await copyString(md, "Project brief copied!");
    } catch (err) {
      handleError(err);
    }
  };

  window.exportBriefJson = async function () {
    const p = S().activeProject;
    try {
      const payload = p?.id && !p.is_sample ? (await API().exportBrief(p.id)).json_brief : p;
      triggerDownload(`scopepilot-brief-${(p.id || "example").slice(0, 8)}.json`, JSON.stringify(payload, null, 2), "application/json");
      showToast("Exported JSON brief.", "teal");
    } catch (err) {
      handleError(err);
    }
  };

  window.lockProjectBaseline = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    try {
      await API().updateBrief(p.id, collectBriefEdits());
      const locked = await API().lockBaseline(p.id, "Approved Project Baseline");
      await refreshProjectsList();
      setActiveProject(locked);
      showToast("Baseline locked! You can now evaluate scope changes.", "emerald");
    } catch (err) {
      handleError(err);
    }
  };

  window.submitScopeChangeCheck = async function () {
    const p = S().activeProject;
    if (!p?.id || p.is_sample) return;
    const msg = (document.getElementById("creep-input")?.value || S().scopeCreepInput || "").trim();
    if (msg.length < 5) {
      showToast("Enter the client's message (at least 5 characters).", "rose");
      return;
    }
    S().scopeCreepInput = msg;
    S().busy.checkingCreep = true;
    R().renderStepView();
    try {
      const updated = await API().checkScopeChange(p.id, msg);
      setActiveProject(updated);
      showToast("Request compared against your locked baseline.", "teal");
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
      const msgs = {
        approved: "Change accepted and new baseline version locked!",
        clarification_requested: "Marked as needing client clarification. Baseline unchanged.",
        deferred: "Deferred to Phase 2. Baseline unchanged.",
        rejected: "Change rejected. Baseline unchanged.",
      };
      showToast(msgs[decision] || "Decision recorded.", decision === "approved" ? "emerald" : "slate");
    } catch (err) {
      handleError(err);
    }
  };

  window.copyScopeReply = async function (changeId) {
    const p = S().activeProject;
    const record = (p?.scope_changes || []).find((c) => c.id === changeId);
    if (!record?.suggested_reply) return;
    await copyString(record.suggested_reply, "Client reply copied!");
  };

  window.copyRevisedProposal = async function (changeId) {
    const p = S().activeProject;
    const record = (p?.scope_changes || []).find((c) => c.id === changeId);
    if (!record?.revised_proposal_text) return;
    await copyString(record.revised_proposal_text, "Revised proposal copied!");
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
      showToast("Could not copy automatically—please select and copy manually.", "rose");
    }
  }

  window.copyFromElement = function (elId, msg) {
    const el = document.getElementById(elId);
    if (el) copyString(el.value, msg);
  };

  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      toggleAuthModal(false);
      toggleProjectsModal(false);
      toggleSidebar(false);
    }
  });

  window.addEventListener("click", (event) => {
    const authModal = document.getElementById("auth-modal");
    const projectsModal = document.getElementById("projects-modal");
    if (event.target === authModal) toggleAuthModal(false);
    if (event.target === projectsModal) toggleProjectsModal(false);
  });

  window.addEventListener("DOMContentLoaded", initApp);
})();
