/**
 * ScopePilot UI Rendering Module
 * Light commercial SaaS design: white/soft-grey surfaces, deep navy typography,
 * teal primary accents, restrained slate-blue secondary tones, zero dark/neon clutter.
 */
(function () {
  const S = () => window.ScopePilotState;
  const esc = (v) => S().esc(v);
  const fmt = (amt, curr) => S().formatMoney(amt, curr);

  function renderAll() {
    renderHeaderStatus();
    renderSidebarStatus();
    renderGlobalErrorBanner();

    const state = S();
    const dashContainer = document.getElementById("dashboard-view-container");
    const workflowWrap = document.getElementById("workflow-workspace");
    const isWorkflow = state.activeView === "workflow";

    if (dashContainer) dashContainer.classList.toggle("hidden", isWorkflow);
    if (workflowWrap) workflowWrap.classList.toggle("hidden", !isWorkflow);

    if (isWorkflow) {
      renderStepper();
      renderDashboardStrip();
      renderStepView();
      renderFooterNav();
    } else if (dashContainer) {
      if (state.activeView === "projects") {
        dashContainer.innerHTML = renderProjectsPage();
      } else if (state.activeView === "settings") {
        dashContainer.innerHTML = renderSettingsPage();
      } else if (state.activeView === "help") {
        dashContainer.innerHTML = renderHelpPage();
      } else {
        dashContainer.innerHTML = renderHomeDashboard();
      }
    }
  }

  function renderGlobalErrorBanner() {
    const state = S();
    const el = document.getElementById("global-error-container");
    if (!el) return;
    if (!state.lastError) {
      el.innerHTML = "";
      return;
    }
    el.innerHTML = `
      <div role="alert" class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
        <span><strong>Action could not complete:</strong> ${esc(state.lastError)}</span>
        <button type="button" onclick="dismissErrorBanner()" class="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-800 font-semibold hover:bg-rose-100/50 cursor-pointer">Dismiss</button>
      </div>
    `;
  }

  function renderSidebarStatus() {
    const state = S();
    const sideCount = document.getElementById("sidebar-project-count");
    if (sideCount) {
      sideCount.textContent = String((state.projectsList || []).length);
    }

    let activeNavKey = state.activeView;
    if (state.activeView === "workflow") {
      if (state.currentStep === 1 && !state.activeProject?.id && !state.activeProject?.is_sample) {
        activeNavKey = "new";
      } else if (state.currentStep >= 2) {
        activeNavKey = "analysis";
      } else {
        activeNavKey = "projects";
      }
    }

    if (typeof document.querySelectorAll === "function") {
      document.querySelectorAll("[data-nav]").forEach((btn) => {
        const key = btn.getAttribute("data-nav");
        btn.classList.toggle("is-active", key === activeNavKey);
      });
    }

    const acct = document.getElementById("sidebar-account-card");
    if (!acct) return;
    if (state.user) {
      acct.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-semibold text-slate-900 truncate">${esc(state.user.name)}</div>
            <div class="text-[11px] text-slate-500 truncate">${state.user.is_demo ? "Isolated Demo Account" : esc(state.user.email)}</div>
          </div>
          <button type="button" onclick="toggleAuthModal(true)" class="px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 shrink-0 cursor-pointer">
            Account
          </button>
        </div>
      `;
    } else {
      acct.innerHTML = `
        <div class="space-y-2">
          <div class="text-[11px] text-slate-600 leading-snug">Sign in or launch the Judge Demo workspace to save evaluations.</div>
          <div class="flex items-center gap-1.5">
            ${state.systemStatus.demo_account_enabled ? `
              <button type="button" onclick="launchDemoAccount()" class="flex-1 h-8 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold text-[11px] transition cursor-pointer">
                Judge Demo
              </button>
            ` : ""}
            <button type="button" onclick="toggleAuthModal(true)" class="flex-1 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-[11px] transition cursor-pointer">
              Sign In
            </button>
          </div>
        </div>
      `;
    }
  }

  function renderHeaderStatus() {
    const state = S();
    const authBtn = document.getElementById("auth-header-btn");
    const demoBtn = document.getElementById("header-demo-btn");
    const countPill = document.getElementById("project-count-pill");
    const currSelect = document.getElementById("currency-select");
    const searchInput = document.getElementById("project-search-input");

    if (countPill) {
      countPill.textContent = String(state.projectsList.length || 0);
    }

    if (searchInput && searchInput.value !== (state.projectSearchQuery || "")) {
      searchInput.value = state.projectSearchQuery || "";
    }

    if (demoBtn) {
      const showQuickDemo = !state.user && Boolean(state.systemStatus.demo_account_enabled);
      demoBtn.classList.toggle("hidden", !showQuickDemo);
      demoBtn.classList.toggle("inline-flex", showQuickDemo);
    }

    if (authBtn) {
      if (state.user) {
        const firstName = esc(state.user.name.split(" ")[0]);
        authBtn.innerHTML = state.user.is_demo
          ? `<span>${firstName}</span><span class="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-200 text-[10px] font-semibold leading-none">Demo</span>`
          : `<span>${firstName}</span>`;
      } else {
        authBtn.textContent = "Sign In";
      }
    }

    const curr = (state.activeView === "workflow" ? state.activeProject?.currency : state.preferredCurrency) || state.activeProject?.currency || "INR";
    if (currSelect && currSelect.value !== curr) {
      currSelect.value = curr;
    }
  }

  function renderStepper() {
    const state = S();
    const container = document.getElementById("stepper-container");
    if (!container) return;

    container.innerHTML = state.STEPS_META.map((step) => {
      const isActive = step.num === state.currentStep;
      const isDone = step.num < state.currentStep;
      return `
        <button type="button" onclick="goToStep(${step.num})"
          ${isActive ? 'aria-current="step"' : ""}
          data-step-btn="${step.num}"
          class="shrink-0 xl:flex-1 min-w-fit text-left px-2.5 py-2 rounded-lg border transition flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            isActive
              ? "bg-teal-600 text-white border-teal-600 shadow-sm"
              : isDone
                ? "bg-emerald-50/75 text-slate-800 border-emerald-200 hover:bg-emerald-50 hover:border-emerald-300"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
          }">
          <span class="w-5 h-5 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 tabular-nums ${
            isActive
              ? "bg-white/20 text-white"
              : isDone
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-600"
          }">
            ${isDone ? "✓" : step.num}
          </span>
          <span class="text-xs font-semibold">${esc(step.shortTitle)}</span>
        </button>
      `;
    }).join("");

    const activeBtn = container.querySelector(`[data-step-btn="${state.currentStep}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
      activeBtn.scrollIntoView({ inline: "nearest", block: "nearest" });
    }
  }

  function renderDashboardStrip() {
    const state = S();
    const el = document.getElementById("dashboard-strip-container");
    if (!el) return;

    const p = state.activeProject;
    const f = S().getActiveFeasibility(p);
    const summary = S().getProjectDashboardSummary(p, f);
    const blocks = [];

    if (!state.user) {
      const creds = state.systemStatus.demo_credentials;
      blocks.push(`
        <div class="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-800">
          <div class="space-y-0.5 min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-600 text-white text-[10px] font-semibold uppercase tracking-wide">Evaluator Access</span>
              <strong class="text-slate-900">Isolated Demo Workspace</strong>
              <span class="text-slate-600">— Preloaded projects ready to test from intake to scope monitoring.</span>
            </div>
            ${creds ? `
              <div class="text-[11px] text-slate-600 font-mono">
                Demo Credentials — Email: <strong class="text-slate-900">${esc(creds.email)}</strong> | Password: <strong class="text-slate-900">${esc(creds.password)}</strong>
              </div>
            ` : ""}
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            ${state.systemStatus.demo_account_enabled ? `
              <button type="button" onclick="launchDemoAccount()" class="h-8 px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold transition cursor-pointer">
                1-Click Demo Login
              </button>
            ` : ""}
            <button type="button" onclick="toggleAuthModal(true)" class="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold transition cursor-pointer">
              Sign In / Register
            </button>
          </div>
        </div>
      `);
    }

    const toneBadge = {
      emerald: "bg-emerald-50 text-emerald-800 border-emerald-200",
      teal: "bg-teal-50 text-teal-800 border-teal-200",
      amber: "bg-amber-50 text-amber-800 border-amber-200",
      rose: "bg-rose-50 text-rose-800 border-rose-200",
      slate: "bg-slate-100 text-slate-700 border-slate-200",
    };

    const timelineBadge = {
      emerald: "text-emerald-700",
      amber: "text-amber-700",
      rose: "text-rose-700",
      slate: "text-slate-700",
    };

    const hasRequirements = (p.requirements || []).length > 0;
    const latestBaseline = p.baselines?.length ? p.baselines[p.baselines.length - 1] : null;
    const lockLabel = p.baseline_locked && latestBaseline ? `Brief Locked v${latestBaseline.version}` : summary.statusLabel;
    const budgetDiff = f.cost.budget_difference ?? 0;

    blocks.push(`
      <section aria-label="Selected project summary" class="sp-card px-4 sm:px-5 py-3.5 space-y-3">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <!-- Project Identity & Lock/Workspace Status -->
          <div class="space-y-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-sm sm:text-base font-bold text-slate-900 truncate max-w-full">
                ${esc(p.title || "New Project Evaluation")}
              </h2>
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${toneBadge[summary.statusTone]}">
                ${p.baseline_locked ? `<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>` : ""}
                ${esc(lockLabel)}
              </span>
              ${hasRequirements && f.scope_classification ? `<span class="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-semibold">${esc(f.scope_classification.label)}</span>` : ""}
              ${hasRequirements && f.estimate_confidence?.is_preliminary ? `<span class="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">Preliminary Estimate</span>` : ""}
              ${state.user?.is_demo ? `<span class="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600 text-[10px] font-semibold">Demo Workspace (Isolated)</span>` : ""}
              ${p.is_sample ? `<span class="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">Read-Only Sample</span>` : ""}
            </div>
            <p class="text-xs text-slate-500">
              ${p.client_name ? `Client: <span class="font-medium text-slate-700">${esc(p.client_name)}</span> • ` : ""}${esc(summary.pendingLabel)}
            </p>
          </div>

          <!-- Primary Recommended Action & New Project -->
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            ${p.is_sample ? `
              <button type="button" onclick="cloneActiveSample()" class="h-9 px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition cursor-pointer">
                Save a Copy to Edit
              </button>
            ` : `
              ${summary.nextStep !== state.currentStep ? `
                <button type="button" onclick="goToStep(${summary.nextStep})" class="h-9 px-3.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-semibold transition cursor-pointer">
                  Recommended: ${esc(summary.nextBtnLabel)} →
                </button>
              ` : `
                <span class="h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 text-xs font-medium inline-flex items-center">
                  On recommended step: ${esc(S().STEPS_META[state.currentStep - 1].shortTitle)}
                </span>
              `}
            `}
            <button type="button" onclick="startNewBlankProject()" class="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer">
              + New Project
            </button>
          </div>
        </div>

        <!-- Scannable Budget vs Cost & Timeline Strip -->
        <div class="grid sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-200/80">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Budget vs. Est. Cost</span>
            ${hasRequirements ? `
              <div class="font-mono text-slate-800 tabular-nums">
                <strong>${fmt(p.offered_budget, f.currency)}</strong>
                <span class="text-slate-400 mx-1">vs.</span>
                <span>${fmt(f.cost.min, f.currency)}–${fmt(f.cost.max, f.currency)}</span>
                <span class="ml-1.5 text-[11px] font-sans font-semibold ${budgetDiff >= 0 ? "text-emerald-700" : "text-rose-700"}">
                  (${budgetDiff >= 0 ? "Meets min" : `${fmt(budgetDiff, f.currency)}`})
                </span>
              </div>
            ` : `
              <div class="font-mono text-slate-800 tabular-nums">Offered: <strong>${fmt(p.offered_budget, f.currency)}</strong> <span class="text-slate-400 font-sans">(analyze to price)</span></div>
            `}
          </div>

          <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50/80 border border-slate-200/80">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Timeline Feasibility</span>
            ${hasRequirements ? `
              <div class="tabular-nums">
                <strong class="uppercase text-[11px] ${timelineBadge[f.timeline.tone] || timelineBadge.slate}">${esc(f.timeline.classification)}</strong>
                <span class="font-mono text-slate-700 ml-1.5">~${f.timeline.total_working_days}w / ~${f.timeline.realistic_calendar_days}c days</span>
                <span class="text-slate-400 ml-1">(vs. ${p.deadline_days}d)</span>
              </div>
            ` : `
              <div class="font-mono text-slate-800 tabular-nums">Requested: <strong>${p.deadline_days} calendar days</strong></div>
            `}
          </div>
        </div>
      </section>
    `);

    el.innerHTML = blocks.join("");
  }

  function renderFooterNav() {
    const state = S();
    const p = state.activeProject || {};
    const prevBtn = document.getElementById("prev-step-btn");
    const nextBtn = document.getElementById("next-step-btn");
    const nextLabel = document.getElementById("next-step-label");
    const completeBadge = document.getElementById("footer-complete-badge");
    const stepNumEl = document.getElementById("footer-step-num");
    if (!prevBtn || !nextBtn) return;

    prevBtn.disabled = state.currentStep === 1;
    if (stepNumEl) stepNumEl.textContent = String(state.currentStep);

    const onFinalStepLocked = state.currentStep === 8 && Boolean(p.baseline_locked) && !p.is_sample;
    nextBtn.classList.toggle("hidden", onFinalStepLocked);
    nextBtn.classList.toggle("inline-flex", !onFinalStepLocked);

    if (completeBadge) {
      completeBadge.classList.toggle("hidden", !onFinalStepLocked);
      completeBadge.classList.toggle("inline-flex", onFinalStepLocked);
      const latestBaseline = p.baselines?.length ? p.baselines[p.baselines.length - 1] : null;
      completeBadge.textContent = latestBaseline
        ? `✓ Baseline v${latestBaseline.version} Protected`
        : "✓ Scope Protected";
    }

    if (onFinalStepLocked) return;

    nextBtn.disabled = false;
    if (nextLabel) {
      if (state.currentStep < 8) {
        nextLabel.textContent = `Next: ${state.STEPS_META[state.currentStep].shortTitle}`;
      } else {
        nextLabel.textContent = p.is_sample ? "Save a Copy to Edit" : "Lock Brief in Step 7";
      }
    }
  }

  function stepHeader(stepNum) {
    const meta = S().STEPS_META[stepNum - 1];
    return `
      <div class="space-y-1">
        <div class="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-teal-700">
          <span>Step ${meta.num} of 8</span>
        </div>
        <h1 class="text-lg sm:text-xl font-bold tracking-tight text-slate-900">${esc(meta.shortTitle)}</h1>
        <p class="text-xs sm:text-sm text-slate-500 max-w-3xl">${esc(meta.subtitle)}</p>
      </div>
    `;
  }

  function renderStepView() {
    const state = S();
    const container = document.getElementById("step-view-container");
    if (!container) return;

    const p = state.activeProject;
    const f = S().getActiveFeasibility(p);

    switch (state.currentStep) {
      case 1: container.innerHTML = renderStep1(p, f); break;
      case 2: container.innerHTML = renderStep2(p); break;
      case 3: container.innerHTML = renderStep3(p, f); break;
      case 4: container.innerHTML = renderStep4(p); break;
      case 5: container.innerHTML = renderStep5(p, f); break;
      case 6: container.innerHTML = renderStep6(p, f); break;
      case 7: container.innerHTML = renderStep7(p, f); break;
      case 8: container.innerHTML = renderStep8(p); break;
    }
  }

  // ---------------------------------------------------------------------------
  // STEP 1: CLIENT PROJECT DETAILS
  // ---------------------------------------------------------------------------
  function renderStep1(p, f) {
    const state = S();
    const bench = f.benchmark || state.DEFAULT_BENCHMARKS[p.currency || "INR"];
    const isReadOnlySample = Boolean(p.is_sample);
    const devLoc = p.developer_location || state.inferDefaultDevLocation(p.currency || "INR");
    const cliLoc = p.client_location || devLoc;
    const mktSeg = p.market_segment || state.inferMarketSegment(devLoc, cliLoc);
    const pMode = p.pricing_mode || "multi_role_team";
    const marketObj = state.benchmarkCatalog?.markets?.[`${devLoc}_${mktSeg}`];
    const nativeCurrLabel = marketObj?.native_currency || (devLoc === "US" ? "USD" : devLoc === "GB" ? "GBP" : (mktSeg === "international" ? "USD" : "INR"));

    return `
      <div class="max-w-4xl mx-auto space-y-5">
        ${stepHeader(1)}

        <div class="sp-card p-5 sm:p-6 space-y-6">
          ${isReadOnlySample ? `
            <div class="p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <span>You are viewing a read-only example. Save an editable copy to your workspace or start a new project.</span>
              <button type="button" onclick="cloneActiveSample()" class="h-8 px-3 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer">
                Save a Copy to Edit
              </button>
            </div>
          ` : ""}

          <!-- Group 1: Client & Raw Brief -->
          <div class="space-y-4">
            <div class="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500">1. Client &amp; Request Context</h2>
              <span class="text-[11px] text-slate-400"><span class="text-rose-600">*</span> Required fields</span>
            </div>

            <div class="grid sm:grid-cols-2 gap-4">
              <div>
                <label for="intake-title" class="block text-xs font-semibold text-slate-700 mb-1.5">
                  Project Name <span class="text-rose-600">*</span>
                </label>
                <input id="intake-title" type="text" value="${esc(p.title)}" ${isReadOnlySample ? "disabled" : ""}
                  placeholder="e.g., UrbanWeave Online Store"
                  oninput="updateDraftField('title', this.value)"
                  class="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100 disabled:text-slate-600" />
              </div>
              <div>
                <label for="intake-client" class="block text-xs font-semibold text-slate-700 mb-1.5">
                  Client Name <span class="text-rose-600">*</span>
                </label>
                <input id="intake-client" type="text" value="${esc(p.client_name)}" ${isReadOnlySample ? "disabled" : ""}
                  placeholder="e.g., Aarav Sharma"
                  oninput="updateDraftField('client_name', this.value)"
                  class="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100 disabled:text-slate-600" />
              </div>
            </div>

            <div>
              <label for="intake-raw-text" class="block text-xs font-semibold text-slate-700 mb-1.5">
                Client Request or Brief <span class="text-rose-600">*</span>
              </label>
              <textarea id="intake-raw-text" rows="6" ${isReadOnlySample ? "disabled" : ""}
                placeholder="Paste the email, WhatsApp message, or project notes from your client..."
                oninput="updateDraftField('raw_text', this.value)"
                class="w-full p-3.5 rounded-lg border border-slate-300 text-sm text-slate-900 leading-relaxed bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100 disabled:text-slate-600">${esc(p.raw_text)}</textarea>
              <p class="text-[11px] text-slate-500 mt-1.5">ScopePilot extracts requirements backed by exact client quotes, flags ambiguities, and detects contradictions.</p>
            </div>
          </div>

          <!-- Group 2: Commercial & Capacity Terms -->
          <div class="space-y-4">
            <div class="border-b border-slate-100 pb-2">
              <h2 class="text-xs font-bold uppercase tracking-wider text-slate-500">2. Budget, Deadline &amp; Rate Tier</h2>
            </div>

            <div class="grid sm:grid-cols-3 gap-4">
              <div>
                <label for="intake-budget" class="block text-xs font-semibold text-slate-700 mb-1.5">
                  Client Budget (${esc(f.currency_symbol)}) <span class="text-rose-600">*</span>
                </label>
                <input id="intake-budget" type="number" min="0" value="${esc(p.offered_budget)}" ${isReadOnlySample ? "disabled" : ""}
                  oninput="updateDraftField('offered_budget', Math.max(0, Number(this.value)))"
                  class="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
              </div>
              <div>
                <label for="intake-deadline" class="block text-xs font-semibold text-slate-700 mb-1.5">
                  Target Deadline (Calendar Days) <span class="text-rose-600">*</span>
                </label>
                <input id="intake-deadline" type="number" min="1" max="730" value="${esc(p.deadline_days)}" ${isReadOnlySample ? "disabled" : ""}
                  oninput="updateDraftField('deadline_days', Math.max(1, parseInt(this.value || '1', 10)))"
                  class="w-full h-10 px-3.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
              </div>
              <div>
                <label for="intake-tier" class="block text-xs font-semibold text-slate-700 mb-1.5">Experience Level</label>
                <select id="intake-tier" ${isReadOnlySample ? "disabled" : ""}
                  onchange="updateDraftField('experience_tier', this.value)"
                  class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">
                  <option value="junior" ${p.experience_tier === "junior" ? "selected" : ""}>Junior (${fmt(bench?.tiers?.junior?.rate || 0, p.currency)}/hr)</option>
                  <option value="mid" ${p.experience_tier === "mid" ? "selected" : ""}>Mid-Level (${fmt(bench?.tiers?.mid?.rate || 0, p.currency)}/hr)</option>
                  <option value="senior" ${p.experience_tier === "senior" ? "selected" : ""}>Senior (${fmt(bench?.tiers?.senior?.rate || 0, p.currency)}/hr)</option>
                </select>
              </div>
            </div>

            <div class="grid sm:grid-cols-3 gap-4 pt-1">
              <div>
                <label for="intake-dev-loc" class="block text-xs font-semibold text-slate-700 mb-1.5">Developer Market</label>
                <select id="intake-dev-loc" ${isReadOnlySample ? "disabled" : ""}
                  onchange="updateDraftField('developer_location', this.value)"
                  class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">
                  ${Object.entries(S().DEVELOPER_LOCATIONS).map(([k, lbl]) => `
                    <option value="${k}" ${devLoc === k ? "selected" : ""}>${esc(lbl)}</option>
                  `).join("")}
                </select>
              </div>
              <div>
                <label for="intake-client-loc" class="block text-xs font-semibold text-slate-700 mb-1.5">Client Location</label>
                <select id="intake-client-loc" ${isReadOnlySample ? "disabled" : ""}
                  onchange="updateDraftField('client_location', this.value)"
                  class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">
                  ${Object.entries(S().CLIENT_LOCATIONS).map(([k, lbl]) => `
                    <option value="${k}" ${cliLoc === k ? "selected" : ""}>${esc(lbl)}</option>
                  `).join("")}
                </select>
              </div>
              <div>
                <label for="intake-pricing-mode" class="block text-xs font-semibold text-slate-700 mb-1.5">Pricing Mode</label>
                <select id="intake-pricing-mode" ${isReadOnlySample ? "disabled" : ""}
                  onchange="updateDraftField('pricing_mode', this.value)"
                  class="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">
                  ${Object.entries(S().PRICING_MODES).map(([k, lbl]) => `
                    <option value="${k}" ${pMode === k ? "selected" : ""}>${esc(lbl)}</option>
                  `).join("")}
                </select>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
              <span class="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 font-semibold">
                Segment: ${esc(S().MARKET_SEGMENTS[mktSeg] || mktSeg)}
              </span>
              <span>
                Native: <strong>${esc(nativeCurrLabel)}</strong>
                (${fmt(bench?.tiers?.[p.experience_tier || "mid"]?.rate || 0, p.currency)}/hr base in billing currency <strong>${esc(p.currency || "INR")}</strong>${nativeCurrLabel !== (p.currency || "INR") ? " via static FX 2026-12-19" : ""}).
              </span>
            </div>

            <div>
              <button type="button" onclick="toggleAdvancedIntake()"
                class="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 cursor-pointer">
                <span>${state.showAdvancedIntake ? "− Hide optional delivery settings" : "+ Optional settings (category, daily hours, custom hourly rate, revision rounds)"}</span>
              </button>
              ${state.showAdvancedIntake ? `
                <div class="mt-3 p-4 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label for="intake-category" class="block text-xs font-semibold text-slate-700 mb-1.5">Project Category</label>
                    <select id="intake-category" ${isReadOnlySample ? "disabled" : ""}
                      onchange="updateDraftField('project_category', this.value)"
                      class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-100">
                      ${Object.entries(S().PROJECT_CATEGORIES).map(([k, lbl]) => `
                        <option value="${k}" ${(p.project_category || "web_app") === k ? "selected" : ""}>${esc(lbl)}</option>
                      `).join("")}
                    </select>
                  </div>
                  <div>
                    <label for="intake-context" class="block text-xs font-semibold text-slate-700 mb-1.5">Project Notes (optional)</label>
                    <input id="intake-context" type="text" value="${esc(p.project_context)}" ${isReadOnlySample ? "disabled" : ""}
                      placeholder="e.g., D2C Storefront"
                      oninput="updateDraftField('project_context', this.value)"
                      class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-100" />
                  </div>
                  <div>
                    <label for="intake-hours-day" class="block text-xs font-semibold text-slate-700 mb-1.5">Available Hours / Day</label>
                    <input id="intake-hours-day" type="number" min="1" max="16" step="0.5" value="${esc(p.available_hours_per_day)}" ${isReadOnlySample ? "disabled" : ""}
                      oninput="updateDraftField('available_hours_per_day', Math.max(1, Math.min(16, Number(this.value || 6.5))))"
                      class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono bg-white disabled:bg-slate-100" />
                  </div>
                  <div>
                    <label for="intake-custom-rate" class="block text-xs font-semibold text-slate-700 mb-1.5">Custom Rate (${esc(f.currency_symbol)}/hr, optional)</label>
                    <input id="intake-custom-rate" type="number" min="1" placeholder="Use level default" value="${p.custom_hourly_rate ?? ""}" ${isReadOnlySample ? "disabled" : ""}
                      oninput="updateDraftField('custom_hourly_rate', this.value ? Math.max(1, Number(this.value)) : null)"
                      class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono bg-white disabled:bg-slate-100" />
                  </div>
                  <div>
                    <label for="intake-rev-limit" class="block text-xs font-semibold text-slate-700 mb-1.5">Included Revision Rounds</label>
                    <input id="intake-rev-limit" type="number" min="0" max="10" value="${esc(p.revision_limit ?? 2)}" ${isReadOnlySample ? "disabled" : ""}
                      oninput="updateDraftField('revision_limit', Math.max(0, parseInt(this.value || '2', 10)))"
                      class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono bg-white disabled:bg-slate-100" />
                  </div>
                  <div>
                    <label for="intake-market-segment" class="block text-xs font-semibold text-slate-700 mb-1.5">Market Segment Override</label>
                    <select id="intake-market-segment" ${isReadOnlySample ? "disabled" : ""}
                      onchange="updateDraftField('market_segment', this.value)"
                      class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-100">
                      <option value="domestic" ${mktSeg === "domestic" ? "selected" : ""}>Domestic Market</option>
                      <option value="international" ${mktSeg === "international" ? "selected" : ""}>International / Cross-Border</option>
                    </select>
                  </div>
                </div>
              ` : ""}
            </div>
          </div>

          <div class="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
            ${!isReadOnlySample ? `
              <button type="button" onclick="saveProjectOnly()" ${state.busy.saving ? "disabled" : ""}
                class="h-10 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50">
                ${state.busy.saving ? "Saving..." : "Save Draft"}
              </button>
              <button type="button" onclick="saveAndAnalyzeProject()" ${state.busy.analyzing ? "disabled" : ""}
                class="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-60">
                ${state.busy.analyzing
                  ? `<svg class="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg><span>Analyzing your project requirements...</span>`
                  : `<span>Analyze Requirements →</span>`
                }
              </button>
            ` : `
              <button type="button" onclick="goToStep(2)" class="h-10 px-5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold cursor-pointer">
                View Extracted Requirements →
              </button>
            `}
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 2: EVIDENCE-GROUNDED REQUIREMENTS, CONTRADICTIONS & DEPENDENCIES
  // ---------------------------------------------------------------------------
  function renderStep2(p) {
    const state = S();
    const reqs = p.requirements || [];
    const constraints = p.constraints || [];
    const contradictions = p.contradictions || [];

    const confirmedCount = reqs.filter((r) => r.status === "confirmed").length;
    const unclearCount = reqs.filter((r) => r.status === "unclear").length;
    const missingCount = reqs.filter((r) => r.status === "missing").length;

    const strengthLabel = {
      strong: { text: "Strong evidence", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
      moderate: { text: "Needs detail", cls: "bg-amber-50 text-amber-800 border-amber-200" },
      weak: { text: "Weak evidence", cls: "bg-amber-50 text-amber-800 border-amber-200" },
      none: { text: "Not in brief", cls: "bg-rose-50 text-rose-800 border-rose-200" },
    };

    const categoryLabels = {
      functional: "Functional",
      non_functional: "Non-Functional",
      feature: "Feature",
      subfeature: "Subfeature",
      deliverable: "Deliverable",
      constraint: "Constraint",
      integration: "Integration",
      dependency: "Dependency",
    };

    return `
      <div class="space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          ${stepHeader(2)}
          <div class="flex flex-wrap items-center gap-2">
            ${reqs.length > 0 ? `
              <div class="hidden sm:flex items-center gap-1.5 text-xs bg-white border border-slate-200 rounded-lg px-3 h-9">
                <span class="font-semibold text-emerald-700">${confirmedCount} Confirmed</span>
                <span class="text-slate-300">•</span>
                <span class="font-semibold text-amber-700">${unclearCount} Unclear</span>
                <span class="text-slate-300">•</span>
                <span class="font-semibold text-rose-700">${missingCount} Missing</span>
              </div>
            ` : ""}
            ${!p.is_sample && p.id ? `
              <button type="button" onclick="reRunAnalysis()" ${state.busy.analyzing ? "disabled" : ""}
                class="h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50">
                ${state.busy.analyzing ? "Analyzing your project requirements..." : "Re-analyze Client Message"}
              </button>
            ` : ""}
          </div>
        </div>

        ${contradictions.length > 0 ? `
          <div class="bg-rose-50/70 border border-rose-200 rounded-xl p-4 sm:p-5 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-2 h-2 rounded-full bg-rose-600" aria-hidden="true"></span>
                <h2 class="text-xs font-bold uppercase tracking-wide text-rose-900">Contradictions &amp; Scope Conflicts (${contradictions.length})</h2>
              </div>
            </div>
            <div class="grid md:grid-cols-2 gap-3">
              ${contradictions.map((c) => `
                <div class="bg-white rounded-lg border border-rose-200 p-3.5 space-y-2 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <strong class="text-slate-900">${esc(c.title)}</strong>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${c.severity === "high" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}">${esc(c.severity || "medium")}</span>
                  </div>
                  <p class="text-slate-600 leading-relaxed">${esc(c.description)}</p>
                  ${(c.quote_a || c.quote_b) ? `
                    <div class="text-[11px] font-mono text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200 space-y-1">
                      ${c.quote_a ? `<div><span class="text-slate-400">Quote A:</span> "${esc(c.quote_a)}"</div>` : ""}
                      ${c.quote_b ? `<div><span class="text-slate-400">Quote B:</span> "${esc(c.quote_b)}"</div>` : ""}
                    </div>
                  ` : ""}
                  ${c.clarification_question ? `<div class="text-teal-800 font-medium pt-0.5">Recommended question: ${esc(c.clarification_question)}</div>` : ""}
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}

        <div class="grid lg:grid-cols-12 gap-5 items-start">
          <!-- Source Brief & Detected Constraints -->
          <div class="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
            <div class="sp-card p-4 space-y-2.5">
              <div class="flex items-center justify-between">
                <h2 class="text-xs font-bold uppercase tracking-wider text-slate-700">Original Client Brief</h2>
                <span class="text-[11px] text-slate-400">Source of truth</span>
              </div>
              <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">${esc(p.raw_text || "No client message entered yet.")}</div>
            </div>

            ${constraints.length > 0 ? `
              <div class="sp-card p-4 space-y-2.5">
                <h2 class="text-xs font-bold uppercase tracking-wider text-slate-700">Constraints &amp; Deadlines (${constraints.length})</h2>
                <ul class="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                  ${constraints.map((c) => `<li>${esc(c)}</li>`).join("")}
                </ul>
              </div>
            ` : ""}
          </div>

          <!-- Evidence-Grounded Requirements -->
          <div class="lg:col-span-8 space-y-3">
            ${reqs.length === 0 ? `
              <div class="sp-card p-8 text-center space-y-3">
                <div class="text-sm font-bold text-slate-900">No requirements extracted yet</div>
                <p class="text-xs text-slate-500">Return to Project Details and click "Analyze Requirements".</p>
                <button type="button" onclick="goToStep(1)" class="h-9 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer">Go to Project Details</button>
              </div>
            ` : reqs.map((req, idx) => {
              const stBadge = req.status === "confirmed"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : req.status === "missing"
                  ? "bg-rose-50 text-rose-800 border-rose-200"
                  : "bg-amber-50 text-amber-800 border-amber-200";
              const statusLabel = req.status === "confirmed" ? "Confirmed" : req.status === "missing" ? "Missing" : "Unclear";
              const ev = strengthLabel[req.evidence_strength || "moderate"] || strengthLabel.moderate;
              const isExpanded = state.expandedReqIds.has(req.id);
              const bd = req.effort_breakdown || {};
              const deps = req.dependencies || [];
              const hist = req.history || [];

              return `
                <article class="sp-card p-4 sm:p-5 space-y-3">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">${esc(req.req_code || `REQ-${idx + 1}`)}</span>
                      <h3 class="font-semibold text-sm text-slate-900">${esc(req.title)}</h3>
                      <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${stBadge}">${statusLabel}</span>
                      <span class="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">${esc(categoryLabels[req.category] || req.category || "Feature")}</span>
                      <span class="text-[10px] font-medium px-2 py-0.5 rounded-full border ${ev.cls}">${ev.text}</span>
                    </div>
                    <span class="font-mono text-xs text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                      ${req.base_hours}h build + ${req.dep_buffer}h setup
                    </span>
                  </div>

                  <!-- Prominent Verified Quotation Callout -->
                  <div class="rounded-lg border ${req.quote_verified ? "border-teal-200 bg-teal-50/40" : "border-slate-200 bg-slate-50"} px-3.5 py-2.5 text-xs space-y-1">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Supporting Source Quote</span>
                      ${req.quote_verified
                        ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800 text-[10px] font-semibold">✓ Exact Quote Verified</span>`
                        : (req.status === "missing"
                            ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-semibold">Omitted from brief</span>`
                            : `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">Needs direct quote</span>`)
                      }
                    </div>
                    <blockquote class="text-slate-800 italic leading-relaxed">“${esc(req.quote)}”</blockquote>
                  </div>

                  ${req.client_answer ? `
                    <div class="text-xs bg-emerald-50/70 border border-emerald-200 rounded-lg px-3.5 py-2 text-emerald-950">
                      <strong class="font-semibold">Recorded Client Clarification:</strong> ${esc(req.client_answer)}
                    </div>
                  ` : ""}

                  ${deps.length > 0 ? `
                    <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                      <span class="font-semibold text-slate-700">Dependencies:</span>
                      ${deps.map((d) => `<span class="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-medium">${esc(d)}</span>`).join("")}
                    </div>
                  ` : ""}

                  <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <span class="text-xs text-slate-500">${esc(req.dependency_note)}</span>
                    <button type="button" onclick="toggleReqDetails('${esc(req.id)}')"
                      aria-expanded="${isExpanded ? "true" : "false"}"
                      class="text-xs font-semibold text-teal-700 hover:text-teal-800 shrink-0 cursor-pointer">
                      ${isExpanded ? "Hide evidence &amp; history ▲" : "Inspect evidence &amp; effort breakdown ▼"}
                    </button>
                  </div>

                  ${isExpanded ? `
                    <div class="space-y-3 text-xs bg-slate-50 border border-slate-200 p-3.5 rounded-lg">
                      ${req.description ? `<div><strong class="text-slate-800">Details:</strong> <span class="text-slate-700">${esc(req.description)}</span></div>` : ""}
                      <div class="flex flex-wrap gap-x-4 gap-y-1 text-slate-600">
                        <span><strong>Complexity:</strong> <span class="capitalize">${esc(String(req.complexity || "medium").replace("_", " "))}</span></span>
                        <span><strong>Evidence confidence:</strong> ${Math.round((req.confidence || 0.6) * 100)}%</span>
                        ${req.clarification_question ? `<span><strong>Clarification needed:</strong> ${esc(req.clarification_question)}</span>` : ""}
                      </div>
                      ${Object.keys(bd).length > 0 ? `
                        <div class="space-y-1">
                          <div class="text-[11px] font-semibold text-slate-600">Effort Layer Breakdown</div>
                          <div class="grid grid-cols-3 sm:grid-cols-6 gap-2">
                            ${Object.entries(bd).map(([k, v]) => `
                              <div class="bg-white border border-slate-200 rounded-md p-1.5 text-center">
                                <div class="text-[10px] text-slate-500 capitalize">${esc(k)}</div>
                                <div class="font-mono font-semibold text-slate-900">${v}h</div>
                              </div>
                            `).join("")}
                          </div>
                        </div>
                      ` : ""}
                      ${hist.length > 0 ? `
                        <div class="space-y-1.5">
                          <div class="text-[11px] font-semibold text-slate-700">Evidence &amp; Status History</div>
                          ${hist.map((h) => `
                            <div class="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
                              <strong class="capitalize text-slate-800">${esc(String(h.event || "update").replace("_", " "))}</strong>:
                              ${h.previous_status ? `${esc(h.previous_status)} → ${esc(h.new_status)}` : esc(h.status || "")}
                              ${h.evidence ? ` — "${esc(h.evidence)}"` : ""}
                            </div>
                          `).join("")}
                        </div>
                      ` : ""}
                    </div>
                  ` : ""}
                </article>
              `;
            }).join("")}
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 3: REVIEW UNCLEAR & MISSING INFORMATION
  // ---------------------------------------------------------------------------
  function renderStep3(p, f) {
    const reqs = p.requirements || [];
    const readOnly = Boolean(p.is_sample || !p.id);
    const statusBadge = {
      confirmed: { label: "Confirmed", cls: "bg-emerald-50 text-emerald-800 border-emerald-300" },
      unclear: { label: "Unclear", cls: "bg-amber-50 text-amber-800 border-amber-300" },
      missing: { label: "Missing", cls: "bg-rose-50 text-rose-800 border-rose-300" },
    };

    return `
      <div class="space-y-5">
        ${stepHeader(3)}

        <div class="grid grid-cols-3 gap-3">
          <div class="sp-card p-3.5 sm:p-4 flex items-center justify-between">
            <div>
              <div class="text-xs font-semibold text-emerald-800">Confirmed</div>
              <div class="text-[11px] text-slate-500 hidden sm:block">Explicitly stated in brief</div>
            </div>
            <span class="text-lg sm:text-xl font-bold font-mono text-emerald-700">${f.counts.confirmed}</span>
          </div>
          <div class="sp-card p-3.5 sm:p-4 flex items-center justify-between">
            <div>
              <div class="text-xs font-semibold text-amber-800">Unclear</div>
              <div class="text-[11px] text-slate-500 hidden sm:block">Needs more detail</div>
            </div>
            <span class="text-lg sm:text-xl font-bold font-mono text-amber-700">${f.counts.unclear}</span>
          </div>
          <div class="sp-card p-3.5 sm:p-4 flex items-center justify-between">
            <div>
              <div class="text-xs font-semibold text-rose-800">Missing</div>
              <div class="text-[11px] text-slate-500 hidden sm:block">Required but omitted</div>
            </div>
            <span class="text-lg sm:text-xl font-bold font-mono text-rose-700">${f.counts.missing}</span>
          </div>
        </div>

        <div class="sp-card overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <span class="text-xs text-slate-600">Click any status pill to reclassify, tune complexity or build hours, or add missed items below.</span>
            ${readOnly ? `<span class="text-xs font-semibold text-amber-800">${p.is_sample ? "Save a copy to edit" : "Save project in Step 1 to edit"}</span>` : ""}
          </div>

          <div class="divide-y divide-slate-200">
            ${reqs.length === 0 ? `
              <div class="p-8 text-center text-xs text-slate-500">No items to review yet. Analyze a client request in Step 1 first.</div>
            ` : reqs.map((req) => {
              const st = statusBadge[req.status] || statusBadge.unclear;
              return `
                <div class="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/50 transition">
                  <div class="space-y-1 flex-1 min-w-0">
                    <div class="flex flex-wrap items-center gap-2">
                      <button type="button" ${readOnly ? "disabled" : ""} onclick="cycleRequirementStatus('${esc(req.id)}')"
                        title="Click to cycle status"
                        class="px-2.5 py-0.5 rounded-full border text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${st.cls}">
                        ${st.label} ↻
                      </button>
                      <span class="text-[11px] font-mono text-slate-400">${esc(req.req_code || "")}</span>
                      <span class="font-semibold text-sm text-slate-900">${esc(req.title)}</span>
                    </div>
                    <p class="text-xs text-slate-500">${esc(req.dependency_note)}</p>
                  </div>

                  <div class="flex flex-wrap items-center gap-2 shrink-0">
                    <select ${readOnly ? "disabled" : ""} onchange="updateRequirementComplexity('${esc(req.id)}', this.value)"
                      aria-label="Complexity for ${esc(req.title)}" class="h-8 px-2.5 rounded-lg border border-slate-300 text-xs bg-white disabled:opacity-60">
                      <option value="low" ${req.complexity === "low" ? "selected" : ""}>Low</option>
                      <option value="medium" ${(req.complexity || "medium") === "medium" ? "selected" : ""}>Medium</option>
                      <option value="high" ${req.complexity === "high" ? "selected" : ""}>High</option>
                      <option value="very_high" ${req.complexity === "very_high" ? "selected" : ""}>Very High</option>
                    </select>
                    <div class="inline-flex items-center h-8 border border-slate-300 rounded-lg bg-white overflow-hidden">
                      <button type="button" ${readOnly ? "disabled" : ""} aria-label="Decrease build hours" onclick="adjustRequirementHours('${esc(req.id)}', -2)" class="h-full px-2.5 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">−</button>
                      <span class="px-2 text-xs font-mono text-slate-900">${req.base_hours}h build</span>
                      <button type="button" ${readOnly ? "disabled" : ""} aria-label="Increase build hours" onclick="adjustRequirementHours('${esc(req.id)}', 2)" class="h-full px-2.5 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">+</button>
                    </div>
                    <div class="inline-flex items-center h-8 border border-slate-300 rounded-lg bg-white overflow-hidden">
                      <button type="button" ${readOnly ? "disabled" : ""} aria-label="Decrease setup hours" onclick="adjustRequirementBuffer('${esc(req.id)}', -1)" class="h-full px-2 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">−</button>
                      <span class="px-2 text-xs font-mono text-slate-600">+${req.dep_buffer}h setup</span>
                      <button type="button" ${readOnly ? "disabled" : ""} aria-label="Increase setup hours" onclick="adjustRequirementBuffer('${esc(req.id)}', 1)" class="h-full px-2 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">+</button>
                    </div>
                    ${!readOnly ? `
                      <button type="button" onclick="removeRequirement('${esc(req.id)}')" aria-label="Remove ${esc(req.title)}"
                        class="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 transition cursor-pointer">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                      </button>
                    ` : ""}
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          ${!readOnly ? `
            <div class="p-4 sm:px-5 bg-slate-50 border-t border-slate-200 space-y-2.5">
              <div class="text-xs font-semibold text-slate-800">Add a missed requirement</div>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                <input id="new-req-title" type="text" placeholder="Requirement or deliverable name"
                  class="lg:col-span-4 h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                <input id="new-req-dep" type="text" placeholder="Dependency or notes (optional)"
                  class="lg:col-span-3 h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                <select id="new-req-complexity" aria-label="New requirement complexity"
                  class="lg:col-span-2 h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-white">
                  <option value="low">Low</option>
                  <option value="medium" selected>Medium</option>
                  <option value="high">High</option>
                  <option value="very_high">Very High</option>
                </select>
                <div class="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
                  <input id="new-req-hours" type="number" value="8" min="1" max="300" aria-label="Estimated hours"
                    class="w-20 h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono bg-white" />
                  <select id="new-req-status" aria-label="New requirement status"
                    class="flex-1 h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-white">
                    <option value="confirmed">Confirmed</option>
                    <option value="unclear">Unclear</option>
                    <option value="missing">Missing</option>
                  </select>
                  <button type="button" onclick="submitNewRequirement()"
                    class="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shrink-0">
                    Add
                  </button>
                </div>
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 4: INTELLIGENT CLARIFICATION INTERVIEW
  // ---------------------------------------------------------------------------
  function renderStep4(p) {
    const reqs = p.requirements || [];
    const unresolved = reqs.filter((r) => r.status === "unclear" || r.status === "missing");
    const answered = reqs.filter((r) => r.client_answer);
    const contradictions = p.contradictions || [];
    const readOnly = Boolean(p.is_sample || !p.id);

    const priorityRank = { high: 0, medium: 1, low: 2 };
    const sortedUnresolved = [...unresolved].sort(
      (a, b) => (priorityRank[a.clarification_priority] ?? 1) - (priorityRank[b.clarification_priority] ?? 1)
    );

    const questionLines = [
      ...contradictions.filter((c) => c.clarification_question).map((c) => `[Conflict: ${c.title}] ${c.clarification_question}`),
      ...sortedUnresolved.map((r) => `${r.title}: ${r.clarification_question}`),
    ];

    const firstName = (p.client_name || "there").split(" ")[0];
    const clientMsg = `Hi ${firstName},\n\nThanks for sharing the details for ${p.title || "your project"}. Before I finalize the timeline and quotation, could you clarify ${questionLines.length || "these"} quick points?\n\n` +
      (questionLines.length > 0
        ? questionLines.map((q, i) => `${i + 1}. ${q}`).join("\n")
        : "Everything is confirmed! I am ready to send the final project brief.") +
      `\n\nOnce confirmed, I'll share the finalized deliverables list and delivery schedule.`;

    return `
      <div class="space-y-5">
        ${stepHeader(4)}

        <div class="grid lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 space-y-4">
            ${sortedUnresolved.length > 0 ? sortedUnresolved.map((r, idx) => {
              const prioCls = r.clarification_priority === "high"
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : r.clarification_priority === "low"
                  ? "bg-slate-100 text-slate-600 border-slate-200"
                  : "bg-amber-50 text-amber-800 border-amber-200";
              return `
                <div class="sp-card p-4 sm:p-5 space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-sm font-semibold text-slate-900">
                      <span class="font-mono text-xs text-slate-400 mr-1">${idx + 1}. ${esc(r.req_code || "")}</span>
                      ${esc(r.title)}
                    </span>
                    <span class="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${prioCls}">
                      ${r.clarification_priority === "high" ? "High impact" : r.clarification_priority === "low" ? "Low impact" : "Medium impact"}
                    </span>
                  </div>

                  <p class="text-xs sm:text-sm text-slate-800 font-medium">${esc(r.clarification_question)}</p>
                  <div class="text-[11px] text-slate-500 bg-slate-50 px-3 py-1.5 rounded-md border border-slate-200/80">
                    Original quote: <span class="italic">“${esc(r.quote)}”</span>
                  </div>

                  ${!readOnly ? `
                    <div class="pt-2 border-t border-slate-100 space-y-2.5">
                      <label for="answer-input-${esc(r.id)}" class="sr-only">Client reply for ${esc(r.title)}</label>
                      <textarea id="answer-input-${esc(r.id)}" rows="2" placeholder="Paste or type your client's reply here..."
                        class="w-full p-3 rounded-lg border border-slate-300 bg-slate-50/40 focus:bg-white text-xs focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(r.client_answer || "")}</textarea>
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-2">
                          <select id="answer-status-${esc(r.id)}" aria-label="Status after answer" class="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs">
                            <option value="confirmed">Mark as Confirmed</option>
                            <option value="unclear">Still Unclear</option>
                          </select>
                          <label class="flex items-center gap-1.5 text-xs text-slate-600">
                            <span>Hours:</span>
                            <input id="answer-hours-${esc(r.id)}" type="number" min="1" max="300" value="${esc(r.base_hours)}"
                              class="w-16 h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-xs" />
                          </label>
                        </div>
                        <button type="button" onclick="submitClarificationAnswer('${esc(r.id)}')"
                          class="h-9 px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition cursor-pointer">
                          Save Answer &amp; Recalculate
                        </button>
                      </div>
                    </div>
                  ` : `
                    <div class="text-xs text-amber-800 font-medium">Save a copy of this example to record client answers.</div>
                  `}
                </div>
              `;
            }).join("") : `
              <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center space-y-1.5">
                <div class="text-sm font-bold text-emerald-900">All clarification questions resolved</div>
                <p class="text-xs text-emerald-800">Every requirement is confirmed and your pricing &amp; timeline estimates reflect the latest answers.</p>
              </div>
            `}

            ${answered.length > 0 ? `
              <div class="sp-card p-4 sm:p-5 space-y-3">
                <div class="text-xs font-bold uppercase tracking-wider text-slate-700">Recorded Client Replies &amp; Preserved Evidence (${answered.length})</div>
                <div class="space-y-2.5">
                  ${answered.map((r) => `
                    <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
                      <div class="flex items-center justify-between gap-2">
                        <strong class="text-slate-900">${esc(r.req_code || "")} ${esc(r.title)}</strong>
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 uppercase">${esc(r.status)}</span>
                      </div>
                      <div class="text-slate-500">Original quote: <span class="italic">“${esc(r.quote)}”</span></div>
                      <div class="text-teal-900 bg-white px-2.5 py-1.5 rounded border border-teal-200/70"><strong>Client Reply:</strong> ${esc(r.client_answer)}</div>
                    </div>
                  `).join("")}
                </div>
              </div>
            ` : ""}
          </div>

          <div class="lg:col-span-5 sp-card p-4 sm:p-5 space-y-3 lg:sticky lg:top-20">
            <div class="flex items-center justify-between gap-2">
              <h2 class="text-xs font-bold uppercase tracking-wider text-slate-800">Message Ready to Send</h2>
              <button type="button" onclick="copyFromElement('client-msg-preview', 'Message copied!')"
                class="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer">
                Copy Message
              </button>
            </div>
            <label for="client-msg-preview" class="sr-only">Client clarification email or message preview</label>
            <textarea id="client-msg-preview" rows="13"
              class="w-full p-3 rounded-lg border border-slate-300 bg-slate-50/70 text-xs leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(clientMsg)}</textarea>
            <p class="text-[11px] text-slate-500">Send via email or chat, then save your client's replies on the left to automatically update status and cost estimates.</p>
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 5: PRICING INTELLIGENCE, TIMELINE FEASIBILITY & EXPLAINABILITY
  // ---------------------------------------------------------------------------
  function renderStep5(p, f) {
    const toneBox = {
      emerald: "bg-emerald-50/70 border-emerald-200 text-emerald-950",
      amber: "bg-amber-50/70 border-amber-200 text-amber-950",
      rose: "bg-rose-50/70 border-rose-200 text-rose-950",
      slate: "bg-slate-50 border-slate-200 text-slate-900",
    };
    const tonePill = {
      emerald: "bg-emerald-600 text-white",
      amber: "bg-amber-600 text-white",
      rose: "bg-rose-600 text-white",
      slate: "bg-slate-700 text-white",
    };

    const readOnly = Boolean(p.is_sample || !p.id);
    const contribs = f.feature_contributions || [];
    const roleRows = f.role_breakdown || [];
    const thirdParty = f.third_party_services || [];
    const scopeCls = f.scope_classification || { tier: "basic_mvp", label: "Basic MVP", reason: "", signals: [] };
    const estConf = f.estimate_confidence || { level: "Medium", is_preliminary: false, reason: "" };
    const featGroups = f.feature_groups || { confirmed: [], assumed: [], excluded: [] };
    const exp = f.explanation || {};
    const costBd = f.cost.breakdown || {};
    const diff = f.cost.budget_difference ?? 0;

    return `
      <div class="space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          ${stepHeader(5)}
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 font-semibold text-slate-800">
              Scope Tier: ${esc(scopeCls.label)}
            </span>
            <span class="px-2.5 py-1 rounded-full border font-semibold ${estConf.level === "High" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : estConf.level === "Medium" ? "bg-teal-50 border-teal-200 text-teal-800" : "bg-amber-50 border-amber-200 text-amber-800"}">
              Confidence: ${esc(estConf.level)}${estConf.is_preliminary ? " (Preliminary)" : ""}
            </span>
          </div>
        </div>

        ${estConf.is_preliminary ? `
          <div class="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <div>
              <strong class="font-semibold">Preliminary Estimate — Clarification Recommended:</strong>
              ${esc(estConf.reason)}
            </div>
            <button type="button" onclick="goToStep(4)" class="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0 cursor-pointer">
              Clarify with Client →
            </button>
          </div>
        ` : ""}

        <!-- Top 3 Summary Cards -->
        <div class="grid md:grid-cols-3 gap-4">
          <div class="rounded-xl border p-5 space-y-2.5 ${toneBox[f.budget_status.tone] || toneBox.slate}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold uppercase tracking-wide opacity-80">Estimated Cost Range</span>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${tonePill[f.budget_status.tone] || tonePill.slate}">${esc(f.budget_status.label)}</span>
            </div>
            <div class="text-xl sm:text-2xl font-bold font-mono tracking-tight">
              ${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}
            </div>
            <div class="text-xs space-y-1 pt-0.5">
              <div>Expected: <strong>${fmt(f.cost.expected, f.currency)}</strong> <span class="opacity-75">(Low: ${fmt(f.cost.low ?? f.cost.min, f.currency)} | High: ${fmt(f.cost.high ?? f.cost.max, f.currency)})</span></div>
              <div>Client offered: <strong>${fmt(f.cost.offered_budget, f.currency)}</strong> (${diff >= 0 ? `+${fmt(diff, f.currency)} surplus` : `${fmt(diff, f.currency)} shortfall`})</div>
            </div>
          </div>

          <div class="rounded-xl border p-5 space-y-2.5 ${toneBox[f.timeline.tone] || toneBox.slate}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold uppercase tracking-wide opacity-80">Timeline Feasibility</span>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${tonePill[f.timeline.tone] || tonePill.slate}">${esc(f.timeline.classification.toUpperCase())}</span>
            </div>
            <div class="text-xl sm:text-2xl font-bold font-mono tracking-tight">
              ~${f.timeline.total_working_days} Working Days
            </div>
            <div class="text-xs space-y-1">
              <div>Calendar span: <strong>~${f.timeline.realistic_calendar_days} calendar days</strong> vs. ${f.timeline.requested_days}d requested</div>
              <div>Effort vs. Elapsed: <strong>${f.timeline.person_days ?? f.timeline.total_working_days} person-days</strong> (${f.timeline.parallel_factor || 1}x track • ${f.timeline.dev_working_days}d build + ${f.timeline.integration_days || 0}d integ + ${f.timeline.testing_days ?? f.timeline.feedback_qa_days}d QA + ${f.timeline.deployment_days || 1}d deploy)</div>
            </div>
          </div>

          <div class="sp-card p-5 space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold uppercase tracking-wide text-slate-500">Deal &amp; Scope Summary</span>
              <span class="text-sm font-mono font-bold text-slate-900">${f.deal_score}/100</span>
            </div>
            <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div class="h-full rounded-full ${f.deal_score >= 75 ? "bg-emerald-500" : f.deal_score >= 50 ? "bg-amber-500" : "bg-rose-500"}" style="width: ${f.deal_score}%"></div>
            </div>
            <div class="text-xs text-slate-600 pt-1 space-y-1.5">
              <div class="flex justify-between"><span>Effort range</span><strong class="font-mono text-slate-900">${f.hours.min}–${f.hours.max}h (${f.hours.expected}h exp.)</strong></div>
              <div class="flex justify-between"><span>Selected market</span><strong class="text-slate-900">${esc(f.market_profile?.developer_location_label || f.benchmark?.developer_location_label || "India")} (${esc(f.market_profile?.market_segment_label || f.benchmark?.market_segment_label || "Domestic")})</strong></div>
              <div class="flex justify-between"><span>Pricing mode</span><strong class="text-slate-900">${esc(f.market_profile?.pricing_mode_label || f.benchmark?.pricing_mode_label || "Multi-Role Team")}</strong></div>
              <div class="flex justify-between gap-2"><span>Source basis</span><span class="text-slate-700 font-medium text-right">${esc(f.benchmark?.source_name || f.benchmark?.source || "Configurable Benchmark")}</span></div>
            </div>
          </div>
        </div>

        <!-- Confirmed vs Assumed vs Excluded Breakdown -->
        <div class="grid md:grid-cols-3 gap-3 text-xs">
          <div class="sp-card p-3.5 space-y-1.5">
            <div class="flex items-center justify-between font-semibold text-emerald-800">
              <span>Confirmed Features</span>
              <span class="font-mono">${featGroups.confirmed.length}</span>
            </div>
            <p class="text-[11px] text-slate-500">${featGroups.confirmed.length ? featGroups.confirmed.map((x) => esc(x.title)).join(", ") : "None confirmed yet"}</p>
          </div>
          <div class="sp-card p-3.5 space-y-1.5">
            <div class="flex items-center justify-between font-semibold text-amber-800">
              <span>Assumed / Unclear Items</span>
              <span class="font-mono">${featGroups.assumed.length}</span>
            </div>
            <p class="text-[11px] text-slate-500">${featGroups.assumed.length ? featGroups.assumed.map((x) => esc(x.title)).join(", ") : "No unverified assumptions active"}</p>
          </div>
          <div class="sp-card p-3.5 space-y-1.5">
            <div class="flex items-center justify-between font-semibold text-slate-700">
              <span>Excluded / Missing Items</span>
              <span class="font-mono">${featGroups.excluded.length}</span>
            </div>
            <p class="text-[11px] text-slate-500">${featGroups.excluded.length ? featGroups.excluded.map((x) => esc(x.title)).join(", ") : "None excluded"}</p>
          </div>
        </div>

        <!-- Feature-Level Effort & Role-Based Cost Breakdown -->
        <div class="grid lg:grid-cols-12 gap-5 items-start">
          <div class="lg:col-span-7 sp-card overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 class="text-sm font-bold text-slate-900">Feature Effort &amp; Cost Contribution</h2>
              <span class="text-xs text-slate-500">${contribs.length} included item(s)</span>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th class="px-4 py-2.5 font-semibold">Feature &amp; Basis</th>
                    <th class="px-3 py-2.5 font-semibold">Complexity</th>
                    <th class="px-3 py-2.5 font-semibold">Build + Setup</th>
                    <th class="px-4 py-2.5 font-semibold text-right">Estimated Cost Share</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200">
                  ${contribs.length === 0 ? `
                    <tr><td colspan="4" class="px-4 py-6 text-center text-slate-500">No features included yet.</td></tr>
                  ` : contribs.map((fc) => `
                    <tr class="hover:bg-slate-50/50">
                      <td class="px-4 py-3">
                        <div class="font-semibold text-slate-900">${esc(fc.req_code)} ${esc(fc.title)}</div>
                        <span class="inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded ${fc.status === "confirmed" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"}">
                          ${fc.status === "confirmed" ? "Confirmed" : "Assumed (Unclear)"}
                        </span>
                      </td>
                      <td class="px-3 py-3 capitalize text-slate-600">${esc(String(fc.complexity || "").replace("_", " "))}</td>
                      <td class="px-3 py-3 font-mono text-slate-700">${fc.dev_hours}h + ${fc.integration_hours}h</td>
                      <td class="px-4 py-3 text-right">
                        <div class="font-mono font-semibold text-slate-900">${fmt(fc.estimated_cost_share, f.currency)} <span class="text-slate-500 font-normal">(${fc.share_pct}%)</span></div>
                        <div class="mt-1 ml-auto w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div class="h-full bg-teal-600 rounded-full" style="width: ${Math.min(100, Math.max(4, Number(fc.share_pct) || 0))}%"></div>
                        </div>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          </div>

          <!-- Role-Based Cost Breakdown + Rate Configuration -->
          <div class="lg:col-span-5 space-y-4">
            <div class="sp-card p-5 space-y-3.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 class="text-sm font-bold text-slate-900">Role-Based Cost Breakdown</h2>
                  <div class="text-[11px] text-slate-500">
                    ${esc(f.benchmark?.tier_label || f.assumptions?.tier_label || p.experience_tier)} • ${esc(f.benchmark?.pricing_mode_label || "Multi-Role Team")}
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-mono font-semibold text-slate-700">
                  Base: ${fmt(f.assumptions.hourly_rate, f.currency)}/hr
                  ${f.benchmark?.base_low_rate && f.benchmark?.base_high_rate && f.benchmark.base_low_rate !== f.benchmark.base_high_rate ? ` (${fmt(f.benchmark.base_low_rate, f.currency)}–${fmt(f.benchmark.base_high_rate, f.currency)})` : ""}
                </span>
              </div>
              <div class="rounded-lg border border-slate-200 bg-slate-50/80 divide-y divide-slate-200 text-xs">
                ${roleRows.length > 0 ? roleRows.map((rb) => `
                  <div class="px-3.5 py-2.5 flex items-start justify-between gap-2">
                    <div class="space-y-0.5">
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="font-medium text-slate-800">${esc(rb.label)}</span>
                        ${rb.data_basis ? `
                          <span class="px-1.5 py-0.5 rounded text-[10px] font-medium ${rb.is_derived ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}">
                            ${rb.is_derived ? "Derived" : "Published"}
                          </span>
                        ` : ""}
                      </div>
                      <div class="text-[11px] font-mono text-slate-500">
                        ${rb.hours}h × ${fmt(rb.hourly_rate, f.currency)}/hr
                        ${rb.low_rate && rb.high_rate && rb.low_rate !== rb.high_rate ? ` <span class="text-slate-400">(band ${fmt(rb.low_rate, f.currency)}–${fmt(rb.high_rate, f.currency)})</span>` : ""}
                      </div>
                      ${rb.source_name ? `
                        <div class="text-[10px] text-slate-400">
                          ${rb.benchmark_role_label ? `${esc(rb.benchmark_role_label)} • ` : ""}${rb.source_url ? `<a href="${esc(rb.source_url)}" target="_blank" rel="noopener noreferrer" class="underline hover:text-teal-700">${esc(rb.source_name)}</a>` : esc(rb.source_name)}${rb.publication_date ? ` (${esc(rb.publication_date)})` : ""}
                        </div>
                        ${rb.published_anchor ? `<div class="text-[10px] text-slate-500">Anchor: ${esc(rb.published_anchor)}</div>` : ""}
                      ` : ""}
                    </div>
                    <strong class="font-mono text-slate-900 shrink-0">${fmt(rb.cost, f.currency)}</strong>
                  </div>
                `).join("") : `
                  <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Core development</span><strong class="font-mono text-slate-900">${f.hours.base_dev}h (${fmt(costBd.development || 0, f.currency)})</strong></div>
                  <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Integrations</span><strong class="font-mono text-slate-900">+${f.hours.integration_buffer}h (${fmt(costBd.integration || 0, f.currency)})</strong></div>
                  <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Testing &amp; deployment</span><strong class="font-mono text-slate-900">+${(f.hours.testing_qa || 0) + (f.hours.deployment_handover || 0)}h (${fmt(costBd.testing_and_deployment || 0, f.currency)})</strong></div>
                `}
                <div class="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white font-semibold">
                  <span class="text-slate-900">Expected Total (${f.hours.expected}h)</span>
                  <span class="font-mono text-slate-900">${fmt(f.cost.expected, f.currency)}</span>
                </div>
                ${f.cost?.rate_band_low && f.cost?.rate_band_high ? `
                  <div class="px-3.5 py-2 flex items-center justify-between gap-2 bg-slate-50 text-[11px] text-slate-600">
                    <span>Market Hourly Rate Band Total (Low–High)</span>
                    <span class="font-mono font-semibold text-slate-800">${fmt(f.cost.rate_band_low, f.currency)} – ${fmt(f.cost.rate_band_high, f.currency)}</span>
                  </div>
                ` : ""}
              </div>
              ${thirdParty.length > 0 ? `
                <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-[11px] text-slate-600">
                  <div class="font-semibold text-slate-800">Third-Party Services (Client Pass-Through)</div>
                  ${thirdParty.map((tp) => `<div>• ${esc(tp.service)} — ${esc(tp.billing)}</div>`).join("")}
                </div>
              ` : ""}
              <div class="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1 text-[11px] text-slate-600 leading-relaxed">
                <div class="font-semibold text-slate-800">
                  Source Provenance${f.benchmark?.last_verified_date ? ` (Verified ${esc(f.benchmark.last_verified_date)})` : ""}
                </div>
                <div>${esc(f.benchmark?.note || "Market-grounded configurable benchmark — override with your actual hourly rate.")}</div>
                ${f.benchmark?.parity_note ? `<div class="text-slate-500">${esc(f.benchmark.parity_note)}</div>` : ""}
                ${f.benchmark?.billing_fx_applied ? `<div class="text-amber-800 font-medium">${esc(f.benchmark?.billing_fx_disclaimer || `Static billing FX updated ${f.benchmark?.billing_fx_updated_date || "2026-12-19"} (not live FX).`)}</div>` : ""}
              </div>

              ${!readOnly ? `
                <div class="pt-3 border-t border-slate-200 space-y-2.5 text-xs">
                  <div class="grid grid-cols-2 gap-2">
                    <div>
                      <label for="step5-dev-loc" class="block text-[11px] font-semibold text-slate-600 mb-1">Developer Market</label>
                      <select id="step5-dev-loc" onchange="updateProjectPricingConfig('developer_location', this.value)"
                        class="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs bg-white">
                        ${Object.entries(S().DEVELOPER_LOCATIONS).map(([k, lbl]) => `
                          <option value="${k}" ${(p.developer_location || f.benchmark?.developer_location || "IN") === k ? "selected" : ""}>${esc(lbl)}</option>
                        `).join("")}
                      </select>
                    </div>
                    <div>
                      <label for="step5-client-loc" class="block text-[11px] font-semibold text-slate-600 mb-1">Client Location</label>
                      <select id="step5-client-loc" onchange="updateProjectPricingConfig('client_location', this.value)"
                        class="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs bg-white">
                        ${Object.entries(S().CLIENT_LOCATIONS).map(([k, lbl]) => `
                          <option value="${k}" ${(p.client_location || f.benchmark?.client_location || "IN") === k ? "selected" : ""}>${esc(lbl)}</option>
                        `).join("")}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label for="step5-pricing-mode" class="block text-[11px] font-semibold text-slate-600 mb-1">Pricing Mode</label>
                    <select id="step5-pricing-mode" onchange="updateProjectPricingConfig('pricing_mode', this.value)"
                      class="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs bg-white">
                      ${Object.entries(S().PRICING_MODES).map(([k, lbl]) => `
                        <option value="${k}" ${(p.pricing_mode || f.benchmark?.pricing_mode || "multi_role_team") === k ? "selected" : ""}>${esc(lbl)}</option>
                      `).join("")}
                    </select>
                  </div>
                  <div class="text-[11px] font-semibold text-slate-700">Adjust Rate Tier or Override Hourly Rate</div>
                  <div class="flex flex-wrap items-center gap-1.5">
                    ${Object.entries(f.benchmark.tiers).map(([key, t]) => `
                      <button type="button" onclick="selectExperienceTier('${key}')"
                        class="h-8 px-2.5 rounded-lg border transition cursor-pointer ${p.experience_tier === key ? "bg-teal-600 text-white border-teal-600 font-semibold" : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"}">
                        ${esc(t.label.split(" ")[0])} (${fmt(t.rate, f.currency)}/hr)
                      </button>
                    `).join("")}
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <label for="custom-rate-input" class="sr-only">Custom hourly rate</label>
                    <input id="custom-rate-input" type="number" min="1" placeholder="Custom ${esc(f.currency_symbol)}/hr" value="${p.custom_hourly_rate ?? ""}"
                      class="w-36 h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono bg-white" />
                    <button type="button" onclick="applyCustomHourlyRate()" class="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer">Use Custom Rate</button>
                    ${p.custom_hourly_rate ? `<button type="button" onclick="clearCustomHourlyRate()" class="h-9 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer">Reset</button>` : ""}
                  </div>
                </div>
              ` : ""}
            </div>
          </div>
        </div>

        <!-- Explainability Summary -->
        <div class="sp-card p-5 space-y-3 text-xs">
          <h2 class="text-sm font-bold text-slate-900">Why These Numbers? (Assumptions &amp; Impact)</h2>
          <div class="grid md:grid-cols-2 gap-4 text-slate-700">
            <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1.5">
              <div class="font-semibold text-slate-900">Assumptions Used</div>
              <ul class="list-disc pl-4 space-y-1 leading-relaxed">
                ${(exp.assumptions_used || []).map((a) => `<li>${esc(a)}</li>`).join("")}
              </ul>
            </div>
            <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2.5 leading-relaxed">
              <div><strong class="text-slate-900 block mb-0.5">Integration &amp; Testing Effect</strong>${esc(exp.integration_and_testing_impact || "")}</div>
              <div class="pt-2 border-t border-slate-200/80"><strong class="text-slate-900 block mb-0.5">Budget Assessment</strong>${esc(exp.under_budget_impact || "")}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 6: PROJECT REALITY SIMULATOR (SHARED BACKEND ENGINE)
  // ---------------------------------------------------------------------------
  function renderSimComparisonCard(orig, sim, curr) {
    const toneText = { emerald: "text-emerald-700", amber: "text-amber-700", rose: "text-rose-700", slate: "text-slate-600" };
    const hDelta = sim.hours.expected - orig.hours.expected;
    const minCDelta = sim.cost.min - orig.cost.min;
    const wDelta = sim.timeline.total_working_days - orig.timeline.total_working_days;
    const sDelta = sim.deal_score - orig.deal_score;

    const fmtDelta = (val, suffix = "") => (val === 0 ? "No change" : `${val > 0 ? "+" : ""}${val}${suffix}`);
    const fmtCostDelta = (val) => (val === 0 ? "No change" : `${val > 0 ? "+" : ""}${fmt(val, curr)}`);

    return `
      <div class="sp-card p-5 space-y-4">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold uppercase tracking-wide text-slate-500">Original vs. Simulated</span>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${sim.deal_score >= 75 ? "bg-emerald-100 text-emerald-800" : sim.deal_score >= 50 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"}">
            Score: ${sim.deal_score}/100 (${fmtDelta(sDelta)})
          </span>
        </div>

        <div class="grid grid-cols-2 gap-3 text-xs">
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <div class="text-[11px] font-medium text-slate-500">Original Baseline</div>
            <div class="font-bold font-mono text-slate-900">${fmt(orig.cost.min, curr)} – ${fmt(orig.cost.max, curr)}</div>
            <div class="text-[11px] text-slate-600">${orig.hours.expected}h • ~${orig.timeline.total_working_days} working days</div>
          </div>
          <div class="p-3 rounded-lg bg-teal-50/80 border border-teal-200 space-y-1">
            <div class="text-[11px] text-teal-800 font-semibold">Simulated Scenario</div>
            <div class="font-bold font-mono text-slate-900">${fmt(sim.cost.min, curr)} – ${fmt(sim.cost.max, curr)}</div>
            <div class="text-[11px] text-teal-900">${sim.hours.expected}h • ~${sim.timeline.total_working_days} working days</div>
          </div>
        </div>

        <div class="space-y-1.5 text-xs pt-1">
          <div class="flex items-center justify-between py-1">
            <span class="text-slate-600">Effort Change</span>
            <strong class="font-mono text-slate-900">${fmtDelta(hDelta, "h")}</strong>
          </div>
          <div class="flex items-center justify-between py-1 border-t border-slate-100">
            <span class="text-slate-600">Minimum Quotation Change</span>
            <strong class="font-mono text-slate-900">${fmtCostDelta(minCDelta)}</strong>
          </div>
          <div class="flex items-center justify-between py-1 border-t border-slate-100">
            <span class="text-slate-600">Working Days Change</span>
            <strong class="font-mono text-slate-900">${fmtDelta(wDelta, " working days")}</strong>
          </div>
          <div class="flex items-center justify-between py-1.5 border-t border-slate-100">
            <span class="text-slate-600">Updated Verdict</span>
            <span>
              <strong class="${toneText[sim.budget_status.tone] || toneText.slate}">${esc(sim.budget_status.label)}</strong>
              <span class="text-slate-300 mx-1">•</span>
              <strong class="${toneText[sim.timeline.tone] || toneText.slate}">${esc(sim.timeline.classification.toUpperCase())}</strong>
            </span>
          </div>
        </div>
      </div>
    `;
  }

  function updateSimulatorLiveView() {
    const state = S();
    if (!state.simState) return;
    const { draft, originalFeasibility, simulatedFeasibility } = state.simState;
    const curr = state.activeProject.currency;

    const budgetLbl = document.getElementById("sim-budget-label");
    const deadlineLbl = document.getElementById("sim-deadline-label");
    const hoursLbl = document.getElementById("sim-hours-label");
    const revLbl = document.getElementById("sim-rev-label");
    const contLbl = document.getElementById("sim-cont-label");
    const panel = document.getElementById("sim-outcome-panel");

    if (budgetLbl) budgetLbl.textContent = fmt(draft.offered_budget, curr);
    if (deadlineLbl) deadlineLbl.textContent = `${draft.deadline_days} days`;
    if (hoursLbl) hoursLbl.textContent = `${draft.available_hours_per_day}h/day`;
    if (revLbl) revLbl.textContent = `${draft.revision_buffer_pct}%`;
    if (contLbl) contLbl.textContent = `${draft.contingency_buffer_pct}%`;
    if (panel && originalFeasibility && simulatedFeasibility) {
      panel.innerHTML = renderSimComparisonCard(originalFeasibility, simulatedFeasibility, curr);
    }
  }

  function renderStep6(p, f) {
    const state = S();
    const simState = state.simState || {
      draft: {
        offered_budget: p.offered_budget,
        deadline_days: p.deadline_days,
        available_hours_per_day: p.available_hours_per_day,
        experience_tier: p.experience_tier,
        developer_location: p.developer_location || state.inferDefaultDevLocation(p.currency || "INR"),
        client_location: p.client_location || p.developer_location || state.inferDefaultDevLocation(p.currency || "INR"),
        market_segment: p.market_segment || "domestic",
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

    const draft = simState.draft;
    const orig = simState.originalFeasibility || f;
    const simF = simState.simulatedFeasibility || f;
    const readOnly = Boolean(p.is_sample || !p.id);
    const alts = simF.alternatives || f.alternatives || [];

    return `
      <div class="space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          ${stepHeader(6)}
          <div class="flex items-center gap-2">
            <button type="button" onclick="resetSimulatorDraft()" class="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              Reset
            </button>
            ${!readOnly ? `
              <button type="button" onclick="persistSimulation()" ${state.busy.simulating ? "disabled" : ""}
                class="h-9 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                ${state.busy.simulating ? "Saving..." : "Save Changes to Project"}
              </button>
            ` : ""}
          </div>
        </div>

        <!-- Parameters -->
        <div class="sp-card p-5 grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <div class="flex justify-between text-xs mb-1.5">
              <label for="sim-budget-input" class="font-semibold text-slate-700">Budget (${esc(f.currency_symbol)})</label>
              <span id="sim-budget-label" class="font-mono font-bold text-slate-900">${fmt(draft.offered_budget, f.currency)}</span>
            </div>
            <input id="sim-budget-input" type="number" min="0" value="${esc(draft.offered_budget)}"
              oninput="updateSimField('offered_budget', Math.max(0, Number(this.value || 0)))"
              class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono bg-white" />
          </div>
          <div>
            <div class="flex justify-between text-xs mb-2">
              <label for="sim-deadline-range" class="font-semibold text-slate-700">Deadline (Calendar Days)</label>
              <span id="sim-deadline-label" class="font-mono font-bold text-slate-900">${draft.deadline_days} days</span>
            </div>
            <input id="sim-deadline-range" type="range" min="3" max="90" value="${esc(draft.deadline_days)}"
              oninput="updateSimField('deadline_days', Number(this.value))"
              class="w-full cursor-pointer" />
          </div>
          <div>
            <div class="flex justify-between text-xs mb-2">
              <label for="sim-hours-range" class="font-semibold text-slate-700">Developer Availability</label>
              <span id="sim-hours-label" class="font-mono font-bold text-slate-900">${draft.available_hours_per_day}h/day</span>
            </div>
            <input id="sim-hours-range" type="range" min="2" max="12" step="0.5" value="${esc(draft.available_hours_per_day)}"
              oninput="updateSimField('available_hours_per_day', Number(this.value))"
              class="w-full cursor-pointer" />
          </div>
          <div>
            <label for="sim-tier-select" class="block text-xs font-semibold text-slate-700 mb-1.5">Experience Level</label>
            <select id="sim-tier-select" onchange="updateSimField('experience_tier', this.value)"
              class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white">
              <option value="junior" ${draft.experience_tier === "junior" ? "selected" : ""}>Junior</option>
              <option value="mid" ${draft.experience_tier === "mid" ? "selected" : ""}>Mid-Level</option>
              <option value="senior" ${draft.experience_tier === "senior" ? "selected" : ""}>Senior</option>
            </select>
          </div>
          <div>
            <label for="sim-mode-select" class="block text-xs font-semibold text-slate-700 mb-1.5">Pricing Mode</label>
            <select id="sim-mode-select" onchange="updateSimField('pricing_mode', this.value)"
              class="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white">
              ${Object.entries(S().PRICING_MODES).map(([k, lbl]) => `
                <option value="${k}" ${(draft.pricing_mode || "multi_role_team") === k ? "selected" : ""}>${esc(lbl)}</option>
              `).join("")}
            </select>
          </div>
          <div>
            <div class="flex justify-between text-xs mb-2">
              <label for="sim-rev-range" class="font-semibold text-slate-700">Revision Buffer</label>
              <span id="sim-rev-label" class="font-mono font-bold text-slate-900">${draft.revision_buffer_pct}%</span>
            </div>
            <input id="sim-rev-range" type="range" min="0" max="30" step="5" value="${esc(draft.revision_buffer_pct)}"
              oninput="updateSimField('revision_buffer_pct', Number(this.value))"
              class="w-full cursor-pointer" />
          </div>
          <div>
            <div class="flex justify-between text-xs mb-2">
              <label for="sim-cont-range" class="font-semibold text-slate-700">Contingency Buffer</label>
              <span id="sim-cont-label" class="font-mono font-bold text-slate-900">${draft.contingency_buffer_pct}%</span>
            </div>
            <input id="sim-cont-range" type="range" min="0" max="30" step="5" value="${esc(draft.contingency_buffer_pct)}"
              oninput="updateSimField('contingency_buffer_pct', Number(this.value))"
              class="w-full cursor-pointer" />
          </div>
        </div>

        <div class="grid lg:grid-cols-12 gap-5 items-start">
          <!-- Feature Toggles, Complexity & Add Feature -->
          <div class="lg:col-span-7">
            <div class="sp-card divide-y divide-slate-200 overflow-hidden">
              <div class="px-5 py-3 bg-slate-50 text-xs font-semibold text-slate-700 flex justify-between">
                <span>Toggle Deliverables &amp; Complexity</span>
                <span>Base Hours</span>
              </div>
              ${(p.requirements || []).map((req) => {
                const checked = Boolean(draft.includedMap[req.id]);
                const comp = draft.complexityMap[req.id] || req.complexity || "medium";
                return `
                  <div class="p-3.5 px-5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition ${!checked ? "opacity-60 bg-slate-50/50" : ""}">
                    <label class="flex items-start gap-3 cursor-pointer flex-1 min-w-[200px]">
                      <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleSimRequirement('${esc(req.id)}')"
                        class="mt-1 w-4 h-4 rounded text-teal-600 focus:ring-teal-500 cursor-pointer" />
                      <div>
                        <div class="text-sm font-semibold text-slate-900 ${!checked ? "line-through text-slate-500" : ""}">${esc(req.title)}</div>
                        <div class="text-xs text-slate-500">${esc(req.dependency_note)}</div>
                      </div>
                    </label>
                    <div class="flex items-center gap-2 shrink-0">
                      <select aria-label="Simulated complexity for ${esc(req.title)}" onchange="changeSimComplexity('${esc(req.id)}', this.value)"
                        class="h-8 px-2 rounded-lg border border-slate-300 text-xs bg-white">
                        <option value="low" ${comp === "low" ? "selected" : ""}>Low</option>
                        <option value="medium" ${comp === "medium" ? "selected" : ""}>Medium</option>
                        <option value="high" ${comp === "high" ? "selected" : ""}>High</option>
                        <option value="very_high" ${comp === "very_high" ? "selected" : ""}>Very High</option>
                      </select>
                      <span class="font-mono text-xs text-slate-700 w-12 text-right">${req.base_hours}h</span>
                    </div>
                  </div>
                `;
              }).join("")}

              ${(draft.addedFeatures || []).map((af, idx) => `
                <div class="p-3.5 px-5 flex items-center justify-between gap-3 bg-teal-50/50">
                  <div>
                    <div class="text-sm font-semibold text-teal-950">+ ${esc(af.title)} <span class="text-[11px] font-normal text-teal-700">(Simulated addition)</span></div>
                    <div class="text-xs text-teal-800 capitalize">${esc(af.complexity)} complexity • ${af.base_hours}h</div>
                  </div>
                  <button type="button" onclick="removeSimAddedFeature(${idx})" class="text-xs text-rose-600 hover:underline font-semibold cursor-pointer">Remove</button>
                </div>
              `).join("")}

              <!-- Add feature inside Simulator -->
              <div class="p-4 bg-slate-50 flex flex-wrap sm:flex-nowrap items-center gap-2">
                <input id="sim-add-title" type="text" placeholder="Test adding a feature (e.g., PDF Reports)"
                  class="flex-1 min-w-[160px] h-9 px-3 rounded-lg border border-slate-300 text-xs bg-white" />
                <select id="sim-add-complexity" aria-label="Simulated feature complexity" class="h-9 px-2.5 rounded-lg border border-slate-300 text-xs bg-white">
                  <option value="low">Low</option>
                  <option value="medium" selected>Medium</option>
                  <option value="high">High</option>
                </select>
                <input id="sim-add-hours" type="number" min="1" max="200" value="10" aria-label="Simulated feature hours"
                  class="w-16 h-9 px-2 rounded-lg border border-slate-300 text-xs font-mono bg-white" />
                <button type="button" onclick="addSimFeature()" class="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shrink-0">
                  + Simulate
                </button>
              </div>
            </div>
          </div>

          <!-- Comparison Output & Alternatives -->
          <div class="lg:col-span-5 space-y-4">
            <div id="sim-outcome-panel">${renderSimComparisonCard(orig, simF, f.currency)}</div>

            ${alts.length > 0 ? `
              <div class="sp-card p-5 space-y-3">
                <h2 class="text-xs font-bold uppercase tracking-wide text-slate-700">Achievable Alternatives</h2>
                ${alts.map((alt) => `
                  <div class="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs">
                    <div class="flex items-center justify-between gap-2">
                      <strong class="text-slate-900">${esc(alt.title)}</strong>
                      <button type="button" onclick="applyAlternative('${esc(alt.key)}')"
                        class="h-7 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer">
                        Preview
                      </button>
                    </div>
                    <p class="text-slate-600 leading-relaxed">${esc(alt.summary)}</p>
                    <div class="font-mono text-[11px] text-slate-700">
                      ${fmt(alt.min_cost, f.currency)}–${fmt(alt.max_cost, f.currency)} • ~${alt.realistic_calendar_days} days
                    </div>
                  </div>
                `).join("")}
              </div>
            ` : ""}
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 7: EDITABLE PROJECT BRIEF & VERSIONED BASELINES
  // ---------------------------------------------------------------------------
  function renderStep7(p, f) {
    const readOnly = Boolean(p.is_sample || !p.id);
    const reqs = p.requirements || [];
    const confirmedDeliverables = reqs.filter((r) => r.included && r.status === "confirmed");
    const unresolvedItems = reqs.filter((r) => r.status !== "confirmed");
    const deferredConfirmed = reqs.filter((r) => !r.included && r.status === "confirmed");
    const resp = p.responsibilities || { client: [], developer: [] };
    const baselines = p.baselines || [];
    const latestBaseline = baselines.length ? baselines[baselines.length - 1] : null;

    return `
      <div class="max-w-4xl mx-auto space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          ${stepHeader(7)}
          <div class="flex flex-wrap items-center gap-2 no-print">
            <button type="button" onclick="exportBriefMarkdown()" class="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">Download .md</button>
            <button type="button" onclick="copyBriefMarkdown()" class="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">Copy Text</button>
            <button type="button" onclick="exportBriefJson()" class="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">JSON</button>
            <button type="button" onclick="window.print()" class="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">Print / PDF</button>
          </div>
        </div>

        <div class="sp-card p-5 sm:p-6 space-y-5">
          <div class="grid sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <div class="text-slate-500">Client &amp; Project</div>
              <div class="font-bold text-slate-900 mt-0.5">${esc(p.client_name || "—")} • ${esc(p.title || "Untitled")}</div>
            </div>
            <div>
              <div class="text-slate-500">Quotation Range</div>
              <div class="font-bold font-mono text-slate-900 mt-0.5">${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}</div>
            </div>
            <div>
              <div class="text-slate-500">Estimated Delivery</div>
              <div class="font-bold font-mono text-slate-900 mt-0.5">~${f.timeline.total_working_days}w (~${f.timeline.realistic_calendar_days}c days)</div>
            </div>
            <div>
              <div class="text-slate-500">Revision Limit</div>
              <div class="font-bold font-mono text-slate-900 mt-0.5">${p.revision_limit ?? 2} round(s)</div>
            </div>
          </div>

          <!-- Market Assumptions & Benchmark Provenance inside Final Quotation -->
          ${(() => {
            const mp = f.market_profile || {};
            const bench = f.benchmark || {};
            return `
              <div class="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2 text-xs">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h2 class="text-xs font-bold uppercase tracking-wide text-slate-700">Market Pricing Assumptions &amp; Benchmark Provenance</h2>
                  <span class="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono text-slate-600">
                    ${esc(mp.native_currency || f.currency)} -> ${esc(f.currency)}${mp.billing_fx_applied ? ` (Static FX ${esc(mp.fx_rate)} • ${esc(mp.billing_fx_updated_date || "2026-12-19")})` : ""}
                  </span>
                </div>
                <div class="grid sm:grid-cols-3 gap-3 text-[11px] text-slate-700">
                  <div>
                    <span class="text-slate-500 block">Selected Market &amp; Client</span>
                    <strong>${esc(mp.developer_location_label || "India")} (${esc(mp.market_segment_label || "Domestic")})</strong>
                    <div class="text-slate-500">Client: ${esc(mp.client_location_label || "India")}</div>
                  </div>
                  <div>
                    <span class="text-slate-500 block">Pricing Mode &amp; Level</span>
                    <strong>${esc(mp.pricing_mode_label || "Multi-Role Development Team")}</strong>
                    <div class="text-slate-500">${esc(f.assumptions?.tier_label || p.experience_tier)} • Base ${fmt(f.assumptions?.hourly_rate || 0, f.currency)}/hr (${fmt(f.assumptions?.base_low_rate || f.assumptions?.hourly_rate || 0, f.currency)}–${fmt(f.assumptions?.base_high_rate || f.assumptions?.hourly_rate || 0, f.currency)})</div>
                  </div>
                  <div>
                    <span class="text-slate-500 block">Benchmark Source &amp; Verified Date</span>
                    <strong>${mp.primary_source_url ? `<a href="${esc(mp.primary_source_url)}" target="_blank" rel="noopener noreferrer" class="text-teal-700 underline">${esc(mp.primary_source_name || bench.source_name || "Benchmark")}</a>` : esc(mp.primary_source_name || bench.source_name || "Benchmark")}</strong>
                    <div class="text-slate-500">Published ${esc(mp.primary_publication_date || "")} • Verified ${esc(mp.last_verified_date || "2026-12-19")}</div>
                  </div>
                </div>
                <div class="text-[11px] text-slate-600 pt-1 border-t border-slate-200/70 space-y-0.5">
                  <div>${esc(mp.salary_disclaimer || bench.salary_disclaimer || "")}</div>
                  ${mp.billing_fx_applied ? `<div class="text-amber-800 font-medium">${esc(mp.billing_fx_disclaimer || `Static reference FX updated ${mp.billing_fx_updated_date || "2026-12-19"} (not a live market exchange rate).`)}</div>` : ""}
                </div>
              </div>
            `;
          })()}

          <div class="space-y-1.5">
            <label for="brief-summary-input" class="block text-xs font-bold text-slate-700">Project Summary</label>
            <textarea id="brief-summary-input" rows="3" ${readOnly ? "disabled" : ""}
              class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">${esc(p.brief_summary)}</textarea>
          </div>

          <div class="space-y-2">
            <h2 class="text-xs font-bold uppercase tracking-wide text-emerald-800">Confirmed Deliverables (${confirmedDeliverables.length})</h2>
            ${confirmedDeliverables.length > 0 ? `
              <ul class="space-y-2">
                ${confirmedDeliverables.map((r) => `
                  <li class="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div class="font-semibold text-slate-900">✓ ${esc(r.req_code || "")} ${esc(r.title)}</div>
                      <div class="text-slate-600 mt-0.5">${esc(r.dependency_note)}</div>
                    </div>
                    <span class="font-mono text-emerald-900 font-semibold shrink-0">${r.base_hours + r.dep_buffer}h</span>
                  </li>
                `).join("")}
              </ul>
            ` : `
              <div class="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                No included items are marked <strong>Confirmed</strong> yet. Confirm items in Review Gaps (Step 3) or Clarify (Step 4) before locking your baseline.
              </div>
            `}
          </div>

          ${unresolvedItems.length > 0 ? `
            <div class="space-y-2">
              <h2 class="text-xs font-bold uppercase tracking-wide text-amber-800">Excluded Until Clarified (${unresolvedItems.length})</h2>
              <ul class="space-y-1 text-xs text-amber-950 bg-amber-50/50 p-3.5 rounded-lg border border-amber-200 list-disc pl-5">
                ${unresolvedItems.map((r) => `<li><strong>${esc(r.title)}</strong> — ${esc(r.clarification_question)}</li>`).join("")}
              </ul>
            </div>
          ` : ""}

          <div class="grid sm:grid-cols-2 gap-4">
            <div class="space-y-1.5">
              <label for="brief-exclusions-input" class="block text-xs font-bold text-slate-700">Exclusions (1 per line)</label>
              <textarea id="brief-exclusions-input" rows="4" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 focus:bg-white disabled:bg-slate-100">${esc([
                  ...deferredConfirmed.map((r) => `Deferred to Phase 2: ${r.title}`),
                  ...(p.exclusions || []),
                ].join("\n"))}</textarea>
            </div>
            <div class="space-y-1.5">
              <label for="brief-constraints-input" class="block text-xs font-bold text-slate-700">Dependencies &amp; Constraints (1 per line)</label>
              <textarea id="brief-constraints-input" rows="4" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 focus:bg-white disabled:bg-slate-100">${esc((p.constraints || []).join("\n"))}</textarea>
            </div>
          </div>

          <div class="grid sm:grid-cols-2 gap-4">
            <div class="space-y-1.5">
              <label for="brief-client-resp" class="block text-xs font-bold text-slate-700">Client Responsibilities (1 per line)</label>
              <textarea id="brief-client-resp" rows="3" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 focus:bg-white disabled:bg-slate-100">${esc((resp.client || []).join("\n"))}</textarea>
            </div>
            <div class="space-y-1.5">
              <label for="brief-dev-resp" class="block text-xs font-bold text-slate-700">Your Responsibilities (1 per line)</label>
              <textarea id="brief-dev-resp" rows="3" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 focus:bg-white disabled:bg-slate-100">${esc((resp.developer || []).join("\n"))}</textarea>
            </div>
          </div>

          <div class="grid sm:grid-cols-4 gap-4 items-start">
            <div class="sm:col-span-3 space-y-1.5">
              <label for="brief-acceptance-input" class="block text-xs font-bold text-slate-700">Acceptance Criteria (1 per line)</label>
              <textarea id="brief-acceptance-input" rows="3" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 focus:bg-white disabled:bg-slate-100">${esc((p.acceptance_criteria || []).join("\n"))}</textarea>
            </div>
            <div class="space-y-1.5">
              <label for="brief-revision-limit" class="block text-xs font-bold text-slate-700">Revision Limit</label>
              <input id="brief-revision-limit" type="number" min="0" max="10" value="${esc(p.revision_limit ?? 2)}" ${readOnly ? "disabled" : ""}
                class="w-full h-10 px-3 rounded-lg border border-slate-300 text-xs font-mono bg-white disabled:bg-slate-100" />
            </div>
          </div>

          ${!readOnly ? `
            <div class="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
              <button type="button" onclick="saveBriefEdits()" class="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer">
                Save Brief Edits
              </button>
              <div class="flex flex-wrap items-center gap-2.5">
                ${latestBaseline ? `<span class="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-mono text-emerald-800 font-semibold">Active Baseline: v${latestBaseline.version}</span>` : ""}
                <button type="button" onclick="lockProjectBaseline()"
                  class="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer">
                  ${p.baseline_locked ? "Lock New Baseline Version" : "Approve & Lock Final Brief"}
                </button>
                ${p.baseline_locked ? `
                  <button type="button" onclick="goToStep(8)" class="h-10 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer">
                    Monitor Scope Changes →
                  </button>
                ` : ""}
              </div>
            </div>
          ` : ""}
        </div>

        ${baselines.length > 0 ? `
          <div class="sp-card p-5 space-y-3 no-print">
            <h2 class="text-xs font-bold uppercase tracking-wide text-slate-700">Approved Baseline Version History (${baselines.length})</h2>
            <div class="space-y-2">
              ${[...baselines].reverse().map((b) => `
                <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div class="flex items-center gap-2">
                      <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-bold text-[11px]">v${b.version}</span>
                      <span class="text-slate-700 font-semibold">${(b.deliverables_json || []).length} deliverables • ${b.revision_limit} revision rounds</span>
                    </div>
                    ${b.notes ? `<div class="text-[11px] text-slate-500 mt-1">${esc(b.notes)}</div>` : ""}
                  </div>
                  <div class="font-mono text-slate-800 font-semibold">
                    ${fmt(b.min_cost, b.currency)}–${fmt(b.max_cost, b.currency)} • ~${b.realistic_working_days || "?"}w / ${b.realistic_calendar_days}c days
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        ` : ""}
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 8: ADVANCED SCOPE CHANGE IMPACT INTELLIGENCE
  // ---------------------------------------------------------------------------
  function renderStep8(p) {
    const state = S();
    const readOnly = Boolean(p.is_sample || !p.id);
    const changes = p.scope_changes || [];
    const latestBaseline = p.baselines?.length ? p.baselines[p.baselines.length - 1] : null;

    const clsBadge = {
      "Already Included": "bg-emerald-50 text-emerald-800 border-emerald-200",
      "Clarification": "bg-teal-50 text-teal-800 border-teal-200",
      "Additional Scope": "bg-rose-50 text-rose-800 border-rose-200",
      "Needs Review": "bg-amber-50 text-amber-800 border-amber-200",
    };

    const statusMeta = {
      pending: { label: "Pending Human Approval", cls: "bg-blue-50 text-blue-800 border border-blue-200" },
      approved: { label: "Accepted", cls: "bg-emerald-100 text-emerald-800" },
      rejected: { label: "Rejected", cls: "bg-slate-200 text-slate-700" },
      deferred: { label: "Deferred to Phase 2", cls: "bg-amber-100 text-amber-800" },
      clarification_requested: { label: "Clarification Requested", cls: "bg-amber-50 text-amber-800 border border-amber-200" },
    };

    return `
      <div class="max-w-4xl mx-auto space-y-5">
        ${stepHeader(8)}

        ${!p.baseline_locked || readOnly ? `
          <div class="sp-card p-8 text-center space-y-3">
            <div class="text-sm font-bold text-slate-900">
              ${readOnly ? "Save a copy of this project to monitor scope changes" : "Lock your Project Brief first"}
            </div>
            <p class="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
              ${readOnly
                ? "Once saved in your workspace, approve and lock the final brief in Step 7 to evaluate new client requests against it."
                : "Approve and lock your final deliverables in Step 7 so ScopePilot can compare new client messages against your signed-off baseline."}
            </p>
            <button type="button" onclick="${readOnly ? "cloneActiveSample()" : "goToStep(7)"}"
              class="h-9 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer">
              ${readOnly ? "Save a Copy to Edit" : "Go to Project Brief (Step 7)"}
            </button>
          </div>
        ` : `
          <!-- Prominent Protected Baseline Summary -->
          <div class="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div class="flex items-center gap-2.5">
              <span class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-mono font-bold">
                Baseline v${latestBaseline ? latestBaseline.version : 1}
              </span>
              <div>
                <div class="font-bold text-emerald-950">Protected Approved Baseline</div>
                <div class="text-emerald-800">${latestBaseline ? latestBaseline.deliverables_json.length : 0} locked deliverables • ${latestBaseline?.revision_limit ?? p.revision_limit ?? 2} revision rounds</div>
              </div>
            </div>
            <div class="font-mono font-semibold text-emerald-950">
              ${fmt(latestBaseline?.min_cost || 0, p.currency)}–${fmt(latestBaseline?.max_cost || 0, p.currency)} • ~${latestBaseline?.realistic_working_days || 0}w / ${latestBaseline?.realistic_calendar_days || 0}c days
            </div>
          </div>

          <div class="sp-card p-5 sm:p-6 space-y-4">
            <div>
              <h2 class="text-sm font-bold text-slate-900">Evaluate a New Client Request</h2>
              <p class="text-xs text-slate-500 mt-0.5">Compare a new message against Baseline v${latestBaseline ? latestBaseline.version : 1} before agreeing to extra work.</p>
            </div>

            <label for="creep-input" class="sr-only">New client message or feature request</label>
            <textarea id="creep-input" rows="3" placeholder="Paste the client's new message or additional feature request..."
              oninput="ScopePilotState.scopeCreepInput = this.value"
              class="w-full p-3.5 rounded-lg border border-slate-300 bg-slate-50/40 focus:bg-white text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(state.scopeCreepInput)}</textarea>

            <div class="flex justify-end">
              <button type="button" onclick="submitScopeChangeCheck()" ${state.busy.checkingCreep ? "disabled" : ""}
                class="h-10 px-5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition cursor-pointer">
                ${state.busy.checkingCreep ? "Checking request against your locked baseline..." : "Check Request Against Baseline"}
              </button>
            </div>
          </div>

          ${changes.length > 0 ? `
            <div class="space-y-3.5">
              <h2 class="text-xs font-bold uppercase tracking-wide text-slate-600">Scope Change History (${changes.length})</h2>
              ${changes.map((c) => {
                const badge = clsBadge[c.classification] || clsBadge["Needs Review"];
                const st = statusMeta[c.approval_status] || statusMeta.pending;
                const showProposal = state.expandedProposalIds.has(c.id);
                const canDecide = c.approval_status === "pending" || c.approval_status === "clarification_requested";

                return `
                  <article class="sp-card p-5 space-y-3.5 text-xs">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="px-2.5 py-0.5 rounded-full border font-semibold ${badge}">${esc(c.classification)}</span>
                        <span class="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-mono text-slate-700 font-semibold">
                          Baseline v${c.baseline_version}${c.resulting_baseline_version ? ` → v${c.resulting_baseline_version}` : ""}
                        </span>
                      </div>
                      <span class="px-2.5 py-0.5 rounded-full font-semibold ${st.cls}">${esc(st.label)}</span>
                    </div>

                    <blockquote class="p-3 rounded-lg bg-slate-50 border-l-2 border-slate-400 text-slate-800 italic">“${esc(c.request_text)}”</blockquote>

                    <div class="grid sm:grid-cols-2 gap-3 bg-slate-50/70 p-3.5 rounded-lg border border-slate-200/80">
                      <div><strong class="text-slate-800">Related Baseline Item:</strong> <span class="text-slate-700">${esc(c.related_baseline_requirement || "None")}</span></div>
                      <div><strong class="text-slate-800">Uncertainty:</strong> <span class="text-slate-700">${esc(c.uncertainty || "None")}</span></div>
                      <div class="sm:col-span-2"><strong class="text-slate-800">Reason:</strong> <span class="text-slate-700">${esc(c.explanation)}</span></div>
                      ${c.supporting_evidence ? `<div class="sm:col-span-2"><strong class="text-slate-800">Supporting Evidence:</strong> <span class="text-slate-600">${esc(c.supporting_evidence)}</span></div>` : ""}
                    </div>

                    ${(c.detected_items_json || []).length > 0 ? `
                      <ul class="list-disc pl-4 text-slate-600 space-y-1">
                        ${c.detected_items_json.map((i) => `<li><strong>${esc(i.feature)}</strong> (+${i.extra_hours}h) — ${esc(i.rationale)}</li>`).join("")}
                      </ul>
                    ` : ""}

                    <div class="grid sm:grid-cols-2 gap-2.5">
                      <div class="p-3.5 rounded-lg bg-amber-50/60 border border-amber-200 font-mono text-[11px] text-slate-900">
                        <div class="text-[10px] uppercase text-amber-800 font-sans font-bold mb-1">Additional Scope Impact</div>
                        +${c.extra_hours} hrs • +${fmt(c.extra_min_cost, p.currency)}–${fmt(c.extra_max_cost, p.currency)} • +${c.extra_days} cal days
                      </div>
                      <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-900">
                        <div class="text-[10px] uppercase text-slate-500 font-sans font-bold mb-1">Revised Project Total</div>
                        ${c.revised_total_hours || 0} hrs • ${fmt(c.revised_min_cost || 0, p.currency)}–${fmt(c.revised_max_cost || 0, p.currency)} • ~${c.revised_working_days || 0}w / ${c.revised_calendar_days || 0}c days
                      </div>
                    </div>

                    ${c.clarification_request_text ? `
                      <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
                        <strong>Clarification Requested:</strong> ${esc(c.clarification_request_text)}
                      </div>
                    ` : ""}

                    <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div class="flex flex-wrap items-center gap-2">
                        ${c.suggested_reply ? `
                          <button type="button" onclick="copyScopeReply('${esc(c.id)}')"
                            class="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer">
                            Copy Client Reply
                          </button>
                        ` : ""}
                        ${c.revised_proposal_text ? `
                          <button type="button" onclick="toggleRevisedProposal('${esc(c.id)}')"
                            class="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer">
                            ${showProposal ? "Hide Revised Proposal" : "Revised Proposal"}
                          </button>
                        ` : ""}
                      </div>

                      ${canDecide ? `
                        <div class="flex flex-wrap gap-2">
                          <button type="button" onclick="submitScopeDecision('${esc(c.id)}', 'approved')"
                            class="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">
                            Accept &amp; Update Brief
                          </button>
                          ${c.approval_status === "pending" ? `
                            <button type="button" onclick="submitScopeDecision('${esc(c.id)}', 'clarification_requested')"
                              class="h-8 px-3 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer">
                              Request Clarification
                            </button>
                          ` : ""}
                          <button type="button" onclick="submitScopeDecision('${esc(c.id)}', 'deferred')"
                            class="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer">
                            Defer to Phase 2
                          </button>
                          <button type="button" onclick="submitScopeDecision('${esc(c.id)}', 'rejected')"
                            class="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer">
                            Reject
                          </button>
                        </div>
                      ` : ""}
                    </div>

                    ${showProposal && c.revised_proposal_text ? `
                      <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                        <div class="flex items-center justify-between">
                          <strong class="text-slate-800">Revised Scope Proposal</strong>
                          <button type="button" onclick="copyRevisedProposal('${esc(c.id)}')" class="text-teal-700 font-semibold hover:underline cursor-pointer">Copy Proposal</button>
                        </div>
                        <pre class="whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed">${esc(c.revised_proposal_text)}</pre>
                      </div>
                    ` : ""}
                  </article>
                `;
              }).join("")}
            </div>
          ` : ""}
        `}
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // HOME DASHBOARD, MY PROJECTS, SETTINGS & HELP PAGES
  // ---------------------------------------------------------------------------
  function _getFilteredSavedProjects() {
    const state = S();
    const list = state.projectsList || [];
    const q = (state.projectSearchQuery || "").trim().toLowerCase();
    const filter = state.projectStatusFilter || "all";

    return list.filter((proj) => {
      const detail = state.projectDetailsById?.[proj.id];
      const st = S().deriveProjectDashboardStatus(proj, detail);
      if (filter !== "all" && st.key !== filter) return false;
      if (!q) return true;
      return (
        String(proj.title || "").toLowerCase().includes(q) ||
        String(proj.client_name || "").toLowerCase().includes(q) ||
        String(proj.project_context || "").toLowerCase().includes(q)
      );
    });
  }

  function _renderProjectRows(projects, opts = {}) {
    const state = S();
    const showDelete = Boolean(opts.showDelete);
    return `
      <div class="hidden md:block overflow-x-auto">
        <table class="w-full text-left text-xs">
          <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10px]">
            <tr>
              <th class="px-5 py-3 font-semibold">Project</th>
              <th class="px-4 py-3 font-semibold">Client</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 font-semibold">Budget</th>
              <th class="px-4 py-3 font-semibold">Est. Cost</th>
              <th class="px-4 py-3 font-semibold">Timeline</th>
              <th class="px-4 py-3 font-semibold">Updated</th>
              <th class="px-5 py-3 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            ${projects.map((proj) => {
              const detail = state.projectDetailsById?.[proj.id];
              const st = S().deriveProjectDashboardStatus(proj, detail);
              const feas = detail?.feasibility;
              const estCost = feas && (proj.requirement_count > 0 || detail?.requirements?.length > 0)
                ? `${fmt(feas.cost.min, proj.currency)}–${fmt(feas.cost.max, proj.currency)}`
                : (proj.requirement_count > 0 ? "Calculating..." : "Not analyzed");
              const tl = feas?.timeline;
              const tlText = tl && proj.requirement_count > 0
                ? `${tl.classification} (~${tl.total_working_days}w)`
                : `${proj.deadline_days}d target`;
              const tlCls = tl?.tone === "emerald"
                ? "text-emerald-700 font-semibold"
                : tl?.tone === "rose"
                  ? "text-rose-700 font-semibold"
                  : tl?.tone === "amber"
                    ? "text-amber-700 font-semibold"
                    : "text-slate-600";

              return `
                <tr class="hover:bg-slate-50/70 transition">
                  <td class="px-5 py-3.5">
                    <button type="button" onclick="openSavedProject('${esc(proj.id)}')" class="font-semibold text-slate-900 hover:text-teal-700 text-left cursor-pointer">
                      ${esc(proj.title)}
                    </button>
                    <div class="text-[11px] text-slate-500">${proj.requirement_count} reqs • ${esc(S().PROJECT_CATEGORIES[proj.project_category] || proj.project_context || "Web App")}</div>
                  </td>
                  <td class="px-4 py-3.5 text-slate-700">${esc(proj.client_name)}</td>
                  <td class="px-4 py-3.5 whitespace-nowrap">
                    <span class="inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap ${st.cls}">
                      ${esc(st.label)}
                    </span>
                  </td>
                  <td class="px-4 py-3.5 font-mono text-slate-800 whitespace-nowrap">${fmt(proj.offered_budget, proj.currency)}</td>
                  <td class="px-4 py-3.5 font-mono text-slate-800 whitespace-nowrap">${esc(estCost)}</td>
                  <td class="px-4 py-3.5 whitespace-nowrap ${tlCls}">${esc(tlText)}</td>
                  <td class="px-4 py-3.5 text-slate-500 whitespace-nowrap">${esc(S().formatRelativeDate(proj.updated_at))}</td>
                  <td class="px-5 py-3.5 text-right whitespace-nowrap">
                    <div class="inline-flex items-center gap-1.5">
                      <button type="button" onclick="openSavedProject('${esc(proj.id)}')"
                        class="h-8 px-3 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-semibold transition cursor-pointer">
                        ${proj.baseline_locked ? "View Project" : "Continue"}
                      </button>
                      ${showDelete ? `
                        <button type="button" onclick="deleteSavedProject('${esc(proj.id)}')" aria-label="Delete ${esc(proj.title)}"
                          class="h-8 px-2.5 rounded-lg border border-slate-200 hover:border-rose-200 hover:bg-rose-50 text-slate-500 hover:text-rose-700 font-semibold transition cursor-pointer">
                          Delete
                        </button>
                      ` : ""}
                    </div>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>

      <!-- Mobile Card Stack -->
      <div class="md:hidden divide-y divide-slate-200">
        ${projects.map((proj) => {
          const detail = state.projectDetailsById?.[proj.id];
          const st = S().deriveProjectDashboardStatus(proj, detail);
          const feas = detail?.feasibility;
          const estCost = feas && proj.requirement_count > 0
            ? `${fmt(feas.cost.min, proj.currency)}–${fmt(feas.cost.max, proj.currency)}`
            : "Not analyzed";
          const tlText = feas?.timeline && proj.requirement_count > 0
            ? `${feas.timeline.classification} (~${feas.timeline.total_working_days}w)`
            : `${proj.deadline_days}d target`;

          return `
            <div class="p-4 space-y-2.5 text-xs">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <button type="button" onclick="openSavedProject('${esc(proj.id)}')" class="text-sm font-semibold text-slate-900 text-left cursor-pointer">${esc(proj.title)}</button>
                  <div class="text-slate-500">${esc(proj.client_name)} • Updated ${esc(S().formatRelativeDate(proj.updated_at))}</div>
                </div>
                <span class="px-2 py-0.5 rounded-full border text-[10px] font-semibold shrink-0 ${st.cls}">${esc(st.label)}</span>
              </div>
              <div class="grid grid-cols-2 gap-2 text-[11px] bg-slate-50 p-2.5 rounded-lg border border-slate-200/80">
                <div><span class="text-slate-500 block">Offered Budget</span><strong class="font-mono text-slate-900">${fmt(proj.offered_budget, proj.currency)}</strong></div>
                <div><span class="text-slate-500 block">Est. Cost</span><strong class="font-mono text-slate-900">${esc(estCost)}</strong></div>
                <div class="col-span-2"><span class="text-slate-500">Timeline:</span> <strong class="text-slate-800">${esc(tlText)}</strong></div>
              </div>
              <div class="flex justify-end gap-2">
                <button type="button" onclick="openSavedProject('${esc(proj.id)}')"
                  class="h-8 px-3.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer">
                  ${proj.baseline_locked ? "View Project" : "Continue"}
                </button>
                ${showDelete ? `
                  <button type="button" onclick="deleteSavedProject('${esc(proj.id)}')"
                    class="h-8 px-3 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer">
                    Delete
                  </button>
                ` : ""}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  function _renderSampleShowcaseSection() {
    const samples = S().samples || [];
    if (!samples.length) return "";
    return `
      <section class="space-y-3" aria-label="Interactive sample projects">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-bold text-slate-900">Sample Projects (Read-Only Previews)</h2>
            <p class="text-xs text-slate-500">Explore realistic client evaluations immediately—save a copy anytime to edit or test changes.</p>
          </div>
        </div>
        <div class="grid md:grid-cols-3 gap-4">
          ${samples.map((sp) => {
            const f = sp.feasibility || S().getActiveFeasibility(sp);
            return `
              <div class="sp-card p-4 flex flex-col justify-between gap-3 hover:border-teal-300 transition">
                <div class="space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">${esc(f.scope_classification?.label || "Sample")}</span>
                    <span class="font-mono text-[11px] font-semibold ${f.timeline?.tone === "rose" ? "text-rose-700" : f.timeline?.tone === "emerald" ? "text-emerald-700" : "text-amber-700"}">${esc(f.timeline?.classification || "Evaluated")}</span>
                  </div>
                  <h3 class="text-sm font-bold text-slate-900">${esc(sp.title)}</h3>
                  <p class="text-xs text-slate-500">Client: ${esc(sp.client_name)}</p>
                  <div class="pt-1 text-[11px] font-mono text-slate-700">
                    Offered: <strong>${fmt(sp.offered_budget, sp.currency)}</strong> • Est: ${fmt(f.cost.min, sp.currency)}–${fmt(f.cost.max, sp.currency)}
                  </div>
                </div>
                <button type="button" onclick="openSamplePreview('${esc(sp.sample_key)}')"
                  class="h-8 w-full rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 transition cursor-pointer">
                  Preview Evaluation →
                </button>
              </div>
            `;
          }).join("")}
        </div>
      </section>
    `;
  }

  function renderHomeDashboard() {
    const state = S();
    const list = state.projectsList || [];
    const filtered = _getFilteredSavedProjects();
    const recent = filtered.slice(0, 6);

    // Real counts computed strictly from user's saved projects
    let inProgressCount = 0;
    let completedCount = 0;
    let attentionCount = 0;
    list.forEach((proj) => {
      const detail = state.projectDetailsById?.[proj.id];
      const st = S().deriveProjectDashboardStatus(proj, detail);
      if (st.key === "completed") completedCount += 1;
      else if (st.key === "needs_attention" || st.key === "draft") attentionCount += 1;
      else inProgressCount += 1;
    });

    const creds = state.systemStatus.demo_credentials;
    const features = [
      {
        title: "Requirement Analysis",
        desc: "Understand and structure client requirements backed by exact source quotations.",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />`,
      },
      {
        title: "Scope Gap Detection",
        desc: "Identify missing, ambiguous, and incomplete requirements plus conflicts early.",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />`,
      },
      {
        title: "AI Clarification",
        desc: "Help users clarify uncertainties with prioritized questions before development.",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />`,
      },
      {
        title: "Budget & Timeline Estimation",
        desc: "Evaluate role-based pricing, capacity, parallel tracks, and deadline feasibility.",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />`,
      },
      {
        title: "Scope Simulator",
        desc: "Understand the immediate cost and timeline impact of requirement changes.",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />`,
      },
      {
        title: "Scope Monitoring",
        desc: "Track incoming client requests against locked baselines and protect project scope.",
        icon: `<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />`,
      },
    ];

    return `
      <!-- Welcome Hero Card -->
      <section class="sp-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div class="space-y-2 max-w-2xl">
          <div class="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-semibold">
            <span>Pre-Commit Scope &amp; Feasibility Workspace</span>
            ${state.user?.is_demo ? `<span class="text-teal-700">• Judge Demo Active</span>` : ""}
          </div>
          <h1 class="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Welcome to ScopePilot</h1>
          <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Protect your projects before development begins. Understand requirements, identify scope gaps, evaluate budgets, and prevent unexpected changes.
          </p>
          ${!state.user && creds ? `
            <p class="text-[11px] text-slate-500 pt-0.5">
              Judge Sandbox: <span class="font-mono font-semibold text-slate-700">${esc(creds.email)}</span> / <span class="font-mono font-semibold text-slate-700">${esc(creds.password)}</span>
            </p>
          ` : ""}
        </div>
        <div class="flex flex-wrap items-center gap-2.5 shrink-0">
          <button type="button" onclick="startNewBlankProject()"
            class="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition cursor-pointer">
            <span>+ Start New Project</span>
          </button>
          ${!state.user && state.systemStatus.demo_account_enabled ? `
            <button type="button" onclick="launchDemoAccount()"
              class="h-10 px-4 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs sm:text-sm font-semibold transition cursor-pointer">
              1-Click Judge Demo
            </button>
          ` : ""}
          ${state.activeProject?.id && !state.activeProject?.is_sample ? `
            <button type="button" onclick="openSavedProject('${esc(state.activeProject.id)}')"
              class="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition cursor-pointer">
              Resume Active Project
            </button>
          ` : ""}
        </div>
      </section>

      <!-- Overview Statistics (Real Data Only) -->
      <section aria-label="Workspace statistics" class="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div class="sp-card p-4 sm:p-5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-slate-500">Total Projects</span>
            <span class="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"/></svg>
            </span>
          </div>
          <div class="text-2xl font-bold font-mono text-slate-900">${list.length}</div>
          <div class="text-[11px] text-slate-500">${state.user ? "Saved in workspace" : "Sign in or launch Demo"}</div>
        </div>

        <div class="sp-card p-4 sm:p-5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-slate-500">Projects In Progress</span>
            <span class="w-8 h-8 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </span>
          </div>
          <div class="text-2xl font-bold font-mono text-teal-700">${inProgressCount}</div>
          <div class="text-[11px] text-slate-500">Active scope &amp; pricing review</div>
        </div>

        <div class="sp-card p-4 sm:p-5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-slate-500">Completed Projects</span>
            <span class="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
            </span>
          </div>
          <div class="text-2xl font-bold font-mono text-emerald-700">${completedCount}</div>
          <div class="text-[11px] text-slate-500">Approved &amp; locked baseline</div>
        </div>

        <div class="sp-card p-4 sm:p-5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-medium text-slate-500">Requiring Attention</span>
            <span class="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg>
            </span>
          </div>
          <div class="text-2xl font-bold font-mono text-amber-700">${attentionCount}</div>
          <div class="text-[11px] text-slate-500">Drafts, budget gaps, or alerts</div>
        </div>
      </section>

      <!-- Recent Projects Section -->
      <section class="sp-card overflow-hidden" aria-label="Recent projects">
        <div class="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-sm sm:text-base font-bold text-slate-900">Recent Projects</h2>
            <p class="text-xs text-slate-500">
              ${state.projectSearchQuery
                ? `Showing ${recent.length} matching evaluation(s) for "${esc(state.projectSearchQuery)}"`
                : "Resume an existing scope evaluation or inspect its locked baseline"}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <input id="page-project-search" type="search" value="${esc(state.projectSearchQuery || "")}"
              placeholder="Search projects..." aria-label="Search recent projects"
              oninput="setProjectSearch(this.value, 'page-project-search')"
              class="sm:hidden flex-1 h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs" />
            ${list.length > 0 ? `
              <button type="button" onclick="goToView('projects')" class="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer shrink-0">
                View All Projects (${list.length}) →
              </button>
            ` : ""}
          </div>
        </div>

        ${!state.user ? `
          <div class="p-8 text-center space-y-3">
            <div class="text-sm font-bold text-slate-900">No active workspace loaded yet</div>
            <p class="text-xs text-slate-500 max-w-md mx-auto">
              Start a new project evaluation or launch the 1-Click Judge Demo workspace to inspect preloaded projects with locked baselines.
            </p>
            <div class="flex flex-wrap justify-center gap-2.5 pt-1">
              ${state.systemStatus.demo_account_enabled ? `
                <button type="button" onclick="launchDemoAccount()" class="h-9 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer">
                  Launch Judge Demo
                </button>
              ` : ""}
              <button type="button" onclick="startNewBlankProject()" class="h-9 px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer">
                + Start New Project
              </button>
            </div>
          </div>
        ` : list.length === 0 ? `
          <div class="p-8 text-center space-y-3">
            <div class="text-sm font-bold text-slate-900">Your workspace is ready</div>
            <p class="text-xs text-slate-500">Create your first project evaluation or clone one of the interactive examples below.</p>
            <button type="button" onclick="startNewBlankProject()" class="h-9 px-4 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer">
              + Start New Project
            </button>
          </div>
        ` : recent.length === 0 ? `
          <div class="p-6 text-center text-xs text-slate-500">
            No saved projects match "${esc(state.projectSearchQuery)}".
            <button type="button" onclick="setProjectSearch('')" class="text-teal-700 font-semibold hover:underline ml-1 cursor-pointer">Clear search</button>
          </div>
        ` : _renderProjectRows(recent)}
      </section>

      ${list.length === 0 ? _renderSampleShowcaseSection() : ""}

      <!-- ScopePilot Features Section -->
      <section class="space-y-3" aria-label="ScopePilot core capabilities">
        <div>
          <h2 class="text-sm sm:text-base font-bold text-slate-900">How ScopePilot Protects Your Projects</h2>
          <p class="text-xs text-slate-500">Six integrated capabilities guiding every project through our 8-step evaluation workflow.</p>
        </div>
        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          ${features.map((feat, idx) => `
            <div class="sp-card p-4 sm:p-5 space-y-2.5">
              <div class="flex items-center gap-3">
                <span class="w-9 h-9 rounded-lg bg-teal-50 border border-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true">${feat.icon}</svg>
                </span>
                <div>
                  <div class="text-[10px] font-mono font-semibold text-teal-700 uppercase">0${idx + 1}</div>
                  <h3 class="text-sm font-bold text-slate-900 leading-tight">${esc(feat.title)}</h3>
                </div>
              </div>
              <p class="text-xs text-slate-600 leading-relaxed">${esc(feat.desc)}</p>
            </div>
          `).join("")}
        </div>
      </section>
    `;
  }

  function renderProjectsPage() {
    const state = S();
    const list = state.projectsList || [];
    const filtered = _getFilteredSavedProjects();
    const filters = [
      { key: "all", label: "All" },
      { key: "in_progress", label: "In Progress" },
      { key: "completed", label: "Completed" },
      { key: "needs_attention", label: "Needs Attention" },
      { key: "draft", label: "Draft" },
    ];

    return `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 class="text-xl font-bold tracking-tight text-slate-900">My Projects</h1>
            <p class="text-xs sm:text-sm text-slate-500">All client evaluations saved in your isolated workspace.</p>
          </div>
          <button type="button" onclick="startNewBlankProject()"
            class="h-10 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold cursor-pointer">
            + Start New Project
          </button>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-1.5">
            ${filters.map((fl) => `
              <button type="button" onclick="setProjectStatusFilter('${fl.key}')"
                class="h-8 px-3 rounded-lg border text-xs font-semibold transition cursor-pointer ${
                  state.projectStatusFilter === fl.key
                    ? "bg-teal-600 text-white border-teal-600"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }">
                ${esc(fl.label)}
              </button>
            `).join("")}
          </div>
          <span class="text-xs text-slate-500">${filtered.length} of ${list.length} project(s)</span>
        </div>

        <div class="sp-card overflow-hidden">
          ${!state.user ? `
            <div class="p-8 text-center space-y-3">
              <div class="text-sm font-bold text-slate-900">Sign in to access saved projects</div>
              <p class="text-xs text-slate-500">Projects are persisted per account in the ScopePilot database.</p>
              <div class="flex justify-center gap-2">
                ${state.systemStatus.demo_account_enabled ? `
                  <button type="button" onclick="launchDemoAccount()" class="h-9 px-4 rounded-lg bg-teal-600 text-white text-xs font-semibold cursor-pointer">1-Click Judge Demo</button>
                ` : ""}
                <button type="button" onclick="toggleAuthModal(true)" class="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">Sign In</button>
              </div>
            </div>
          ` : filtered.length === 0 ? `
            <div class="p-8 text-center text-xs text-slate-500">No projects match the current filter or search query.</div>
          ` : _renderProjectRows(filtered, { showDelete: true })}
        </div>

        ${_renderSampleShowcaseSection()}
      </div>
    `;
  }

  function renderSettingsPage() {
    const state = S();
    const benchmarks = state.benchmarks || S().DEFAULT_BENCHMARKS;
    return `
      <div class="max-w-4xl space-y-5">
        <div>
          <h1 class="text-xl font-bold tracking-tight text-slate-900">Workspace Settings</h1>
          <p class="text-xs sm:text-sm text-slate-500">Manage display currency, inspect illustrative benchmark rates, and view account details.</p>
        </div>

        <div class="grid md:grid-cols-2 gap-4">
          <div class="sp-card p-5 space-y-3 text-xs">
            <h2 class="text-sm font-bold text-slate-900">Account &amp; Workspace</h2>
            ${state.user ? `
              <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <div class="font-bold text-slate-900 text-sm">${esc(state.user.name)}</div>
                <div class="text-slate-600">${esc(state.user.email)}</div>
                <div class="text-teal-700 font-medium">${state.user.is_demo ? "Isolated Judge Demo Workspace" : "Registered Private Workspace"}</div>
              </div>
              <button type="button" onclick="logoutUser()" class="h-9 px-4 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer">
                Sign Out
              </button>
            ` : `
              <p class="text-slate-600">You are currently browsing as a guest. Sign in or launch Judge Demo to save your projects.</p>
              <button type="button" onclick="toggleAuthModal(true)" class="h-9 px-4 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer">Sign In / Demo Login</button>
            `}
          </div>

          <div class="sp-card p-5 space-y-3 text-xs">
            <h2 class="text-sm font-bold text-slate-900">Default Display Currency</h2>
            <p class="text-slate-600">Applies to new project evaluations and switches active project currency cleanly.</p>
            <select aria-label="Workspace Currency" onchange="setCurrency(this.value)" class="h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold">
              ${["INR", "USD", "EUR", "GBP"].map((c) => `
                <option value="${c}" ${(state.preferredCurrency || "INR") === c ? "selected" : ""}>${c}</option>
              `).join("")}
            </select>
          </div>
        </div>

        <div class="sp-card p-5 space-y-4 text-xs">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-bold text-slate-900">Market-Grounded Benchmark Explorer (India, USA, UK)</h2>
              <p class="text-[11px] text-slate-500">Configurable rate tables separated by developer location, domestic vs. international segment, role, and experience level.</p>
            </div>
            <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">
              ${state.benchmarkCatalog?.last_verified_date ? `Verified ${esc(state.benchmarkCatalog.last_verified_date)}` : "Overrideable per project"}
            </span>
          </div>

          ${state.benchmarkCatalog?.markets ? (() => {
            const markets = state.benchmarkCatalog.markets;
            const mKey = markets[state.selectedBenchmarkMarketKey] ? state.selectedBenchmarkMarketKey : Object.keys(markets)[0];
            const mkt = markets[mKey];
            const tKey = ["junior", "mid", "senior"].includes(state.selectedBenchmarkTier) ? state.selectedBenchmarkTier : "mid";
            const natCurr = mkt.native_currency || "USD";
            return `
              <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div class="flex flex-wrap gap-1.5">
                  ${Object.entries(markets).map(([key, item]) => `
                    <button type="button" onclick="selectBenchmarkExplorerMarket('${esc(key)}')"
                      class="h-8 px-2.5 rounded-lg border text-[11px] transition cursor-pointer ${mKey === key ? "bg-teal-600 text-white border-teal-600 font-semibold" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"}">
                      ${esc(item.country_code)} • ${esc(item.segment_label)} (${esc(item.native_currency)})
                    </button>
                  `).join("")}
                </div>
                <div class="flex gap-1 bg-slate-100 p-0.5 rounded-lg">
                  ${[["junior", "Junior"], ["mid", "Intermediate"], ["senior", "Senior"]].map(([tk, tlbl]) => `
                    <button type="button" onclick="selectBenchmarkExplorerTier('${tk}')"
                      class="px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${tKey === tk ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"}">
                      ${tlbl}
                    </button>
                  `).join("")}
                </div>
              </div>

              <div class="rounded-lg border border-slate-200 overflow-x-auto">
                <table class="w-full text-left text-xs">
                  <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th class="px-3.5 py-2.5 font-semibold">Role</th>
                      <th class="px-3 py-2.5 font-semibold">Low / Median / High (${esc(natCurr)}/hr)</th>
                      <th class="px-3 py-2.5 font-semibold">Basis &amp; Published Survey Anchor</th>
                      <th class="px-3.5 py-2.5 font-semibold">Source &amp; Publication Date</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-200">
                    ${Object.entries(mkt.roles || {}).map(([rk, rv]) => {
                      const band = rv[tKey] || {};
                      return `
                        <tr class="hover:bg-slate-50/50">
                          <td class="px-3.5 py-2.5 font-semibold text-slate-900">${esc(rv.label || rk)}</td>
                          <td class="px-3 py-2.5 font-mono text-slate-800 whitespace-nowrap">${fmt(band.low || 0, natCurr)} / <strong>${fmt(band.median || 0, natCurr)}</strong> / ${fmt(band.high || 0, natCurr)}</td>
                          <td class="px-3 py-2.5 space-y-1">
                            <span class="inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${rv.is_derived ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}">
                              ${rv.is_derived ? "Derived Assumption" : "Published"}
                            </span>
                            ${rv.published_anchor ? `<div class="text-[10px] text-slate-500 leading-snug max-w-xs">${esc(rv.published_anchor)}</div>` : ""}
                          </td>
                          <td class="px-3.5 py-2.5 text-[11px] text-slate-600">
                            ${rv.source_url ? `<a href="${esc(rv.source_url)}" target="_blank" rel="noopener noreferrer" class="text-teal-700 underline font-medium">${esc(rv.source_name)}</a>` : esc(rv.source_name)}
                            <span class="text-slate-400"> • ${esc(rv.publication_date || "")}</span>
                          </td>
                        </tr>
                      `;
                    }).join("")}
                  </tbody>
                </table>
              </div>
              <div class="space-y-1.5 text-[11px] text-slate-500 leading-relaxed">
                <p>${esc(mkt.salary_disclaimer || "")}</p>
                ${mkt.parity_note ? `<p class="text-slate-600"><strong>Regional Parity Note:</strong> ${esc(mkt.parity_note)}</p>` : ""}
                ${state.benchmarkCatalog?.billing_fx_metadata ? `
                  <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 space-y-1">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <strong class="text-slate-800">Static Billing FX Reference (Not Live Exchange Rates)</strong>
                      <span class="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200">Updated: ${esc(state.benchmarkCatalog.billing_fx_metadata.last_updated || "2026-12-19")}</span>
                    </div>
                    <div class="font-mono text-[11px] text-slate-700">1 USD = ${Object.entries(state.benchmarkCatalog.billing_fx_from_usd || {}).map(([c, r]) => `${r} ${c}`).join(" • ")}</div>
                    <div>${esc(state.benchmarkCatalog.billing_fx_metadata.disclaimer || "")}</div>
                  </div>
                ` : ""}
              </div>
            `;
          })() : `
            <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              ${Object.values(benchmarks).map((b) => `
                <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                  <div class="font-bold text-slate-900">${esc(b.code)} (${esc(b.symbol)})</div>
                  <div class="text-[11px] text-slate-500">${esc(b.region)}</div>
                  <div class="font-mono text-[11px] text-slate-700 pt-1 space-y-0.5">
                    <div>Junior: ${fmt(b.tiers?.junior?.rate || 0, b.code)}/hr</div>
                    <div>Mid: ${fmt(b.tiers?.mid?.rate || 0, b.code)}/hr</div>
                    <div>Senior: ${fmt(b.tiers?.senior?.rate || 0, b.code)}/hr</div>
                  </div>
                </div>
              `).join("")}
            </div>
          `}
        </div>
      </div>
    `;
  }

  function renderHelpPage() {
    return `
      <div class="max-w-4xl space-y-5">
        <div>
          <h1 class="text-xl font-bold tracking-tight text-slate-900">Help &amp; Workflow Guide</h1>
          <p class="text-xs sm:text-sm text-slate-500">How to evaluate client requests, validate requirements, and guard locked project briefs.</p>
        </div>

        <div class="sp-card p-5 space-y-3 text-xs">
          <h2 class="text-sm font-bold text-slate-900">8-Step ScopePilot Workflow</h2>
          <div class="grid sm:grid-cols-2 gap-3">
            ${S().STEPS_META.map((st) => `
              <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div class="font-bold text-slate-900">${st.num}. ${esc(st.shortTitle)}</div>
                <p class="text-slate-600 mt-0.5 leading-relaxed">${esc(st.subtitle)}</p>
              </div>
            `).join("")}
          </div>
        </div>

        <div class="grid sm:grid-cols-2 gap-4 text-xs">
          <div class="sp-card p-5 space-y-2">
            <h2 class="text-sm font-bold text-slate-900">Scope Classification &amp; Estimates</h2>
            <p class="text-slate-600 leading-relaxed">
              Every project is classified into <strong>Basic MVP</strong>, <strong>Standard Application</strong>, <strong>Advanced Application</strong>, or <strong>Enterprise Platform</strong> strictly from its active requirements. Financial estimates use deterministic Role Hours × Market Hourly Rate formulas.
            </p>
          </div>
          <div class="sp-card p-5 space-y-2">
            <h2 class="text-sm font-bold text-slate-900">Locking &amp; Monitoring Scope</h2>
            <p class="text-slate-600 leading-relaxed">
              After confirming deliverables in Steps 3–4, go to Step 7 (<strong>Project Brief</strong>) and click <strong>Approve &amp; Lock Final Brief</strong>. Then use Step 8 (<strong>Scope Monitor</strong>) to evaluate new client requests and require human approval before updating baseline versions.
            </p>
          </div>
        </div>
      </div>
    `;
  }

  window.ScopePilotRender = {
    renderAll,
    renderHeaderStatus,
    renderSidebarStatus,
    renderGlobalErrorBanner,
    renderDashboardStrip,
    renderStepper,
    renderStepView,
    renderFooterNav,
    updateSimulatorLiveView,
  };
})();
