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
    renderStepper();
    renderDashboardStrip();
    renderStepView();
    renderFooterNav();
  }

  function renderHeaderStatus() {
    const state = S();
    const authBtn = document.getElementById("auth-header-btn");
    const demoBtn = document.getElementById("header-demo-btn");
    const countPill = document.getElementById("project-count-pill");
    const currSelect = document.getElementById("currency-select");

    if (countPill) {
      countPill.textContent = String(state.projectsList.length || 0);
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

    const curr = state.activeProject?.currency || "INR";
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

    if (state.lastError) {
      blocks.push(`
        <div role="alert" class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
          <span><strong>Action could not complete:</strong> ${esc(state.lastError)}</span>
          <button type="button" onclick="dismissErrorBanner()" class="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-800 font-semibold hover:bg-rose-100/50 cursor-pointer">Dismiss</button>
        </div>
      `);
    }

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
    const bench = f.benchmark;
    const isReadOnlySample = Boolean(p.is_sample);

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
                  <option value="junior" ${p.experience_tier === "junior" ? "selected" : ""}>Junior (${fmt(bench.tiers.junior.rate, p.currency)}/hr)</option>
                  <option value="mid" ${p.experience_tier === "mid" ? "selected" : ""}>Mid-Level (${fmt(bench.tiers.mid.rate, p.currency)}/hr)</option>
                  <option value="senior" ${p.experience_tier === "senior" ? "selected" : ""}>Senior (${fmt(bench.tiers.senior.rate, p.currency)}/hr)</option>
                </select>
              </div>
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
    const exp = f.explanation || {};
    const costBd = f.cost.breakdown || {};
    const diff = f.cost.budget_difference ?? 0;

    return `
      <div class="space-y-5">
        ${stepHeader(5)}

        <!-- Top 3 Summary Cards -->
        <div class="grid md:grid-cols-3 gap-4">
          <div class="rounded-xl border p-5 space-y-2.5 ${toneBox[f.budget_status.tone] || toneBox.slate}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold uppercase tracking-wide opacity-80">Suggested Quotation</span>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${tonePill[f.budget_status.tone] || tonePill.slate}">${esc(f.budget_status.label)}</span>
            </div>
            <div class="text-xl sm:text-2xl font-bold font-mono tracking-tight">
              ${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}
            </div>
            <div class="text-xs space-y-1 pt-0.5">
              <div>Minimum viable: <strong>${fmt(f.cost.minimum_viable_quotation ?? f.cost.min, f.currency)}</strong></div>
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
              <div>Capacity: ${f.assumptions.available_hours_per_day}h/day (${f.assumptions.available_hours_per_week}h/week)</div>
            </div>
            <p class="text-xs opacity-90 pt-0.5 leading-relaxed">${esc(f.timeline.reason)}</p>
          </div>

          <div class="sp-card p-5 space-y-3">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold uppercase tracking-wide text-slate-500">Deal Readiness</span>
              <span class="text-sm font-mono font-bold text-slate-900">${f.deal_score}/100</span>
            </div>
            <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div class="h-full rounded-full ${f.deal_score >= 75 ? "bg-emerald-500" : f.deal_score >= 50 ? "bg-amber-500" : "bg-rose-500"}" style="width: ${f.deal_score}%"></div>
            </div>
            <div class="text-xs text-slate-600 pt-1 space-y-1.5">
              <div class="flex justify-between"><span>Effort range</span><strong class="font-mono text-slate-900">${f.hours.min}–${f.hours.max}h (${f.hours.expected}h exp.)</strong></div>
              <div class="flex justify-between"><span>Project category</span><strong class="text-slate-900">${esc(f.project_category_label || "Web Application")}</strong></div>
              <div class="flex justify-between"><span>Benchmark basis</span><span class="text-slate-700 font-medium">${esc(f.benchmark.source || "Illustrative Reference")}</span></div>
            </div>
          </div>
        </div>

        <!-- Feature-Level Effort & Cost Breakdown -->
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
                    <th class="px-4 py-2.5 font-semibold">Feature</th>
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

          <!-- Effort & Cost Totals + Rate Configuration -->
          <div class="lg:col-span-5 space-y-4">
            <div class="sp-card p-5 space-y-3.5">
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-bold text-slate-900">Effort &amp; Cost Breakdown</h2>
                <span class="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-mono font-semibold text-slate-700">${fmt(f.assumptions.hourly_rate, f.currency)}/hr</span>
              </div>
              <div class="rounded-lg border border-slate-200 bg-slate-50/80 divide-y divide-slate-200 text-xs">
                <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Core development</span><strong class="font-mono text-slate-900">${f.hours.base_dev}h (${fmt(costBd.development || 0, f.currency)})</strong></div>
                <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Integrations (deduplicated ${f.hours.shared_infra_deduction || 0}h shared)</span><strong class="font-mono text-slate-900">+${f.hours.integration_buffer}h (${fmt(costBd.integration || 0, f.currency)})</strong></div>
                <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Testing &amp; QA (15%)</span><strong class="font-mono text-slate-900">+${f.hours.testing_qa}h (${fmt(costBd.testing_qa || 0, f.currency)})</strong></div>
                <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Deployment &amp; documentation</span><strong class="font-mono text-slate-900">+${(f.hours.deployment_handover || 0) + (f.hours.documentation || 0)}h (${fmt(costBd.deployment_docs || 0, f.currency)})</strong></div>
                <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Revisions (${f.assumptions.revision_buffer_pct}%) &amp; contingency (${f.assumptions.contingency_buffer_pct}%)</span><strong class="font-mono text-slate-900">+${(f.hours.revision_buffer || 0) + (f.hours.contingency_buffer || 0)}h (${fmt(costBd.revisions_contingency || 0, f.currency)})</strong></div>
                <div class="px-3.5 py-2.5 flex justify-between gap-2"><span>Uncertainty multiplier (${f.counts.active_unconfirmed || 0} unconfirmed)</span><strong class="font-mono text-slate-900">×${f.hours.ambiguity_multiplier.toFixed(2)}</strong></div>
              </div>
              <p class="text-[11px] text-slate-500 leading-relaxed">
                ${esc(f.benchmark.note || "Illustrative reference benchmark — override with your actual hourly rate.")}
              </p>

              ${!readOnly ? `
                <div class="pt-3 border-t border-slate-200 space-y-2.5 text-xs">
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

  window.ScopePilotRender = {
    renderAll,
    renderHeaderStatus,
    renderDashboardStrip,
    renderStepper,
    renderStepView,
    renderFooterNav,
    updateSimulatorLiveView,
  };
})();
