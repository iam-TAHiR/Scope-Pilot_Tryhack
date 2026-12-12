/**
 * ScopePilot UI Rendering Module
 * Clean white/light-grey SaaS surfaces, deep navy typography, teal/amber/emerald/coral accents.
 * All user and AI text is escaped via ScopePilotState.esc().
 */
(function () {
  const S = () => window.ScopePilotState;
  const esc = (v) => S().esc(v);
  const fmt = (amt, curr) => S().formatMoney(amt, curr);

  function renderAll() {
    renderHeaderStatus();
    renderContextBanner();
    renderStepper();
    renderExplainer();
    renderStepView();
    renderFooterNav();
  }

  function renderHeaderStatus() {
    const state = S();
    const aiBadge = document.getElementById("server-ai-badge");
    const authBtn = document.getElementById("auth-header-btn");
    const modePill = document.getElementById("workspace-mode-pill");
    const basePill = document.getElementById("baseline-status-pill");
    const countPill = document.getElementById("project-count-pill");
    const btnInr = document.getElementById("btn-inr");
    const btnUsd = document.getElementById("btn-usd");

    if (aiBadge) {
      if (state.systemStatus.llm_configured) {
        aiBadge.className = "text-[11px] font-mono px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200";
        aiBadge.textContent = `Server AI: ${state.systemStatus.llm_provider} (${state.systemStatus.llm_model || "ready"})`;
      } else {
        aiBadge.className = "text-[11px] font-mono px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200";
        aiBadge.textContent = "Server AI: Heuristic Fallback Mode";
      }
    }

    if (countPill) {
      countPill.textContent = String(state.projectsList.length || 0);
    }

    if (authBtn && modePill) {
      if (state.user) {
        authBtn.innerHTML = `<span>${esc(state.user.name.split(" ")[0])}</span>`;
        modePill.className = state.user.is_demo
          ? "font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200"
          : "font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200";
        modePill.textContent = state.user.is_demo ? "Workspace: Demo Sandbox Account" : `Workspace: ${state.user.email}`;
      } else {
        authBtn.innerHTML = `<span>Sign In</span>`;
        modePill.className = "font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200";
        modePill.textContent = "Not Signed In (Read-Only Demo)";
      }
    }

    const p = state.activeProject;
    if (basePill && p) {
      if (p.is_sample) {
        basePill.className = "font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200";
        basePill.textContent = "Preview: Demo Sample";
      } else if (p.baseline_locked) {
        const ver = p.baselines?.length ? `v${p.baselines[p.baselines.length - 1].version}` : "v1";
        basePill.className = "font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200";
        basePill.textContent = `Baseline Locked (${ver})`;
      } else {
        basePill.className = "font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200";
        basePill.textContent = p.id ? "Saved Project • Draft" : "New Unsaved Project";
      }
    }

    const curr = p?.currency || "INR";
    if (btnInr && btnUsd) {
      btnInr.className = curr === "INR"
        ? "px-2.5 py-1 rounded-lg text-xs font-semibold transition bg-teal-600 text-white shadow-xs cursor-pointer"
        : "px-2.5 py-1 rounded-lg text-xs font-semibold transition text-slate-600 hover:text-slate-900 cursor-pointer";
      btnUsd.className = curr === "USD"
        ? "px-2.5 py-1 rounded-lg text-xs font-semibold transition bg-teal-600 text-white shadow-xs cursor-pointer"
        : "px-2.5 py-1 rounded-lg text-xs font-semibold transition text-slate-600 hover:text-slate-900 cursor-pointer";
    }
  }

  function renderContextBanner() {
    const state = S();
    const el = document.getElementById("context-banner-container");
    if (!el) return;

    const p = state.activeProject;
    const banners = [];

    if (state.lastError) {
      banners.push(`
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
          <div><strong>API Notice:</strong> ${esc(state.lastError)}</div>
          <button onclick="dismissErrorBanner()" class="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-800 font-semibold cursor-pointer">Dismiss</button>
        </div>
      `);
    }

    if (p?.is_sample) {
      banners.push(`
        <div class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
          <div>
            <span class="px-2 py-0.5 rounded bg-amber-200 text-amber-950 font-mono font-bold text-[10px] mr-2">DEMO SAMPLE</span>
            Viewing read-only sample <strong>${esc(p.title)}</strong>. Sample data is kept separate from real user projects.
          </div>
          <div class="flex items-center gap-2">
            <button onclick="cloneActiveSample()" class="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold transition cursor-pointer">
              Clone Sample to My Workspace
            </button>
            <button onclick="startNewBlankProject()" class="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100/50 transition cursor-pointer">
              + New Project
            </button>
          </div>
        </div>
      `);
    } else if (!state.user) {
      banners.push(`
        <div class="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700 shadow-xs">
          <div>
            <strong class="text-slate-900">Sign in to save projects &amp; run AI extraction.</strong>
            Create an account in seconds or launch the isolated Evaluator Sandbox.
          </div>
          <div class="flex items-center gap-2">
            ${state.systemStatus.demo_account_enabled ? `
              <button onclick="launchDemoAccount()" class="px-3.5 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold transition cursor-pointer">
                1-Click Demo Sandbox Login
              </button>
            ` : ""}
            <button onclick="toggleAuthModal(true)" class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold transition cursor-pointer">
              Sign In / Register
            </button>
          </div>
        </div>
      `);
    } else if (p && p.id) {
      banners.push(`
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 font-mono text-[10px] font-bold">SAVED PROJECT</span>
            <strong class="text-slate-900">${esc(p.title)}</strong>
            <span class="text-slate-400">•</span>
            <span>Client: ${esc(p.client_name)}</span>
            <span class="text-slate-400">•</span>
            <span class="font-mono text-[11px] text-slate-500">Extraction: ${esc(p.extraction_source)}</span>
          </div>
          <button onclick="startNewBlankProject()" class="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold transition cursor-pointer">
            + New Project
          </button>
        </div>
      `);
    }

    el.innerHTML = banners.join("");
  }

  function renderStepper() {
    const state = S();
    const container = document.getElementById("stepper-container");
    if (!container) return;

    const badgeStyles = {
      teal: "bg-teal-50 text-teal-800 border border-teal-200",
      amber: "bg-amber-50 text-amber-800 border border-amber-200",
      emerald: "bg-emerald-50 text-emerald-800 border border-emerald-200",
      slate: "bg-slate-100 text-slate-700 border border-slate-200",
    };

    container.innerHTML = state.STEPS_META.map((step) => {
      const isActive = step.num === state.currentStep;
      const isDone = step.num < state.currentStep;
      return `
        <button onclick="goToStep(${step.num})"
          class="text-left p-2.5 rounded-xl border transition flex flex-col justify-between gap-1.5 cursor-pointer ${
            isActive
              ? "bg-slate-900 text-white border-slate-900 shadow-xs"
              : isDone
                ? "bg-emerald-50/60 text-slate-800 border-emerald-200 hover:bg-emerald-50"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }">
          <div class="flex items-center justify-between w-full">
            <span class="font-mono text-[11px] font-bold ${isActive ? "text-teal-300" : isDone ? "text-emerald-700" : "text-slate-400"}">
              0${step.num}
            </span>
            <span class="text-[9px] font-mono px-1.5 py-0.5 rounded ${isActive ? "bg-slate-800 text-slate-200" : badgeStyles[step.engineColor]}">
              ${esc(step.engine.split(" ")[0])}
            </span>
          </div>
          <div class="text-xs font-bold truncate w-full">${esc(step.shortTitle)}</div>
        </button>
      `;
    }).join("");
  }

  function renderExplainer() {
    const state = S();
    const meta = state.STEPS_META[state.currentStep - 1];
    const container = document.getElementById("workflow-explainer-card");
    if (!container || !meta) return;

    const pillColors = {
      teal: "bg-teal-50 text-teal-800 border-teal-200",
      amber: "bg-amber-50 text-amber-800 border-amber-200",
      emerald: "bg-emerald-50 text-emerald-800 border-emerald-200",
      slate: "bg-slate-100 text-slate-800 border-slate-200",
    };

    container.innerHTML = `
      <div class="px-5 py-3 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 cursor-pointer" onclick="toggleExplainer()">
        <div class="flex flex-wrap items-center gap-2.5">
          <span class="px-2.5 py-0.5 rounded-lg border text-[10px] font-mono font-bold ${pillColors[meta.engineColor]}">
            ${esc(meta.engine)}
          </span>
          <h2 class="text-sm sm:text-base font-bold text-slate-900">${esc(meta.title)}</h2>
        </div>
        <button class="text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer">
          <span>${state.explainerOpen ? "Hide Guide" : "Show Guide"}</span>
          <svg class="w-4 h-4 transition-transform ${state.explainerOpen ? "rotate-180" : ""}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/>
          </svg>
        </button>
      </div>
      ${state.explainerOpen ? `
        <div class="p-4 sm:p-5 grid md:grid-cols-3 gap-3 border-t border-slate-200 text-xs bg-white">
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="font-bold text-slate-900 uppercase tracking-wider text-[10px] mb-1">Purpose</div>
            <p class="text-slate-600 leading-relaxed">${esc(meta.purpose)}</p>
          </div>
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="font-bold text-slate-900 uppercase tracking-wider text-[10px] mb-1">Engine Transparency</div>
            <p class="text-slate-600 leading-relaxed">${esc(meta.aiVsRule)}</p>
          </div>
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div class="font-bold text-slate-900 uppercase tracking-wider text-[10px] mb-1">Action Checklist</div>
            <ol class="list-decimal pl-4 space-y-1 text-slate-600">
              ${meta.workflow.map((w) => `<li>${esc(w)}</li>`).join("")}
            </ol>
          </div>
        </div>
      ` : ""}
    `;
  }

  function renderFooterNav() {
    const state = S();
    const prevBtn = document.getElementById("prev-step-btn");
    const nextBtn = document.getElementById("next-step-btn");
    const nextLabel = document.getElementById("next-step-label");
    const stepNumEl = document.getElementById("footer-step-num");
    if (!prevBtn || !nextBtn) return;

    prevBtn.disabled = state.currentStep === 1;
    nextBtn.disabled = state.currentStep === 7;
    if (stepNumEl) stepNumEl.textContent = String(state.currentStep);
    if (nextLabel) {
      nextLabel.textContent = state.currentStep < 7
        ? `Next: ${state.STEPS_META[state.currentStep].shortTitle}`
        : "Workflow Complete";
    }
  }

  function renderStepView() {
    const state = S();
    const container = document.getElementById("step-view-container");
    if (!container) return;

    const p = state.activeProject;
    const f = (state.currentStep === 6 && state.simDraft)
      ? S().computeLocalFeasibility(p, state.simDraft)
      : S().computeLocalFeasibility(p);

    switch (state.currentStep) {
      case 1: container.innerHTML = renderStep1(p, f); break;
      case 2: container.innerHTML = renderStep2(p, f); break;
      case 3: container.innerHTML = renderStep3(p, f); break;
      case 4: container.innerHTML = renderStep4(p, f); break;
      case 5: container.innerHTML = renderStep5(p, f); break;
      case 6: container.innerHTML = renderStep6(p, f); break;
      case 7: container.innerHTML = renderStep7(p, f); break;
    }
  }

  // ---------------------------------------------------------------------------
  // STEP 1: CLIENT REQUEST INTAKE
  // ---------------------------------------------------------------------------
  function renderStep1(p, f) {
    const state = S();
    const bench = f.benchmark;
    const isReadOnlySample = Boolean(p.is_sample);

    return `
      <div class="grid lg:grid-cols-3 gap-6">
        <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-base font-bold text-slate-900">Client Request Intake</h3>
              <p class="text-xs text-slate-500">Enter the raw client message, financial constraints, and delivery assumptions.</p>
            </div>
            ${isReadOnlySample ? `
              <button onclick="cloneActiveSample()" class="px-3 py-1.5 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 text-xs font-semibold hover:bg-teal-100 cursor-pointer">
                Clone Sample to Edit
              </button>
            ` : ""}
          </div>

          <div class="grid sm:grid-cols-2 gap-4">
            <div>
              <label for="intake-title" class="block text-xs font-semibold text-slate-700 mb-1.5">Project Title *</label>
              <input id="intake-title" type="text" value="${esc(p.title)}" ${isReadOnlySample ? "disabled" : ""}
                placeholder="e.g., UrbanWeave E-Commerce Storefront"
                oninput="updateDraftField('title', this.value)"
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
            <div>
              <label for="intake-client" class="block text-xs font-semibold text-slate-700 mb-1.5">Client Name / Company *</label>
              <input id="intake-client" type="text" value="${esc(p.client_name)}" ${isReadOnlySample ? "disabled" : ""}
                placeholder="e.g., Aarav (UrbanWeave)"
                oninput="updateDraftField('client_name', this.value)"
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
          </div>

          <div>
            <label for="intake-context" class="block text-xs font-semibold text-slate-700 mb-1.5">Project Context &amp; Platform</label>
            <input id="intake-context" type="text" value="${esc(p.project_context)}" ${isReadOnlySample ? "disabled" : ""}
              placeholder="e.g., B2B SaaS MVP, D2C E-Commerce Web App, Internal Operations Portal"
              oninput="updateDraftField('project_context', this.value)"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
          </div>

          <div>
            <label for="intake-raw-text" class="block text-xs font-semibold text-slate-700 mb-1.5">Raw Client Requirements (WhatsApp, Email, Brief) *</label>
            <textarea id="intake-raw-text" rows="5" ${isReadOnlySample ? "disabled" : ""}
              placeholder="Paste the exact client message here (minimum 15 characters)..."
              oninput="updateDraftField('raw_text', this.value)"
              class="w-full p-4 rounded-xl border border-slate-300 text-sm leading-relaxed bg-slate-50/50 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">${esc(p.raw_text)}</textarea>
          </div>

          <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label for="intake-budget" class="block text-xs font-semibold text-slate-700 mb-1.5">Offered Budget (${esc(f.currency_symbol)})</label>
              <input id="intake-budget" type="number" min="0" value="${esc(p.offered_budget)}" ${isReadOnlySample ? "disabled" : ""}
                oninput="updateDraftField('offered_budget', Math.max(0, Number(this.value)))"
                class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
            <div>
              <label for="intake-deadline" class="block text-xs font-semibold text-slate-700 mb-1.5">Requested Deadline (Days)</label>
              <input id="intake-deadline" type="number" min="1" max="730" value="${esc(p.deadline_days)}" ${isReadOnlySample ? "disabled" : ""}
                oninput="updateDraftField('deadline_days', Math.max(1, parseInt(this.value || '1', 10)))"
                class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
            <div>
              <label for="intake-tier" class="block text-xs font-semibold text-slate-700 mb-1.5">Experience Tier</label>
              <select id="intake-tier" ${isReadOnlySample ? "disabled" : ""}
                onchange="updateDraftField('experience_tier', this.value)"
                class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">
                <option value="junior" ${p.experience_tier === "junior" ? "selected" : ""}>Junior (${fmt(bench.tiers.junior.rate, p.currency)}/hr)</option>
                <option value="mid" ${p.experience_tier === "mid" ? "selected" : ""}>Mid-Level (${fmt(bench.tiers.mid.rate, p.currency)}/hr)</option>
                <option value="senior" ${p.experience_tier === "senior" ? "selected" : ""}>Senior (${fmt(bench.tiers.senior.rate, p.currency)}/hr)</option>
              </select>
            </div>
            <div>
              <label for="intake-hours-day" class="block text-xs font-semibold text-slate-700 mb-1.5">Available Hrs / Day</label>
              <input id="intake-hours-day" type="number" min="1" max="16" step="0.5" value="${esc(p.available_hours_per_day)}" ${isReadOnlySample ? "disabled" : ""}
                oninput="updateDraftField('available_hours_per_day', Math.max(1, Math.min(16, Number(this.value || 6.5))))"
                class="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
          </div>

          <div class="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div class="text-xs text-slate-500">
              ${state.systemStatus.llm_configured
                ? `Will analyze via server-side <strong>${esc(state.systemStatus.llm_provider)}</strong>.`
                : "Server LLM key not set — will run deterministic <strong>Heuristic Fallback</strong>."}
            </div>
            <div class="flex flex-wrap items-center gap-2">
              ${!isReadOnlySample ? `
                <button onclick="saveProjectOnly()" ${state.busy.saving ? "disabled" : ""}
                  class="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50">
                  ${state.busy.saving ? "Saving..." : (p.id ? "Save Project Details" : "Save Draft Project")}
                </button>
                <button onclick="saveAndAnalyzeProject()" ${state.busy.analyzing ? "disabled" : ""}
                  class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:opacity-60">
                  ${state.busy.analyzing
                    ? `<svg class="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg><span>Analyzing Scope...</span>`
                    : `<span>Save &amp; Extract Requirements →</span>`
                  }
                </button>
              ` : `
                <button onclick="goToStep(2)" class="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer">
                  Inspect Demo Sample →
                </button>
              `}
            </div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between space-y-5">
          <div class="space-y-4">
            <span class="inline-flex px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-mono font-bold">
              SCOPEPILOT WORKFLOW
            </span>
            <h3 class="text-base font-bold text-slate-900 leading-snug">Evaluate Before You Commit</h3>
            <p class="text-xs text-slate-600 leading-relaxed">
              Vague client messages hide expensive engineering dependencies. ScopePilot isolates facts from assumptions before you quote a price or deadline.
            </p>
            <ul class="space-y-2.5 text-xs text-slate-700">
              <li class="flex items-start gap-2">
                <span class="text-teal-600 font-bold">1.</span>
                <span><strong>Quote-Grounded Parsing:</strong> Verifies every extracted item against the client's actual words.</span>
              </li>
              <li class="flex items-start gap-2">
                <span class="text-amber-600 font-bold">2.</span>
                <span><strong>Explicit Buffers:</strong> Adds integration, QA (15%), deployment, revision (10%), and ambiguity buffers.</span>
              </li>
              <li class="flex items-start gap-2">
                <span class="text-emerald-600 font-bold">3.</span>
                <span><strong>Baseline Protection:</strong> Locks confirmed scope and catches mid-project scope creep.</span>
              </li>
            </ul>
          </div>

          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div class="text-slate-500 font-mono text-[10px] uppercase">Rate Reference Dataset</div>
            <div class="font-semibold text-slate-900">${esc(bench.region)}</div>
            <div class="text-slate-500">${esc(bench.note)}</div>
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 2: AI REQUIREMENT INTELLIGENCE
  // ---------------------------------------------------------------------------
  function renderStep2(p, f) {
    const reqs = p.requirements || [];
    const constraints = p.constraints || [];

    return `
      <div class="grid lg:grid-cols-12 gap-6">
        <div class="lg:col-span-5 space-y-4">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-slate-900">Source Client Message</h3>
              <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">Verbatim Reference</span>
            </div>
            <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">${esc(p.raw_text || "No client message entered yet.")}</div>
            <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <div class="font-bold text-slate-900">Extraction Source</div>
              <div class="font-mono text-[11px] text-teal-800">${esc(p.extraction_source)}</div>
              ${p.extraction_notes ? `<div class="text-[11px] text-slate-500">${esc(p.extraction_notes)}</div>` : ""}
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 class="text-sm font-bold text-slate-900">Detected Project Constraints (${constraints.length})</h3>
            ${constraints.length > 0 ? `
              <ul class="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                ${constraints.map((c) => `<li>${esc(c)}</li>`).join("")}
              </ul>
            ` : `
              <p class="text-xs text-slate-500">No explicit constraints extracted yet.</p>
            `}
          </div>
        </div>

        <div class="lg:col-span-7 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Extracted Requirements, Deliverables &amp; Dependencies (${reqs.length})</h3>
              <p class="text-xs text-slate-500">Vague phrases stay Unclear and missing specs stay Missing—never silently confirmed.</p>
            </div>
            ${!p.is_sample && p.id ? `
              <button onclick="reRunAnalysis()" ${S().busy.analyzing ? "disabled" : ""}
                class="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50">
                ${S().busy.analyzing ? "Extracting..." : "Re-Run Extraction"}
              </button>
            ` : ""}
          </div>

          ${reqs.length === 0 ? `
            <div class="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
              <div class="text-sm font-bold text-slate-900">No requirements extracted yet</div>
              <p class="text-xs text-slate-500">Return to Step 1 and click "Save &amp; Extract Requirements" to parse the client request.</p>
              <button onclick="goToStep(1)" class="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer">Go to Step 1</button>
            </div>
          ` : reqs.map((req, idx) => {
            const stBadge = req.status === "confirmed"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : req.status === "missing"
                ? "bg-rose-50 text-rose-800 border-rose-200"
                : "bg-amber-50 text-amber-800 border-amber-200";
            return `
              <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="w-6 h-6 rounded-lg bg-slate-900 text-white font-mono text-xs flex items-center justify-center font-bold">${idx + 1}</span>
                    <h4 class="font-bold text-sm text-slate-900">${esc(req.title)}</h4>
                    <span class="text-[10px] font-mono uppercase px-2 py-0.5 rounded border ${stBadge}">${esc(req.status)}</span>
                    <span class="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600">${esc(req.category || "feature")}</span>
                  </div>
                  <span class="font-mono text-xs px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200">
                    ${req.base_hours}h dev + ${req.dep_buffer}h dep
                  </span>
                </div>
                ${req.description ? `<p class="text-xs text-slate-600">${esc(req.description)}</p>` : ""}
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs bg-teal-50/70 border-l-4 border-teal-500 px-3 py-2 rounded-r-lg text-teal-950 font-mono">
                  <span>Quote: ${esc(req.quote)}</span>
                  <span class="text-[10px] px-2 py-0.5 rounded ${req.quote_verified ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}">
                    ${req.quote_verified ? "✓ Verbatim Verified" : (req.status === "missing" ? "Omitted by Client" : "Unverified / Paraphrased")}
                  </span>
                </div>
                <div class="text-xs text-slate-600">
                  <strong class="text-slate-800">Dependency / Risk Note:</strong> ${esc(req.dependency_note)}
                </div>
              </div>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 3: CLASSIFICATION & HUMAN REVIEW
  // ---------------------------------------------------------------------------
  function renderStep3(p, f) {
    const reqs = p.requirements || [];
    const readOnly = Boolean(p.is_sample || !p.id);
    const statusBadge = {
      confirmed: { label: "CONFIRMED", cls: "bg-emerald-50 text-emerald-800 border-emerald-300" },
      unclear: { label: "UNCLEAR", cls: "bg-amber-50 text-amber-800 border-amber-300" },
      missing: { label: "MISSING", cls: "bg-rose-50 text-rose-800 border-rose-300" },
    };

    return `
      <div class="space-y-5">
        <div class="grid sm:grid-cols-3 gap-4">
          <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div class="text-xs font-bold text-emerald-900 uppercase">Confirmed</div>
              <div class="text-xs text-emerald-700 mt-0.5">Eligible for locked v1 brief</div>
            </div>
            <div class="text-2xl font-extrabold font-mono text-emerald-900">${f.counts.confirmed}</div>
          </div>
          <div class="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div class="text-xs font-bold text-amber-900 uppercase">Unclear</div>
              <div class="text-xs text-amber-700 mt-0.5">Ambiguous; needs clarification</div>
            </div>
            <div class="text-2xl font-extrabold font-mono text-amber-900">${f.counts.unclear}</div>
          </div>
          <div class="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div class="text-xs font-bold text-rose-900 uppercase">Missing</div>
              <div class="text-xs text-rose-700 mt-0.5">Unmentioned critical specs</div>
            </div>
            <div class="text-2xl font-extrabold font-mono text-rose-900">${f.counts.missing}</div>
          </div>
        </div>

        <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Human Verification &amp; Effort Tuning</h3>
              <p class="text-xs text-slate-500">Click status pills to reclassify, adjust dev/dependency hours, or add missing deliverables.</p>
            </div>
            ${readOnly ? `
              <span class="text-xs font-mono px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
                ${p.is_sample ? "Clone sample to edit & save" : "Save project in Step 1 to edit"}
              </span>
            ` : `
              <span class="text-xs font-mono px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                Persists to Database
              </span>
            `}
          </div>

          <div class="divide-y divide-slate-200">
            ${reqs.length === 0 ? `
              <div class="p-8 text-center text-xs text-slate-500">No requirements yet. Extract requirements in Step 1 or add one below.</div>
            ` : reqs.map((req) => {
              const st = statusBadge[req.status] || statusBadge.unclear;
              return `
                <div class="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60 transition">
                  <div class="space-y-1 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <button ${readOnly ? "disabled" : ""} onclick="cycleRequirementStatus('${esc(req.id)}')"
                        class="px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${st.cls}">
                        ${st.label} ↻
                      </button>
                      <span class="font-bold text-sm text-slate-900">${esc(req.title)}</span>
                    </div>
                    <p class="text-xs text-slate-500 font-mono">Quote: ${esc(req.quote)}</p>
                    <p class="text-xs text-slate-600">${esc(req.dependency_note)}</p>
                  </div>

                  <div class="flex flex-wrap items-center gap-2.5 shrink-0">
                    <div class="flex items-center border border-slate-300 rounded-xl bg-white overflow-hidden">
                      <button ${readOnly ? "disabled" : ""} onclick="adjustRequirementHours('${esc(req.id)}', -2)" class="px-2.5 py-1.5 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">−</button>
                      <span class="px-2.5 py-1.5 text-xs font-mono font-semibold text-slate-900">${req.base_hours}h dev</span>
                      <button ${readOnly ? "disabled" : ""} onclick="adjustRequirementHours('${esc(req.id)}', 2)" class="px-2.5 py-1.5 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">+</button>
                    </div>
                    <div class="flex items-center border border-slate-300 rounded-xl bg-white overflow-hidden">
                      <button ${readOnly ? "disabled" : ""} onclick="adjustRequirementBuffer('${esc(req.id)}', -1)" class="px-2 py-1.5 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">−</button>
                      <span class="px-2.5 py-1.5 text-xs font-mono text-slate-700">+${req.dep_buffer}h dep</span>
                      <button ${readOnly ? "disabled" : ""} onclick="adjustRequirementBuffer('${esc(req.id)}', 1)" class="px-2 py-1.5 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">+</button>
                    </div>
                    ${!readOnly ? `
                      <button onclick="removeRequirement('${esc(req.id)}')" title="Remove requirement"
                        class="p-2 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-500 hover:text-rose-600 transition cursor-pointer">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                      </button>
                    ` : ""}
                  </div>
                </div>
              `;
            }).join("")}
          </div>

          ${!readOnly ? `
            <div class="p-4 sm:px-5 bg-slate-50 border-t border-slate-200 space-y-2">
              <div class="text-xs font-bold text-slate-700">+ Add Requirement or Hidden Dependency</div>
              <div class="grid sm:grid-cols-12 gap-2.5">
                <input id="new-req-title" type="text" placeholder="e.g., GST Invoice PDF Generation"
                  class="sm:col-span-5 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                <input id="new-req-dep" type="text" placeholder="Dependency note (optional)"
                  class="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                <input id="new-req-hours" type="number" value="8" min="1" max="300"
                  class="sm:col-span-1 px-2.5 py-2 rounded-xl border border-slate-300 text-xs font-mono bg-white" />
                <select id="new-req-status" class="sm:col-span-2 px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white">
                  <option value="confirmed">Confirmed</option>
                  <option value="unclear">Unclear</option>
                  <option value="missing">Missing</option>
                </select>
                <button onclick="submitNewRequirement()" class="sm:col-span-1 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer">
                  Add
                </button>
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 4: FINANCIAL & TIMELINE FEASIBILITY
  // ---------------------------------------------------------------------------
  function renderStep4(p, f) {
    const toneBox = {
      emerald: "bg-emerald-50 border-emerald-200 text-emerald-950",
      amber: "bg-amber-50 border-amber-200 text-amber-950",
      rose: "bg-rose-50 border-rose-200 text-rose-950",
    };
    const tonePill = {
      emerald: "bg-emerald-600 text-white",
      amber: "bg-amber-600 text-white",
      rose: "bg-rose-600 text-white",
    };

    const tlTone = f.timeline.tone;
    const bgTone = f.budget_status.tone;
    const readOnly = Boolean(p.is_sample || !p.id);

    return `
      <div class="space-y-6">
        <!-- Top 3 Verdict Cards -->
        <div class="grid md:grid-cols-3 gap-4">
          <div class="rounded-2xl border p-5 space-y-2 ${toneBox[bgTone]}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold uppercase tracking-wider opacity-80">Financial Feasibility</span>
              <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${tonePill[bgTone]}">${esc(f.budget_status.label)}</span>
            </div>
            <div class="text-2xl font-extrabold font-mono">
              ${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}
            </div>
            <div class="text-xs font-medium">
              Client Offered: <strong>${fmt(f.cost.offered_budget, f.currency)}</strong>
              <span class="opacity-75"> (Expected: ${fmt(f.cost.expected, f.currency)})</span>
            </div>
            <p class="text-xs opacity-90 pt-1">${esc(f.budget_status.desc)}</p>
          </div>

          <div class="rounded-2xl border p-5 space-y-2 ${toneBox[tlTone]}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold uppercase tracking-wider opacity-80">Timeline Feasibility</span>
              <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${tonePill[tlTone]}">${esc(f.timeline.classification)}</span>
            </div>
            <div class="text-2xl font-extrabold font-mono">
              ~${f.timeline.realistic_calendar_days} Calendar Days
            </div>
            <div class="text-xs font-medium">
              Requested: <strong>${f.timeline.requested_days} Days</strong> (${f.timeline.dev_working_days} dev + ${f.timeline.feedback_qa_days} QA/feedback working days)
            </div>
            <p class="text-xs opacity-90 pt-1">${esc(f.timeline.reason)}</p>
          </div>

          <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-2 shadow-xs">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Deal Health Score</span>
              <span class="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-amber-50 text-amber-800 border border-amber-200">DETERMINISTIC</span>
            </div>
            <div class="flex items-baseline gap-2">
              <span class="text-3xl font-extrabold font-mono text-slate-900">${f.deal_score}</span>
              <span class="text-sm font-mono text-slate-400">/ 100</span>
            </div>
            <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div class="h-full rounded-full ${f.deal_score >= 75 ? "bg-emerald-500" : f.deal_score >= 50 ? "bg-amber-500" : "bg-rose-500"}" style="width: ${f.deal_score}%"></div>
            </div>
            <p class="text-xs text-slate-600 pt-1">
              Total Effort Range: <strong>${f.hours.min} – ${f.hours.max} hrs</strong> (Expected: ${f.hours.expected}h)
            </p>
          </div>
        </div>

        <!-- Explicit Effort Breakdown & Benchmark Transparency -->
        <div class="grid lg:grid-cols-2 gap-6">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-slate-900">Transparent Effort &amp; Buffer Breakdown</h3>
              <span class="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">Illustrative Estimate</span>
            </div>
            <div class="rounded-xl border border-slate-200 bg-slate-50 divide-y divide-slate-200 text-xs font-mono">
              <div class="px-4 py-2.5 flex justify-between"><span>Base Development Hours (${f.counts.active} active items)</span><strong>${f.hours.base_dev} hrs</strong></div>
              <div class="px-4 py-2.5 flex justify-between"><span>+ Integration &amp; Dependency Buffer</span><strong>+${f.hours.integration_buffer} hrs</strong></div>
              <div class="px-4 py-2.5 flex justify-between"><span>+ Testing &amp; QA Buffer (${f.assumptions.testing_qa_pct}%)</span><strong>+${f.hours.testing_qa} hrs</strong></div>
              <div class="px-4 py-2.5 flex justify-between"><span>+ Deployment &amp; Handover Buffer</span><strong>+${f.hours.deployment_handover} hrs</strong></div>
              <div class="px-4 py-2.5 flex justify-between"><span>+ Revision Buffer (${f.assumptions.revision_buffer_pct}% of dev)</span><strong>+${f.hours.revision_buffer} hrs</strong></div>
              <div class="px-4 py-2.5 flex justify-between bg-white"><span>× Tier Speed Factor (${esc(f.assumptions.experience_tier)})</span><strong>×${f.assumptions.speed_factor}</strong></div>
              <div class="px-4 py-2.5 flex justify-between bg-white"><span>× Ambiguity Multiplier (${f.counts.active_unconfirmed} unconfirmed × 6%)</span><strong>×${f.hours.ambiguity_multiplier.toFixed(2)}</strong></div>
              <div class="px-4 py-3 flex justify-between bg-slate-900 text-white font-bold text-sm rounded-b-xl">
                <span>Expected Effort (Range)</span>
                <span>${f.hours.expected} hrs (${f.hours.min}–${f.hours.max}h)</span>
              </div>
            </div>
            <div class="text-xs text-slate-600 space-y-1">
              <div><strong>Assumptions:</strong> ${f.assumptions.available_hours_per_day} productive hrs/day, ${esc(f.assumptions.workweek_ratio)}, rate ${fmt(f.assumptions.hourly_rate, f.currency)}/hr.</div>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-slate-900">Reference Rates vs. Custom Rate Override</h3>
                <p class="text-[11px] text-slate-500">Benchmarks below are illustrative reference values—override with your real hourly rate anytime.</p>
              </div>
              <span class="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                ${f.benchmark.benchmark_kind === "custom_override" ? "Custom Rate Active" : "Illustrative Reference"}
              </span>
            </div>

            <div class="overflow-x-auto border border-slate-200 rounded-xl">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th class="px-3.5 py-2.5 font-semibold">Tier</th>
                    <th class="px-3.5 py-2.5 font-semibold">Reference Rate</th>
                    <th class="px-3.5 py-2.5 font-semibold">Speed</th>
                    <th class="px-3.5 py-2.5 font-semibold">Select</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200">
                  ${Object.entries(f.benchmark.tiers).map(([key, t]) => `
                    <tr class="${p.experience_tier === key ? "bg-teal-50/50 font-semibold" : ""}">
                      <td class="px-3.5 py-2.5">${esc(t.label)}</td>
                      <td class="px-3.5 py-2.5 font-mono">${fmt(t.rate, f.currency)}/hr</td>
                      <td class="px-3.5 py-2.5 font-mono">${t.speed_factor}x</td>
                      <td class="px-3.5 py-2.5">
                        ${p.experience_tier === key
                          ? `<span class="px-2 py-0.5 rounded bg-teal-600 text-white text-[10px] font-mono">ACTIVE</span>`
                          : `<button ${readOnly ? "disabled" : ""} onclick="selectExperienceTier('${key}')" class="text-teal-700 hover:underline cursor-pointer disabled:opacity-40">Use Tier</button>`
                        }
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>

            ${!readOnly ? `
              <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div class="text-xs">
                  <strong class="text-slate-900">Custom Hourly Rate (${esc(f.currency_symbol)}/hr):</strong>
                  <span class="text-slate-500 block text-[11px]">Optional override if your rate differs from illustrative reference</span>
                </div>
                <div class="flex items-center gap-2">
                  <input id="custom-rate-input" type="number" min="1" placeholder="Default" value="${p.custom_hourly_rate ?? ""}"
                    class="w-28 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono bg-white" />
                  <button onclick="applyCustomHourlyRate()" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">Apply</button>
                  ${p.custom_hourly_rate ? `<button onclick="clearCustomHourlyRate()" class="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-600 cursor-pointer">Reset</button>` : ""}
                </div>
              </div>
            ` : ""}
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 5: CLARIFICATION ENGINE (REAL ANSWERS)
  // ---------------------------------------------------------------------------
  function renderStep5(p, f) {
    const reqs = p.requirements || [];
    const unresolved = reqs.filter((r) => r.status === "unclear" || r.status === "missing");
    const answered = reqs.filter((r) => r.client_answer);
    const readOnly = Boolean(p.is_sample || !p.id);

    const priorityRank = { high: 0, medium: 1, low: 2 };
    const sortedUnresolved = [...unresolved].sort(
      (a, b) => (priorityRank[a.clarification_priority] ?? 1) - (priorityRank[b.clarification_priority] ?? 1)
    );

    const firstName = (p.client_name || "there").split(" ")[0];
    const clientMsg = `Hi ${firstName},\n\nThanks for sharing the requirements for ${p.title || "your project"}. Before we lock the final scope, timeline, and quote, could you clarify ${sortedUnresolved.length || "these"} quick points?\n\n` +
      (sortedUnresolved.length > 0
        ? sortedUnresolved.map((r, i) => `${i + 1}. [${r.title}] ${r.clarification_question}`).join("\n")
        : "All scope items are currently marked Confirmed. Ready to finalize the project brief!") +
      `\n\nOnce confirmed, I'll send the finalized deliverables brief and schedule.`;

    return `
      <div class="grid lg:grid-cols-12 gap-6">
        <div class="lg:col-span-7 space-y-4">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-slate-900">Prioritized Clarification Questions (${sortedUnresolved.length} Pending)</h3>
                <p class="text-xs text-slate-500">Enter actual client replies below to update requirement status and reduce ambiguity buffers.</p>
              </div>
            </div>

            ${sortedUnresolved.length > 0 ? `
              <div class="space-y-4">
                ${sortedUnresolved.map((r, idx) => {
                  const prioCls = r.clarification_priority === "high"
                    ? "bg-rose-100 text-rose-800"
                    : r.clarification_priority === "low"
                      ? "bg-slate-100 text-slate-700"
                      : "bg-amber-100 text-amber-800";
                  return `
                    <div class="p-4 rounded-xl border ${r.status === "missing" ? "border-rose-200 bg-rose-50/40" : "border-amber-200 bg-amber-50/40"} space-y-3">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-xs font-bold text-slate-900">Q${idx + 1}. ${esc(r.title)}</span>
                        <div class="flex items-center gap-1.5">
                          <span class="text-[10px] font-mono uppercase px-2 py-0.5 rounded ${prioCls}">${esc(r.clarification_priority || "medium")} priority</span>
                          <span class="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">${esc(r.status)}</span>
                        </div>
                      </div>
                      <p class="text-xs text-slate-800 font-medium">${esc(r.clarification_question)}</p>
                      <p class="text-[11px] text-slate-500">Why it matters: ${esc(r.dependency_note)}</p>

                      ${!readOnly ? `
                        <div class="pt-2 border-t border-slate-200/70 space-y-2">
                          <label class="block text-[11px] font-semibold text-slate-700">Client Answer</label>
                          <textarea id="answer-input-${esc(r.id)}" rows="2" placeholder="Paste or type the client's response here..."
                            class="w-full p-2.5 rounded-xl border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(r.client_answer || "")}</textarea>
                          <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex flex-wrap items-center gap-2">
                              <select id="answer-status-${esc(r.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs">
                                <option value="confirmed">Promote to Confirmed</option>
                                <option value="unclear">Keep Unclear (Needs Follow-up)</option>
                              </select>
                              <div class="flex items-center gap-1 text-xs">
                                <span class="text-slate-500">Hours:</span>
                                <input id="answer-hours-${esc(r.id)}" type="number" min="1" max="300" value="${esc(r.base_hours)}"
                                  class="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white font-mono text-xs" />
                              </div>
                            </div>
                            <button onclick="submitClarificationAnswer('${esc(r.id)}')"
                              class="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer">
                              Save Answer &amp; Update
                            </button>
                          </div>
                        </div>
                      ` : `
                        <div class="text-[11px] text-amber-800 font-medium">Clone this sample or save a project to record client answers.</div>
                      `}
                    </div>
                  `;
                }).join("")}
              </div>
            ` : `
              <div class="p-6 rounded-xl bg-emerald-50 border border-emerald-200 text-center space-y-1.5">
                <div class="text-sm font-bold text-emerald-950">All Requirements Confirmed</div>
                <p class="text-xs text-emerald-800">Ambiguity risk multiplier is <strong>1.00x</strong>. Every included deliverable is ready for the formal Project Brief.</p>
              </div>
            `}
          </div>

          ${answered.length > 0 ? `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h3 class="text-sm font-bold text-slate-900">Recorded Client Answers (${answered.length})</h3>
              <div class="space-y-2">
                ${answered.map((r) => `
                  <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div class="flex items-center justify-between">
                      <strong class="text-slate-900">${esc(r.title)}</strong>
                      <span class="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 uppercase">${esc(r.status)}</span>
                    </div>
                    <div class="text-slate-600"><strong>Q:</strong> ${esc(r.clarification_question)}</div>
                    <div class="text-teal-900 bg-teal-50 px-2.5 py-1.5 rounded-lg border border-teal-100"><strong>Client Answer:</strong> ${esc(r.client_answer)}</div>
                  </div>
                `).join("")}
              </div>
            </div>
          ` : ""}
        </div>

        <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between space-y-4 h-fit">
          <div class="space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-bold text-slate-900">Ready-to-Send Client Message</h3>
              <button onclick="copyFromElement('client-msg-preview', 'Clarification message copied!')"
                class="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer">
                Copy Message
              </button>
            </div>
            <textarea id="client-msg-preview" rows="12"
              class="w-full p-3.5 rounded-xl border border-slate-300 bg-slate-50 text-xs leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(clientMsg)}</textarea>
          </div>
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
            Send these prioritized questions before quoting a fixed price. Recording answers directly updates your effort buffers and eligible brief deliverables.
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 6: PROJECT REALITY SIMULATOR
  // ---------------------------------------------------------------------------
  function renderStep6(p, f) {
    const state = S();
    const sim = state.simDraft || {
      offered_budget: p.offered_budget,
      deadline_days: p.deadline_days,
      available_hours_per_day: p.available_hours_per_day,
      experience_tier: p.experience_tier,
      includedSet: new Set((p.requirements || []).filter((r) => r.included).map((r) => r.id)),
    };
    const readOnly = Boolean(p.is_sample || !p.id);
    const alts = p.feasibility?.alternatives || f.alternatives || [];

    const toneText = {
      emerald: "text-emerald-700",
      amber: "text-amber-700",
      rose: "text-rose-700",
    };

    return `
      <div class="space-y-6">
        <!-- Trade-Off Parameters Bar -->
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-bold text-slate-900">Reality Simulator Parameters</h3>
              <p class="text-xs text-slate-500">Adjust budget, deadline, daily hours, and deliverables to test feasible deals in real time.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <button onclick="resetSimulatorDraft()" class="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                Reset
              </button>
              ${!readOnly ? `
                <button onclick="persistSimulation()" ${state.busy.simulating ? "disabled" : ""}
                  class="px-4 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50">
                  ${state.busy.simulating ? "Saving..." : "Save Simulation to Project"}
                </button>
              ` : ""}
            </div>
          </div>

          <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
            <div>
              <div class="flex justify-between text-xs mb-1">
                <label class="font-semibold text-slate-700">Budget (${esc(f.currency_symbol)})</label>
                <span id="sim-budget-label" class="font-mono font-bold text-slate-900">${fmt(sim.offered_budget, f.currency)}</span>
              </div>
              <input type="number" min="0" value="${esc(sim.offered_budget)}"
                oninput="updateSimField('offered_budget', Math.max(0, Number(this.value || 0)))"
                class="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono" />
            </div>
            <div>
              <div class="flex justify-between text-xs mb-1">
                <label class="font-semibold text-slate-700">Deadline (Days)</label>
                <span id="sim-deadline-label" class="font-mono font-bold text-slate-900">${sim.deadline_days} days</span>
              </div>
              <input type="range" min="3" max="90" value="${esc(sim.deadline_days)}"
                oninput="updateSimField('deadline_days', Number(this.value))"
                class="w-full cursor-pointer" />
            </div>
            <div>
              <div class="flex justify-between text-xs mb-1">
                <label class="font-semibold text-slate-700">Available Hours / Day</label>
                <span id="sim-hours-label" class="font-mono font-bold text-slate-900">${sim.available_hours_per_day}h/day</span>
              </div>
              <input type="range" min="2" max="12" step="0.5" value="${esc(sim.available_hours_per_day)}"
                oninput="updateSimField('available_hours_per_day', Number(this.value))"
                class="w-full cursor-pointer" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Experience Tier</label>
              <select onchange="updateSimField('experience_tier', this.value)"
                class="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white">
                <option value="junior" ${sim.experience_tier === "junior" ? "selected" : ""}>Junior</option>
                <option value="mid" ${sim.experience_tier === "mid" ? "selected" : ""}>Mid-Level</option>
                <option value="senior" ${sim.experience_tier === "senior" ? "selected" : ""}>Senior</option>
              </select>
            </div>
          </div>
        </div>

        <div class="grid lg:grid-cols-12 gap-6">
          <!-- Feature Toggles -->
          <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 divide-y divide-slate-200 shadow-xs overflow-hidden">
            <div class="px-5 py-3 bg-slate-50 text-xs font-bold text-slate-700 flex justify-between">
              <span>Toggle Deliverables in v1 Scope</span>
              <span>Base + Dep Effort</span>
            </div>
            ${(p.requirements || []).map((req) => {
              const checked = sim.includedSet.has(req.id);
              const hrs = Math.round((Number(req.base_hours) + Number(req.dep_buffer)) * f.assumptions.speed_factor);
              const cost = hrs * f.assumptions.hourly_rate;
              return `
                <label class="p-4 px-5 flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-50 transition ${!checked ? "opacity-55 bg-slate-50/40" : ""}">
                  <div class="flex items-start gap-3">
                    <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleSimRequirement('${esc(req.id)}')"
                      class="mt-1 w-4 h-4 rounded text-teal-600 focus:ring-teal-500 cursor-pointer" />
                    <div>
                      <div class="text-sm font-bold text-slate-900 ${!checked ? "line-through" : ""}">${esc(req.title)}</div>
                      <div class="text-xs text-slate-500">${esc(req.dependency_note)}</div>
                    </div>
                  </div>
                  <div class="text-right font-mono shrink-0">
                    <div class="text-xs font-bold text-slate-900">${fmt(cost, f.currency)}</div>
                    <div class="text-[11px] text-slate-500">~${hrs} hrs</div>
                  </div>
                </label>
              `;
            }).join("")}
          </div>

          <!-- Real-Time Simulation Output -->
          <div class="lg:col-span-5 space-y-4">
            <div id="sim-outcome-panel">${renderSimOutcomeCard(f, sim)}</div>

            <!-- Achievable Alternatives -->
            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-700">Achievable Alternatives</h4>
              ${alts.length > 0 ? alts.map((alt) => `
                <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <strong class="text-slate-900">${esc(alt.title)}</strong>
                    <button onclick="applyAlternative('${esc(alt.key)}')"
                      class="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer">
                      Apply
                    </button>
                  </div>
                  <p class="text-slate-600">${esc(alt.summary)}</p>
                  <div class="font-mono text-[11px] text-slate-700">
                    ${fmt(alt.min_cost, f.currency)}–${fmt(alt.max_cost, f.currency)} • ~${alt.realistic_calendar_days} days (${esc(alt.timeline_classification)})
                  </div>
                </div>
              `).join("") : `
                <p class="text-xs text-slate-500">Alternatives appear after requirements are extracted.</p>
              `}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderSimOutcomeCard(f, sim) {
    const toneText = {
      emerald: "text-emerald-700",
      amber: "text-amber-700",
      rose: "text-rose-700",
    };
    return `
      <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
        <div class="flex items-center justify-between">
          <span class="text-xs font-mono font-bold uppercase tracking-wider text-slate-500">Simulated Outcome</span>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${f.deal_score >= 75 ? "bg-emerald-100 text-emerald-800" : f.deal_score >= 50 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"}">
            Deal Score: ${f.deal_score}/100
          </span>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div class="text-[11px] text-slate-500">Simulated Cost Range</div>
            <div class="text-sm sm:text-base font-extrabold font-mono text-slate-900 mt-0.5">${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}</div>
            <div class="text-[11px] text-slate-500 mt-1">Target: ${fmt(sim.offered_budget, f.currency)}</div>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div class="text-[11px] text-slate-500">Simulated Timeline</div>
            <div class="text-sm sm:text-base font-extrabold font-mono text-slate-900 mt-0.5">~${f.timeline.realistic_calendar_days} Days</div>
            <div class="text-[11px] text-slate-500 mt-1">Target: ${sim.deadline_days} Days</div>
          </div>
        </div>

        <div class="space-y-2 text-xs">
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <span class="text-slate-600">Budget Status</span>
            <strong class="${toneText[f.budget_status.tone]}">${esc(f.budget_status.label)}</strong>
          </div>
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <span class="text-slate-600">Timeline Status</span>
            <strong class="${toneText[f.timeline.tone]}">${esc(f.timeline.classification)}</strong>
          </div>
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <span class="text-slate-600">Effort (w/ QA &amp; Revision Buffers)</span>
            <strong class="font-mono text-slate-900">${f.hours.min}–${f.hours.max} hrs</strong>
          </div>
        </div>
      </div>
    `;
  }

  function updateSimulatorLiveView() {
    const state = S();
    const p = state.activeProject;
    const sim = state.simDraft;
    if (!p || !sim) return;
    const f = S().computeLocalFeasibility(p, sim);
    const budgetLbl = document.getElementById("sim-budget-label");
    const deadlineLbl = document.getElementById("sim-deadline-label");
    const hoursLbl = document.getElementById("sim-hours-label");
    const outcomeEl = document.getElementById("sim-outcome-panel");
    if (budgetLbl) budgetLbl.textContent = fmt(sim.offered_budget, f.currency);
    if (deadlineLbl) deadlineLbl.textContent = `${sim.deadline_days} days`;
    if (hoursLbl) hoursLbl.textContent = `${sim.available_hours_per_day}h/day`;
    if (outcomeEl) outcomeEl.innerHTML = renderSimOutcomeCard(f, sim);
  }

  // ---------------------------------------------------------------------------
  // STEP 7: EDITABLE PROJECT BRIEF & SCOPE CHANGE GUARDIAN
  // ---------------------------------------------------------------------------
  function renderStep7(p, f) {
    const state = S();
    const readOnly = Boolean(p.is_sample || !p.id);
    const reqs = p.requirements || [];
    const confirmedDeliverables = reqs.filter((r) => r.included && r.status === "confirmed");
    const unresolvedItems = reqs.filter((r) => r.status !== "confirmed");
    const deferredConfirmed = reqs.filter((r) => !r.included && r.status === "confirmed");
    const resp = p.responsibilities || { client: [], developer: [] };
    const latestBaseline = p.baselines?.length ? p.baselines[p.baselines.length - 1] : null;
    const changes = p.scope_changes || [];

    const clsBadge = {
      "Already Included": "bg-emerald-100 text-emerald-900 border-emerald-200",
      "Clarification": "bg-teal-100 text-teal-900 border-teal-200",
      "Additional Scope": "bg-rose-100 text-rose-900 border-rose-200",
      "Needs Review": "bg-amber-100 text-amber-900 border-amber-200",
    };

    return `
      <div class="grid lg:grid-cols-12 gap-6">
        <!-- Left: Editable Project Brief -->
        <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-bold text-slate-900">Editable Project Scope Brief</h3>
                ${p.baseline_locked
                  ? `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-mono text-[10px] font-bold">LOCKED ${latestBaseline ? "v" + latestBaseline.version : ""}</span>`
                  : `<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">DRAFT</span>`
                }
              </div>
              <p class="text-xs text-slate-500">Edit sections below, save changes, export for your client, and lock the baseline.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2 no-print">
              <button onclick="exportBriefMarkdown()" class="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                Download .md
              </button>
              <button onclick="copyBriefMarkdown()" class="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                Copy MD
              </button>
              <button onclick="exportBriefJson()" class="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                JSON
              </button>
              <button onclick="window.print()" class="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                Print / PDF
              </button>
            </div>
          </div>

          <!-- Key Numbers Summary -->
          <div class="grid sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div>
              <div class="text-slate-500">Client / Project</div>
              <div class="font-bold text-slate-900 mt-0.5">${esc(p.client_name || "—")}</div>
            </div>
            <div>
              <div class="text-slate-500">Illustrative Cost Range</div>
              <div class="font-bold font-mono text-slate-900 mt-0.5">${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}</div>
            </div>
            <div>
              <div class="text-slate-500">Estimated Delivery</div>
              <div class="font-bold font-mono text-slate-900 mt-0.5">~${f.timeline.realistic_calendar_days} Calendar Days</div>
            </div>
          </div>

          <!-- Editable Overview -->
          <div class="space-y-1.5">
            <label for="brief-summary-input" class="block text-xs font-bold uppercase tracking-wider text-slate-700">Project Summary</label>
            <textarea id="brief-summary-input" rows="3" ${readOnly ? "disabled" : ""}
              class="w-full p-3 rounded-xl border border-slate-300 text-xs leading-relaxed bg-slate-50/40 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">${esc(p.brief_summary)}</textarea>
          </div>

          <!-- Confirmed Deliverables -->
          <div class="space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider text-emerald-800">Confirmed v1 Deliverables (${confirmedDeliverables.length})</h4>
            ${confirmedDeliverables.length > 0 ? `
              <ul class="space-y-2">
                ${confirmedDeliverables.map((r) => `
                  <li class="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div class="font-bold text-slate-900">✓ ${esc(r.title)}</div>
                      <div class="text-slate-600 mt-0.5">${esc(r.dependency_note)}</div>
                    </div>
                    <span class="font-mono text-emerald-900 font-semibold shrink-0">${r.base_hours + r.dep_buffer}h</span>
                  </li>
                `).join("")}
              </ul>
            ` : `
              <div class="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                No included requirements are marked <strong>Confirmed</strong> yet. Confirm items in Step 3 or Step 5 before locking.
              </div>
            `}
          </div>

          <!-- Unresolved Items -->
          <div class="space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider text-amber-800">Unresolved Items (${unresolvedItems.length})</h4>
            ${unresolvedItems.length > 0 ? `
              <ul class="space-y-1.5 text-xs text-amber-950 bg-amber-50/50 p-3.5 rounded-xl border border-amber-200 list-disc pl-5">
                ${unresolvedItems.map((r) => `<li><strong>${esc(r.title)}</strong> [${esc(r.status.toUpperCase())}] — ${esc(r.clarification_question)}</li>`).join("")}
              </ul>
            ` : `<p class="text-xs text-slate-500">None — all requirements are confirmed.</p>`}
          </div>

          <!-- Editable Exclusions, Constraints, Responsibilities, Acceptance Criteria -->
          <div class="grid sm:grid-cols-2 gap-4">
            <div class="space-y-1.5">
              <label for="brief-exclusions-input" class="block text-xs font-bold uppercase tracking-wider text-rose-800">Exclusions (1 per line)</label>
              <textarea id="brief-exclusions-input" rows="4" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-xl border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc([
                  ...deferredConfirmed.map((r) => `Deferred to Phase 2: ${r.title}`),
                  ...(p.exclusions || []),
                ].join("\n"))}</textarea>
            </div>
            <div class="space-y-1.5">
              <label for="brief-constraints-input" class="block text-xs font-bold uppercase tracking-wider text-slate-700">Dependencies &amp; Constraints (1 per line)</label>
              <textarea id="brief-constraints-input" rows="4" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-xl border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc((p.constraints || []).join("\n"))}</textarea>
            </div>
          </div>

          <div class="grid sm:grid-cols-2 gap-4">
            <div class="space-y-1.5">
              <label for="brief-client-resp" class="block text-xs font-bold uppercase tracking-wider text-slate-700">Client Responsibilities (1 per line)</label>
              <textarea id="brief-client-resp" rows="3" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-xl border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc((resp.client || []).join("\n"))}</textarea>
            </div>
            <div class="space-y-1.5">
              <label for="brief-dev-resp" class="block text-xs font-bold uppercase tracking-wider text-slate-700">Developer Responsibilities (1 per line)</label>
              <textarea id="brief-dev-resp" rows="3" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-xl border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc((resp.developer || []).join("\n"))}</textarea>
            </div>
          </div>

          <div class="space-y-1.5">
            <label for="brief-acceptance-input" class="block text-xs font-bold uppercase tracking-wider text-slate-700">Acceptance Criteria (1 per line)</label>
            <textarea id="brief-acceptance-input" rows="3" ${readOnly ? "disabled" : ""}
              class="w-full p-3 rounded-xl border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc((p.acceptance_criteria || []).join("\n"))}</textarea>
          </div>

          ${!readOnly ? `
            <div class="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
              <button onclick="saveBriefEdits()" class="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer">
                Save Brief Edits
              </button>
              <div class="flex items-center gap-3">
                ${latestBaseline ? `<span class="text-[11px] font-mono text-slate-500">Locked v${latestBaseline.version}</span>` : ""}
                <button onclick="lockProjectBaseline()"
                  class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition cursor-pointer">
                  ${p.baseline_locked ? "Re-Lock New Baseline Version" : "Lock & Approve Scope Baseline"}
                </button>
              </div>
            </div>
          ` : ""}
        </div>

        <!-- Right: Scope Change Guardian -->
        <div class="lg:col-span-5 space-y-4 no-print">
          <div class="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div class="flex items-center justify-between">
              <span class="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-mono font-bold">
                SCOPE CHANGE GUARDIAN
              </span>
              <span class="text-[11px] font-mono text-slate-500">
                ${state.systemStatus.llm_configured ? "AI Diff + Rule Impact" : "Heuristic Diff + Rule Impact"}
              </span>
            </div>

            <div>
              <h3 class="text-base font-bold text-slate-900">Evaluate Mid-Project Client Requests</h3>
              <p class="text-xs text-slate-600 mt-1 leading-relaxed">
                Compare new messages against your locked baseline. Requests are classified as <strong>Already Included</strong>, <strong>Clarification</strong>, <strong>Additional Scope</strong>, or <strong>Needs Review</strong>, and always require human approval before altering the baseline.
              </p>
            </div>

            ${!p.baseline_locked || readOnly ? `
              <div class="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                ${readOnly
                  ? "Clone this Demo Sample to your workspace and lock a baseline to run Scope Change Guardian."
                  : "<strong>Baseline Not Locked Yet:</strong> Confirm your v1 deliverables and click <em>Lock &amp; Approve Scope Baseline</em> on the left before checking scope changes."}
              </div>
            ` : `
              <div class="space-y-3">
                <div>
                  <label for="creep-input" class="block text-xs font-semibold text-slate-700 mb-1.5">New Client Message</label>
                  <textarea id="creep-input" rows="3" placeholder="Paste the client's follow-up request..."
                    oninput="ScopePilotState.scopeCreepInput = this.value"
                    class="w-full p-3 rounded-xl border border-slate-300 bg-slate-50 text-xs text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(state.scopeCreepInput)}</textarea>
                </div>
                <button onclick="submitScopeChangeCheck()" ${state.busy.checkingCreep ? "disabled" : ""}
                  class="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-60 text-white text-xs font-bold transition shadow-xs cursor-pointer">
                  ${state.busy.checkingCreep ? "Analyzing Against Locked Baseline..." : "Compare Against Locked Baseline"}
                </button>
              </div>
            `}
          </div>

          <!-- Scope Change History & Human Approval Queue -->
          ${changes.length > 0 ? `
            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h4 class="text-xs font-bold uppercase tracking-wider text-slate-700">Scope Change Requests (${changes.length})</h4>
              <div class="space-y-3">
                ${changes.map((c) => {
                  const badge = clsBadge[c.classification] || clsBadge["Needs Review"];
                  const statusColor = c.approval_status === "approved"
                    ? "bg-emerald-100 text-emerald-800"
                    : c.approval_status === "deferred"
                      ? "bg-amber-100 text-amber-800"
                      : c.approval_status === "rejected"
                        ? "bg-slate-200 text-slate-700"
                        : "bg-blue-50 text-blue-800 border border-blue-200";
                  return `
                    <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 text-xs">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="px-2 py-0.5 rounded border font-mono text-[10px] font-bold ${badge}">${esc(c.classification)}</span>
                        <span class="px-2 py-0.5 rounded font-mono text-[10px] uppercase ${statusColor}">${esc(c.approval_status)}</span>
                      </div>
                      <div class="p-2.5 rounded-lg bg-white border border-slate-200 text-slate-800 italic">"${esc(c.request_text)}"</div>
                      <p class="text-slate-700 leading-relaxed">${esc(c.explanation)}</p>
                      ${(c.detected_items_json || []).length > 0 ? `
                        <ul class="list-disc pl-4 text-slate-600 space-y-0.5">
                          ${c.detected_items_json.map((i) => `<li><strong>${esc(i.feature)}</strong> (+${i.extra_hours}h) — ${esc(i.rationale)}</li>`).join("")}
                        </ul>
                      ` : ""}
                      <div class="p-2.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-800 flex flex-wrap justify-between gap-1">
                        <span>Impact: +${c.extra_hours}h • ${fmt(c.extra_min_cost, p.currency)}–${fmt(c.extra_max_cost, p.currency)} • +${c.extra_days}d</span>
                        <span class="text-slate-400">${esc(c.analysis_source)}</span>
                      </div>
                      ${c.suggested_reply ? `
                        <div class="flex items-center justify-between gap-2">
                          <button onclick="copyScopeReply('${esc(c.id)}')"
                            class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer">
                            Copy Client Reply
                          </button>
                        </div>
                      ` : ""}
                      ${c.approval_status === "pending" && !readOnly ? `
                        <div class="pt-2 border-t border-slate-200 flex flex-wrap gap-2">
                          <button onclick="submitScopeDecision('${esc(c.id)}', 'approved')"
                            class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer">
                            Approve &amp; Update Baseline
                          </button>
                          <button onclick="submitScopeDecision('${esc(c.id)}', 'deferred')"
                            class="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer">
                            Defer to Phase 2
                          </button>
                          <button onclick="submitScopeDecision('${esc(c.id)}', 'rejected')"
                            class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer">
                            Reject
                          </button>
                        </div>
                      ` : ""}
                    </div>
                  `;
                }).join("")}
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  window.ScopePilotRender = {
    renderAll,
    renderHeaderStatus,
    renderContextBanner,
    renderStepper,
    renderExplainer,
    renderStepView,
    renderFooterNav,
    updateSimulatorLiveView,
  };
})();
