/**
 * ScopePilot UI Rendering Module
 * Clean light interface, deep navy typography, muted teal primary actions,
 * plain-language labels, and zero technical AI/model exposure.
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
    const countPill = document.getElementById("project-count-pill");
    const btnInr = document.getElementById("btn-inr");
    const btnUsd = document.getElementById("btn-usd");

    if (countPill) {
      countPill.textContent = String(state.projectsList.length || 0);
    }

    if (authBtn) {
      if (state.user) {
        authBtn.textContent = state.user.name.split(" ")[0];
      } else {
        authBtn.textContent = "Sign In";
      }
    }

    const curr = state.activeProject?.currency || "INR";
    if (btnInr && btnUsd) {
      btnInr.className = curr === "INR"
        ? "px-2.5 py-1.5 rounded-md text-xs font-semibold transition bg-white text-slate-900 shadow-2xs cursor-pointer"
        : "px-2.5 py-1.5 rounded-md text-xs font-semibold transition text-slate-600 hover:text-slate-900 cursor-pointer";
      btnUsd.className = curr === "USD"
        ? "px-2.5 py-1.5 rounded-md text-xs font-semibold transition bg-white text-slate-900 shadow-2xs cursor-pointer"
        : "px-2.5 py-1.5 rounded-md text-xs font-semibold transition text-slate-600 hover:text-slate-900 cursor-pointer";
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
        <button onclick="goToStep(${step.num})"
          class="text-left px-2.5 py-2 rounded-lg border transition flex items-center gap-2 cursor-pointer ${
            isActive
              ? "bg-teal-600 text-white border-teal-600"
              : isDone
                ? "bg-emerald-50/70 text-slate-800 border-emerald-200 hover:bg-emerald-50"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
          }">
          <span class="w-5 h-5 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 ${
            isActive
              ? "bg-white/20 text-white"
              : isDone
                ? "bg-emerald-600 text-white"
                : "bg-slate-100 text-slate-600"
          }">
            ${isDone ? "✓" : step.num}
          </span>
          <span class="text-xs font-semibold truncate">${esc(step.shortTitle)}</span>
        </button>
      `;
    }).join("");
  }

  function renderDashboardStrip() {
    const state = S();
    const el = document.getElementById("dashboard-strip-container");
    if (!el) return;

    const p = state.activeProject;
    const f = S().computeLocalFeasibility(p);
    const summary = S().getProjectDashboardSummary(p, f);
    const blocks = [];

    if (state.lastError) {
      blocks.push(`
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900">
          <span>${esc(state.lastError)}</span>
          <button onclick="dismissErrorBanner()" class="px-2.5 py-1 rounded-md bg-white border border-rose-200 text-rose-800 font-semibold cursor-pointer">Dismiss</button>
        </div>
      `);
    }

    if (!state.user && !p?.is_sample) {
      blocks.push(`
        <div class="rounded-xl border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
          <div>
            <strong class="text-slate-900">Sign in to save your work</strong> — or try the demo workspace right away.
          </div>
          <div class="flex items-center gap-2">
            ${state.systemStatus.demo_account_enabled ? `
              <button onclick="launchDemoAccount()" class="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold transition cursor-pointer">
                Try Demo Workspace
              </button>
            ` : ""}
            <button onclick="toggleAuthModal(true)" class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold transition cursor-pointer">
              Sign In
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

    const hasRequirements = (p.requirements || []).length > 0;
    const budgetText = hasRequirements
      ? `Budget: ${fmt(p.offered_budget, f.currency)} offered vs. ${fmt(f.cost.min, f.currency)}–${fmt(f.cost.max, f.currency)} est.`
      : `Client Budget: ${fmt(p.offered_budget, f.currency)}`;
    const timeText = hasRequirements
      ? `Timeline: ${f.timeline.classification} (~${f.timeline.realistic_calendar_days} days needed vs. ${p.deadline_days} days)`
      : `Target Deadline: ${p.deadline_days} days`;

    blocks.push(`
      <div class="rounded-xl border border-slate-200 bg-white px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm font-bold text-slate-900">${esc(p.title || "New Project Evaluation")}</span>
            <span class="px-2 py-0.5 rounded-full border text-[11px] font-semibold ${toneBadge[summary.statusTone]}">
              ${esc(summary.statusLabel)}
            </span>
            <span class="text-xs text-slate-500">• ${esc(summary.pendingLabel)}</span>
          </div>
          <div class="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>${esc(budgetText)}</span>
            <span class="text-slate-300 hidden sm:inline">|</span>
            <span>${esc(timeText)}</span>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2 shrink-0">
          ${p.is_sample ? `
            <button onclick="cloneActiveSample()" class="px-3.5 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition cursor-pointer">
              Save a Copy to Edit
            </button>
          ` : `
            ${summary.nextStep !== state.currentStep ? `
              <button onclick="goToStep(${summary.nextStep})" class="px-3.5 py-2 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-semibold transition cursor-pointer">
                Next: ${esc(summary.nextBtnLabel)} →
              </button>
            ` : ""}
          `}
          <button onclick="startNewBlankProject()" class="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer">
            + New Project
          </button>
        </div>
      </div>
    `);

    el.innerHTML = blocks.join("");
  }

  function renderFooterNav() {
    const state = S();
    const prevBtn = document.getElementById("prev-step-btn");
    const nextBtn = document.getElementById("next-step-btn");
    const nextLabel = document.getElementById("next-step-label");
    const stepNumEl = document.getElementById("footer-step-num");
    if (!prevBtn || !nextBtn) return;

    prevBtn.disabled = state.currentStep === 1;
    nextBtn.disabled = state.currentStep === 8;
    if (stepNumEl) stepNumEl.textContent = String(state.currentStep);
    if (nextLabel) {
      nextLabel.textContent = state.currentStep < 8
        ? `Next: ${state.STEPS_META[state.currentStep].shortTitle}`
        : "Complete";
    }
  }

  function stepHeader(stepNum) {
    const meta = S().STEPS_META[stepNum - 1];
    return `
      <div class="space-y-1">
        <h2 class="text-lg sm:text-xl font-bold text-slate-900">${esc(meta.num + ". " + meta.shortTitle)}</h2>
        <p class="text-xs sm:text-sm text-slate-500">${esc(meta.subtitle)}</p>
      </div>
    `;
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
      case 8: container.innerHTML = renderStep8(p, f); break;
    }
  }

  // ---------------------------------------------------------------------------
  // STEP 1: ENTER CLIENT PROJECT DETAILS
  // ---------------------------------------------------------------------------
  function renderStep1(p, f) {
    const state = S();
    const bench = f.benchmark;
    const isReadOnlySample = Boolean(p.is_sample);

    return `
      <div class="max-w-3xl mx-auto space-y-5">
        ${stepHeader(1)}

        <div class="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
          ${isReadOnlySample ? `
            <div class="p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <span>You are viewing a read-only example. Save a copy to edit or enter your own project.</span>
              <button onclick="cloneActiveSample()" class="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-semibold cursor-pointer">
                Save a Copy to Edit
              </button>
            </div>
          ` : ""}

          <!-- Section 1: Who & What -->
          <div class="grid sm:grid-cols-2 gap-4">
            <div>
              <label for="intake-title" class="block text-xs font-semibold text-slate-700 mb-1.5">
                Project Name <span class="text-rose-600">*</span>
              </label>
              <input id="intake-title" type="text" value="${esc(p.title)}" ${isReadOnlySample ? "disabled" : ""}
                placeholder="e.g., UrbanWeave Online Store"
                oninput="updateDraftField('title', this.value)"
                class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
            <div>
              <label for="intake-client" class="block text-xs font-semibold text-slate-700 mb-1.5">
                Client Name <span class="text-rose-600">*</span>
              </label>
              <input id="intake-client" type="text" value="${esc(p.client_name)}" ${isReadOnlySample ? "disabled" : ""}
                placeholder="e.g., Aarav Sharma"
                oninput="updateDraftField('client_name', this.value)"
                class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
          </div>

          <!-- Section 2: Client Message -->
          <div>
            <label for="intake-raw-text" class="block text-xs font-semibold text-slate-700 mb-1.5">
              Client Request or Message <span class="text-rose-600">*</span>
            </label>
            <textarea id="intake-raw-text" rows="5" ${isReadOnlySample ? "disabled" : ""}
              placeholder="Paste the email, WhatsApp message, or project notes from your client..."
              oninput="updateDraftField('raw_text', this.value)"
              class="w-full p-3.5 rounded-lg border border-slate-300 text-sm leading-relaxed bg-slate-50/50 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">${esc(p.raw_text)}</textarea>
            <p class="text-[11px] text-slate-500 mt-1">We'll extract deliverables, unclear details, and missing items automatically.</p>
          </div>

          <!-- Section 3: Budget, Deadline & Rate -->
          <div class="grid sm:grid-cols-3 gap-4">
            <div>
              <label for="intake-budget" class="block text-xs font-semibold text-slate-700 mb-1.5">
                Client Budget (${esc(f.currency_symbol)}) <span class="text-rose-600">*</span>
              </label>
              <input id="intake-budget" type="number" min="0" value="${esc(p.offered_budget)}" ${isReadOnlySample ? "disabled" : ""}
                oninput="updateDraftField('offered_budget', Math.max(0, Number(this.value)))"
                class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
            <div>
              <label for="intake-deadline" class="block text-xs font-semibold text-slate-700 mb-1.5">
                Target Deadline (Days) <span class="text-rose-600">*</span>
              </label>
              <input id="intake-deadline" type="number" min="1" max="730" value="${esc(p.deadline_days)}" ${isReadOnlySample ? "disabled" : ""}
                oninput="updateDraftField('deadline_days', Math.max(1, parseInt(this.value || '1', 10)))"
                class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100" />
            </div>
            <div>
              <label for="intake-tier" class="block text-xs font-semibold text-slate-700 mb-1.5">Your Rate Level</label>
              <select id="intake-tier" ${isReadOnlySample ? "disabled" : ""}
                onchange="updateDraftField('experience_tier', this.value)"
                class="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">
                <option value="junior" ${p.experience_tier === "junior" ? "selected" : ""}>Junior (${fmt(bench.tiers.junior.rate, p.currency)}/hr)</option>
                <option value="mid" ${p.experience_tier === "mid" ? "selected" : ""}>Mid-Level (${fmt(bench.tiers.mid.rate, p.currency)}/hr)</option>
                <option value="senior" ${p.experience_tier === "senior" ? "selected" : ""}>Senior (${fmt(bench.tiers.senior.rate, p.currency)}/hr)</option>
              </select>
            </div>
          </div>

          <!-- Progressive Disclosure: Optional Settings -->
          <div class="pt-1">
            <button type="button" onclick="toggleAdvancedIntake()" class="text-xs font-semibold text-teal-700 hover:text-teal-800 flex items-center gap-1 cursor-pointer">
              <span>${state.showAdvancedIntake ? "Hide optional settings" : "+ More options (project type, daily hours, custom hourly rate)"}</span>
            </button>
            ${state.showAdvancedIntake ? `
              <div class="mt-3 p-4 rounded-lg bg-slate-50 border border-slate-200 grid sm:grid-cols-3 gap-4">
                <div>
                  <label for="intake-context" class="block text-xs font-semibold text-slate-700 mb-1">Project Type (optional)</label>
                  <input id="intake-context" type="text" value="${esc(p.project_context)}" ${isReadOnlySample ? "disabled" : ""}
                    placeholder="e.g., E-Commerce Web App"
                    oninput="updateDraftField('project_context', this.value)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white disabled:bg-slate-100" />
                </div>
                <div>
                  <label for="intake-hours-day" class="block text-xs font-semibold text-slate-700 mb-1">Working Hours / Day</label>
                  <input id="intake-hours-day" type="number" min="1" max="16" step="0.5" value="${esc(p.available_hours_per_day)}" ${isReadOnlySample ? "disabled" : ""}
                    oninput="updateDraftField('available_hours_per_day', Math.max(1, Math.min(16, Number(this.value || 6.5))))"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white disabled:bg-slate-100" />
                </div>
                <div>
                  <label for="intake-custom-rate" class="block text-xs font-semibold text-slate-700 mb-1">Custom Rate (${esc(f.currency_symbol)}/hr, optional)</label>
                  <input id="intake-custom-rate" type="number" min="1" placeholder="Use level default" value="${p.custom_hourly_rate ?? ""}" ${isReadOnlySample ? "disabled" : ""}
                    oninput="updateDraftField('custom_hourly_rate', this.value ? Math.max(1, Number(this.value)) : null)"
                    class="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white disabled:bg-slate-100" />
                </div>
              </div>
            ` : ""}
          </div>

          <!-- Actions -->
          <div class="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
            ${!isReadOnlySample ? `
              <button onclick="saveProjectOnly()" ${state.busy.saving ? "disabled" : ""}
                class="px-4 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50">
                ${state.busy.saving ? "Saving..." : (p.id ? "Save Draft" : "Save Draft")}
              </button>
              <button onclick="saveAndAnalyzeProject()" ${state.busy.analyzing ? "disabled" : ""}
                class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-60">
                ${state.busy.analyzing
                  ? `<svg class="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path></svg><span>Analyzing your project requirements...</span>`
                  : `<span>Analyze Requirements →</span>`
                }
              </button>
            ` : `
              <button onclick="goToStep(2)" class="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold cursor-pointer">
                View Extracted Requirements →
              </button>
            `}
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 2: ANALYZE REQUIREMENTS (QUOTE-GROUNDED)
  // ---------------------------------------------------------------------------
  function renderStep2(p) {
    const reqs = p.requirements || [];
    const constraints = p.constraints || [];

    return `
      <div class="space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          ${stepHeader(2)}
          ${!p.is_sample && p.id ? `
            <button onclick="reRunAnalysis()" ${S().busy.analyzing ? "disabled" : ""}
              class="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition cursor-pointer disabled:opacity-50">
              ${S().busy.analyzing ? "Analyzing your project requirements..." : "Re-analyze Client Message"}
            </button>
          ` : ""}
        </div>

        <div class="grid lg:grid-cols-12 gap-5">
          <div class="lg:col-span-4 space-y-4">
            <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
              <div class="text-xs font-bold text-slate-900">Original Client Message</div>
              <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">${esc(p.raw_text || "No client message entered yet.")}</div>
            </div>

            ${constraints.length > 0 ? `
              <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                <div class="text-xs font-bold text-slate-900">Key Constraints Mentioned</div>
                <ul class="space-y-1 text-xs text-slate-600 list-disc pl-4">
                  ${constraints.map((c) => `<li>${esc(c)}</li>`).join("")}
                </ul>
              </div>
            ` : ""}
          </div>

          <div class="lg:col-span-8 space-y-3">
            ${reqs.length === 0 ? `
              <div class="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-3">
                <div class="text-sm font-bold text-slate-900">No requirements extracted yet</div>
                <p class="text-xs text-slate-500">Go back to Project Details and click "Analyze Requirements".</p>
                <button onclick="goToStep(1)" class="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-semibold cursor-pointer">Go to Project Details</button>
              </div>
            ` : reqs.map((req, idx) => {
              const stBadge = req.status === "confirmed"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : req.status === "missing"
                  ? "bg-rose-50 text-rose-800 border-rose-200"
                  : "bg-amber-50 text-amber-800 border-amber-200";
              const statusLabel = req.status === "confirmed" ? "Confirmed" : req.status === "missing" ? "Missing" : "Unclear";
              return `
                <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="text-xs font-mono text-slate-400">${idx + 1}.</span>
                      <h3 class="font-semibold text-sm text-slate-900">${esc(req.title)}</h3>
                      <span class="text-[11px] font-medium px-2 py-0.5 rounded-full border ${stBadge}">${statusLabel}</span>
                    </div>
                    <span class="font-mono text-xs text-slate-600">
                      ~${req.base_hours}h build + ${req.dep_buffer}h setup
                    </span>
                  </div>
                  <div class="text-xs bg-slate-50 border-l-2 border-teal-500 px-3 py-1.5 text-slate-700">
                    <span class="text-slate-500">Client quote:</span> ${esc(req.quote)}
                    ${req.quote_verified ? `<span class="ml-2 text-[11px] text-emerald-700 font-medium">✓ Matched</span>` : ""}
                  </div>
                  ${req.dependency_note ? `<div class="text-xs text-slate-600">${esc(req.dependency_note)}</div>` : ""}
                </div>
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

        <!-- Simple 3-count summary -->
        <div class="grid grid-cols-3 gap-3">
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
            <span class="text-xs font-semibold text-emerald-800">Confirmed</span>
            <span class="text-lg font-bold font-mono text-emerald-700">${f.counts.confirmed}</span>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
            <span class="text-xs font-semibold text-amber-800">Unclear</span>
            <span class="text-lg font-bold font-mono text-amber-700">${f.counts.unclear}</span>
          </div>
          <div class="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
            <span class="text-xs font-semibold text-rose-800">Missing</span>
            <span class="text-lg font-bold font-mono text-rose-700">${f.counts.missing}</span>
          </div>
        </div>

        <div class="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div class="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
            <span class="text-xs text-slate-600">Click any status pill to change between Confirmed, Unclear, or Missing, or adjust estimated hours.</span>
            ${readOnly ? `<span class="text-xs font-medium text-amber-700">${p.is_sample ? "Save a copy to edit" : "Save project in Step 1 to edit"}</span>` : ""}
          </div>

          <div class="divide-y divide-slate-200">
            ${reqs.length === 0 ? `
              <div class="p-8 text-center text-xs text-slate-500">No items to review yet. Analyze a client request in Step 1 first.</div>
            ` : reqs.map((req) => {
              const st = statusBadge[req.status] || statusBadge.unclear;
              return `
                <div class="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/50 transition">
                  <div class="space-y-1 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <button ${readOnly ? "disabled" : ""} onclick="cycleRequirementStatus('${esc(req.id)}')"
                        title="Click to change status"
                        class="px-2.5 py-0.5 rounded-full border text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${st.cls}">
                        ${st.label} ↻
                      </button>
                      <span class="font-semibold text-sm text-slate-900">${esc(req.title)}</span>
                    </div>
                    <p class="text-xs text-slate-500">${esc(req.dependency_note)}</p>
                  </div>

                  <div class="flex flex-wrap items-center gap-2 shrink-0">
                    <div class="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden" title="Build hours">
                      <button ${readOnly ? "disabled" : ""} onclick="adjustRequirementHours('${esc(req.id)}', -2)" class="px-2.5 py-1 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">−</button>
                      <span class="px-2.5 py-1 text-xs font-mono text-slate-900">${req.base_hours}h build</span>
                      <button ${readOnly ? "disabled" : ""} onclick="adjustRequirementHours('${esc(req.id)}', 2)" class="px-2.5 py-1 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">+</button>
                    </div>
                    <div class="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden" title="Setup & integration hours">
                      <button ${readOnly ? "disabled" : ""} onclick="adjustRequirementBuffer('${esc(req.id)}', -1)" class="px-2 py-1 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">−</button>
                      <span class="px-2 py-1 text-xs font-mono text-slate-600">+${req.dep_buffer}h setup</span>
                      <button ${readOnly ? "disabled" : ""} onclick="adjustRequirementBuffer('${esc(req.id)}', 1)" class="px-2 py-1 text-xs font-bold hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40">+</button>
                    </div>
                    ${!readOnly ? `
                      <button onclick="removeRequirement('${esc(req.id)}')" aria-label="Remove item"
                        class="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 transition cursor-pointer">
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
              <div class="text-xs font-semibold text-slate-700">Add a missed item</div>
              <div class="grid sm:grid-cols-12 gap-2">
                <input id="new-req-title" type="text" placeholder="Feature or deliverable name"
                  class="sm:col-span-5 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                <input id="new-req-dep" type="text" placeholder="Notes (optional)"
                  class="sm:col-span-3 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-teal-500" />
                <input id="new-req-hours" type="number" value="8" min="1" max="300" aria-label="Estimated hours"
                  class="sm:col-span-1 px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono bg-white" />
                <select id="new-req-status" aria-label="Status" class="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white">
                  <option value="confirmed">Confirmed</option>
                  <option value="unclear">Unclear</option>
                  <option value="missing">Missing</option>
                </select>
                <button onclick="submitNewRequirement()" class="sm:col-span-1 px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer">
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
  // STEP 4: ASK CLIENT CLARIFICATION QUESTIONS
  // ---------------------------------------------------------------------------
  function renderStep4(p) {
    const reqs = p.requirements || [];
    const unresolved = reqs.filter((r) => r.status === "unclear" || r.status === "missing");
    const answered = reqs.filter((r) => r.client_answer);
    const readOnly = Boolean(p.is_sample || !p.id);

    const priorityRank = { high: 0, medium: 1, low: 2 };
    const sortedUnresolved = [...unresolved].sort(
      (a, b) => (priorityRank[a.clarification_priority] ?? 1) - (priorityRank[b.clarification_priority] ?? 1)
    );

    const firstName = (p.client_name || "there").split(" ")[0];
    const clientMsg = `Hi ${firstName},\n\nThanks for sharing the details for ${p.title || "your project"}. Before I finalize the timeline and quote, could you clarify ${sortedUnresolved.length || "these"} quick points?\n\n` +
      (sortedUnresolved.length > 0
        ? sortedUnresolved.map((r, i) => `${i + 1}. ${r.title}: ${r.clarification_question}`).join("\n")
        : "Everything is confirmed! I am ready to send the final project brief.") +
      `\n\nOnce confirmed, I'll share the finalized deliverables list and schedule.`;

    return `
      <div class="space-y-5">
        ${stepHeader(4)}

        <div class="grid lg:grid-cols-12 gap-5">
          <div class="lg:col-span-7 space-y-4">
            ${sortedUnresolved.length > 0 ? sortedUnresolved.map((r, idx) => {
              const prioCls = r.clarification_priority === "high"
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : r.clarification_priority === "low"
                  ? "bg-slate-100 text-slate-600 border-slate-200"
                  : "bg-amber-50 text-amber-800 border-amber-200";
              return `
                <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-sm font-semibold text-slate-900">${idx + 1}. ${esc(r.title)}</span>
                    <span class="text-[11px] font-medium px-2 py-0.5 rounded-full border ${prioCls}">
                      ${r.clarification_priority === "high" ? "High impact" : r.clarification_priority === "low" ? "Low impact" : "Medium impact"}
                    </span>
                  </div>
                  <p class="text-xs text-slate-800">${esc(r.clarification_question)}</p>

                  ${!readOnly ? `
                    <div class="pt-2 border-t border-slate-100 space-y-2">
                      <textarea id="answer-input-${esc(r.id)}" rows="2" placeholder="Paste or type your client's reply here..."
                        class="w-full p-2.5 rounded-lg border border-slate-300 bg-slate-50/50 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(r.client_answer || "")}</textarea>
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-2">
                          <select id="answer-status-${esc(r.id)}" class="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs">
                            <option value="confirmed">Mark as Confirmed</option>
                            <option value="unclear">Still Unclear</option>
                          </select>
                          <label class="flex items-center gap-1 text-xs text-slate-600">
                            <span>Hours:</span>
                            <input id="answer-hours-${esc(r.id)}" type="number" min="1" max="300" value="${esc(r.base_hours)}"
                              class="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white font-mono text-xs" />
                          </label>
                        </div>
                        <button onclick="submitClarificationAnswer('${esc(r.id)}')"
                          class="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition cursor-pointer">
                          Save Answer
                        </button>
                      </div>
                    </div>
                  ` : `
                    <div class="text-xs text-amber-800">Save a copy of this example to record client answers.</div>
                  `}
                </div>
              `;
            }).join("") : `
              <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center space-y-1">
                <div class="text-sm font-bold text-emerald-900">All questions resolved</div>
                <p class="text-xs text-emerald-800">Every requirement is confirmed. You can now review your budget, timeline, and final brief.</p>
              </div>
            `}

            ${answered.length > 0 ? `
              <div class="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                <div class="text-xs font-bold text-slate-900">Saved Client Replies (${answered.length})</div>
                ${answered.map((r) => `
                  <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div class="font-semibold text-slate-900">${esc(r.title)}</div>
                    <div class="text-teal-900"><strong>Reply:</strong> ${esc(r.client_answer)}</div>
                  </div>
                `).join("")}
              </div>
            ` : ""}
          </div>

          <div class="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-4 space-y-3 h-fit">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-xs font-bold text-slate-900">Message Ready to Send</h3>
              <button onclick="copyFromElement('client-msg-preview', 'Message copied!')"
                class="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer">
                Copy Message
              </button>
            </div>
            <textarea id="client-msg-preview" rows="12"
              class="w-full p-3 rounded-lg border border-slate-300 bg-slate-50 text-xs leading-relaxed text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(clientMsg)}</textarea>
            <p class="text-[11px] text-slate-500">Copy this into WhatsApp or email, then save your client's answers on the left.</p>
          </div>
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 5: EVALUATE BUDGET & TIMELINE
  // ---------------------------------------------------------------------------
  function renderStep5(p, f) {
    const state = S();
    const toneBox = {
      emerald: "bg-emerald-50/70 border-emerald-200 text-emerald-950",
      amber: "bg-amber-50/70 border-amber-200 text-amber-950",
      rose: "bg-rose-50/70 border-rose-200 text-rose-950",
    };
    const tonePill = {
      emerald: "bg-emerald-600 text-white",
      amber: "bg-amber-600 text-white",
      rose: "bg-rose-600 text-white",
    };

    const readOnly = Boolean(p.is_sample || !p.id);

    return `
      <div class="space-y-5">
        ${stepHeader(5)}

        <!-- Clear Answers to Budget & Timeline -->
        <div class="grid md:grid-cols-3 gap-4">
          <div class="rounded-xl border p-5 space-y-2 ${toneBox[f.budget_status.tone]}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold uppercase tracking-wide opacity-80">Budget Check</span>
              <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold ${tonePill[f.budget_status.tone]}">${esc(f.budget_status.label)}</span>
            </div>
            <div class="text-xl sm:text-2xl font-bold font-mono">
              ${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}
            </div>
            <div class="text-xs">
              Client offered: <strong>${fmt(f.cost.offered_budget, f.currency)}</strong>
            </div>
            <p class="text-xs opacity-90 pt-1">${esc(f.budget_status.desc)}</p>
          </div>

          <div class="rounded-xl border p-5 space-y-2 ${toneBox[f.timeline.tone]}">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold uppercase tracking-wide opacity-80">Timeline Check</span>
              <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold ${tonePill[f.timeline.tone]}">${esc(f.timeline.classification)}</span>
            </div>
            <div class="text-xl sm:text-2xl font-bold font-mono">
              ~${f.timeline.realistic_calendar_days} Calendar Days
            </div>
            <div class="text-xs">
              Client asked for: <strong>${f.timeline.requested_days} Days</strong>
            </div>
            <p class="text-xs opacity-90 pt-1">${esc(f.timeline.reason)}</p>
          </div>

          <div class="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs font-semibold uppercase tracking-wide text-slate-500">Deal Health</span>
              <span class="text-xs font-mono font-bold text-slate-900">${f.deal_score}/100</span>
            </div>
            <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div class="h-full rounded-full ${f.deal_score >= 75 ? "bg-emerald-500" : f.deal_score >= 50 ? "bg-amber-500" : "bg-rose-500"}" style="width: ${f.deal_score}%"></div>
            </div>
            <div class="text-xs text-slate-600 pt-1">
              Total estimated effort: <strong>${f.hours.min}–${f.hours.max} hours</strong> (based on ${f.assumptions.available_hours_per_day}h/day).
            </div>
          </div>
        </div>

        <!-- Hourly Rate & Expandable Hours Breakdown -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-sm font-bold text-slate-900">How This Estimate Was Calculated</h3>
              <p class="text-xs text-slate-500">
                Includes build time, integration setup, testing (15%), deployment, revisions (10%), and buffer for unclear items—at <strong>${fmt(f.assumptions.hourly_rate, f.currency)}/hr</strong>.
              </p>
            </div>
            <button onclick="toggleCostBreakdown()" class="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer">
              ${state.showCostBreakdown ? "Hide details" : "Show full hour breakdown"}
            </button>
          </div>

          ${state.showCostBreakdown ? `
            <div class="rounded-lg border border-slate-200 bg-slate-50 divide-y divide-slate-200 text-xs">
              <div class="px-4 py-2 flex justify-between"><span>Core build hours (${f.counts.active} included items)</span><strong class="font-mono">${f.hours.base_dev} hrs</strong></div>
              <div class="px-4 py-2 flex justify-between"><span>Setup &amp; integration hours</span><strong class="font-mono">+${f.hours.integration_buffer} hrs</strong></div>
              <div class="px-4 py-2 flex justify-between"><span>Testing &amp; bug fixes (15%)</span><strong class="font-mono">+${f.hours.testing_qa} hrs</strong></div>
              <div class="px-4 py-2 flex justify-between"><span>Launch &amp; handover</span><strong class="font-mono">+${f.hours.deployment_handover} hrs</strong></div>
              <div class="px-4 py-2 flex justify-between"><span>Client revision allowance (10%)</span><strong class="font-mono">+${f.hours.revision_buffer} hrs</strong></div>
              <div class="px-4 py-2 flex justify-between"><span>Uncertainty buffer (${f.counts.active_unconfirmed} unclear/missing items)</span><strong class="font-mono">×${f.hours.ambiguity_multiplier.toFixed(2)}</strong></div>
              <div class="px-4 py-2.5 flex justify-between bg-white font-bold text-slate-900">
                <span>Estimated total range</span>
                <span class="font-mono">${f.hours.min}–${f.hours.max} hrs</span>
              </div>
            </div>
          ` : ""}

          ${!readOnly ? `
            <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold text-slate-700">Rate level:</span>
                ${Object.entries(f.benchmark.tiers).map(([key, t]) => `
                  <button onclick="selectExperienceTier('${key}')"
                    class="px-2.5 py-1 rounded-lg border transition cursor-pointer ${p.experience_tier === key ? "bg-teal-600 text-white border-teal-600 font-semibold" : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"}">
                    ${esc(t.label.split(" ")[0])} (${fmt(t.rate, f.currency)}/hr)
                  </button>
                `).join("")}
              </div>
              <div class="flex items-center gap-2">
                <input id="custom-rate-input" type="number" min="1" placeholder="Custom ${esc(f.currency_symbol)}/hr" value="${p.custom_hourly_rate ?? ""}"
                  class="w-32 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono bg-white" />
                <button onclick="applyCustomHourlyRate()" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">Use Custom</button>
                ${p.custom_hourly_rate ? `<button onclick="clearCustomHourlyRate()" class="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-600 cursor-pointer">Reset</button>` : ""}
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 6: SIMULATE CHANGES TO THE PROJECT
  // ---------------------------------------------------------------------------
  function renderSimOutcomeCard(f, sim) {
    const toneText = {
      emerald: "text-emerald-700",
      amber: "text-amber-700",
      rose: "text-rose-700",
    };
    return `
      <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wide text-slate-500">Updated Result</span>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${f.deal_score >= 75 ? "bg-emerald-100 text-emerald-800" : f.deal_score >= 50 ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"}">
            Score: ${f.deal_score}/100
          </span>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-[11px] text-slate-500">Estimated Cost</div>
            <div class="text-sm font-bold font-mono text-slate-900 mt-0.5">${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}</div>
            <div class="text-[11px] text-slate-500 mt-0.5">Target: ${fmt(sim.offered_budget, f.currency)}</div>
          </div>
          <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-[11px] text-slate-500">Realistic Timeline</div>
            <div class="text-sm font-bold font-mono text-slate-900 mt-0.5">~${f.timeline.realistic_calendar_days} Days</div>
            <div class="text-[11px] text-slate-500 mt-0.5">Target: ${sim.deadline_days} Days</div>
          </div>
        </div>

        <div class="space-y-1.5 text-xs">
          <div class="flex items-center justify-between py-1">
            <span class="text-slate-600">Budget</span>
            <strong class="${toneText[f.budget_status.tone]}">${esc(f.budget_status.label)}</strong>
          </div>
          <div class="flex items-center justify-between py-1 border-t border-slate-100">
            <span class="text-slate-600">Deadline</span>
            <strong class="${toneText[f.timeline.tone]}">${esc(f.timeline.classification)}</strong>
          </div>
          <div class="flex items-center justify-between py-1 border-t border-slate-100">
            <span class="text-slate-600">Total Effort</span>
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

    return `
      <div class="space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          ${stepHeader(6)}
          <div class="flex items-center gap-2">
            <button onclick="resetSimulatorDraft()" class="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              Reset
            </button>
            ${!readOnly ? `
              <button onclick="persistSimulation()" ${state.busy.simulating ? "disabled" : ""}
                class="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50">
                ${state.busy.simulating ? "Saving..." : "Save Changes to Project"}
              </button>
            ` : ""}
          </div>
        </div>

        <!-- Sliders & Controls -->
        <div class="bg-white rounded-xl border border-slate-200 p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
              <label class="font-semibold text-slate-700">Deadline</label>
              <span id="sim-deadline-label" class="font-mono font-bold text-slate-900">${sim.deadline_days} days</span>
            </div>
            <input type="range" min="3" max="90" value="${esc(sim.deadline_days)}"
              oninput="updateSimField('deadline_days', Number(this.value))"
              class="w-full cursor-pointer" />
          </div>
          <div>
            <div class="flex justify-between text-xs mb-1">
              <label class="font-semibold text-slate-700">Daily Hours</label>
              <span id="sim-hours-label" class="font-mono font-bold text-slate-900">${sim.available_hours_per_day}h/day</span>
            </div>
            <input type="range" min="2" max="12" step="0.5" value="${esc(sim.available_hours_per_day)}"
              oninput="updateSimField('available_hours_per_day', Number(this.value))"
              class="w-full cursor-pointer" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Rate Level</label>
            <select onchange="updateSimField('experience_tier', this.value)"
              class="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white">
              <option value="junior" ${sim.experience_tier === "junior" ? "selected" : ""}>Junior</option>
              <option value="mid" ${sim.experience_tier === "mid" ? "selected" : ""}>Mid-Level</option>
              <option value="senior" ${sim.experience_tier === "senior" ? "selected" : ""}>Senior</option>
            </select>
          </div>
        </div>

        <div class="grid lg:grid-cols-12 gap-5">
          <!-- Feature Toggles -->
          <div class="lg:col-span-7 bg-white rounded-xl border border-slate-200 divide-y divide-slate-200 overflow-hidden">
            <div class="px-5 py-3 bg-slate-50 text-xs font-semibold text-slate-700 flex justify-between">
              <span>Included Deliverables</span>
              <span>Estimated Impact</span>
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
                      <div class="text-sm font-semibold text-slate-900 ${!checked ? "line-through" : ""}">${esc(req.title)}</div>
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

          <!-- Output & Alternatives -->
          <div class="lg:col-span-5 space-y-4">
            <div id="sim-outcome-panel">${renderSimOutcomeCard(f, sim)}</div>

            ${alts.length > 0 ? `
              <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
                <h3 class="text-xs font-bold uppercase tracking-wide text-slate-700">Suggested Options</h3>
                ${alts.map((alt) => `
                  <div class="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs">
                    <div class="flex items-center justify-between gap-2">
                      <strong class="text-slate-900">${esc(alt.title)}</strong>
                      <button onclick="applyAlternative('${esc(alt.key)}')"
                        class="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold cursor-pointer">
                        Preview
                      </button>
                    </div>
                    <p class="text-slate-600">${esc(alt.summary)}</p>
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
  // STEP 7: GENERATE & LOCK FINAL PROJECT BRIEF
  // ---------------------------------------------------------------------------
  function renderStep7(p, f) {
    const readOnly = Boolean(p.is_sample || !p.id);
    const reqs = p.requirements || [];
    const confirmedDeliverables = reqs.filter((r) => r.included && r.status === "confirmed");
    const unresolvedItems = reqs.filter((r) => r.status !== "confirmed");
    const deferredConfirmed = reqs.filter((r) => !r.included && r.status === "confirmed");
    const resp = p.responsibilities || { client: [], developer: [] };
    const latestBaseline = p.baselines?.length ? p.baselines[p.baselines.length - 1] : null;

    return `
      <div class="max-w-4xl mx-auto space-y-5">
        <div class="flex flex-wrap items-end justify-between gap-3">
          ${stepHeader(7)}
          <div class="flex flex-wrap items-center gap-2 no-print">
            <button onclick="exportBriefMarkdown()" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              Download .md
            </button>
            <button onclick="copyBriefMarkdown()" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              Copy Text
            </button>
            <button onclick="exportBriefJson()" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              JSON
            </button>
            <button onclick="window.print()" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              Print / PDF
            </button>
          </div>
        </div>

        <div class="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
          <!-- Brief Header Summary -->
          <div class="grid sm:grid-cols-3 gap-3 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs">
            <div>
              <div class="text-slate-500">Client &amp; Project</div>
              <div class="font-bold text-slate-900 mt-0.5">${esc(p.client_name || "—")} • ${esc(p.title || "Untitled")}</div>
            </div>
            <div>
              <div class="text-slate-500">Estimated Investment</div>
              <div class="font-bold font-mono text-slate-900 mt-0.5">${fmt(f.cost.min, f.currency)} – ${fmt(f.cost.max, f.currency)}</div>
            </div>
            <div>
              <div class="text-slate-500">Estimated Delivery</div>
              <div class="font-bold font-mono text-slate-900 mt-0.5">~${f.timeline.realistic_calendar_days} Calendar Days</div>
            </div>
          </div>

          <div class="space-y-1.5">
            <label for="brief-summary-input" class="block text-xs font-bold text-slate-700">Project Summary</label>
            <textarea id="brief-summary-input" rows="3" ${readOnly ? "disabled" : ""}
              class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:bg-slate-100">${esc(p.brief_summary)}</textarea>
          </div>

          <!-- Confirmed Deliverables -->
          <div class="space-y-2">
            <h3 class="text-xs font-bold uppercase tracking-wide text-emerald-800">Included Deliverables (${confirmedDeliverables.length})</h3>
            ${confirmedDeliverables.length > 0 ? `
              <ul class="space-y-2">
                ${confirmedDeliverables.map((r) => `
                  <li class="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div class="font-semibold text-slate-900">✓ ${esc(r.title)}</div>
                      <div class="text-slate-600 mt-0.5">${esc(r.dependency_note)}</div>
                    </div>
                    <span class="font-mono text-emerald-900 font-semibold shrink-0">${r.base_hours + r.dep_buffer}h</span>
                  </li>
                `).join("")}
              </ul>
            ` : `
              <div class="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                No included items are marked <strong>Confirmed</strong> yet. Confirm items in Step 3 or Step 4 before locking your brief.
              </div>
            `}
          </div>

          ${unresolvedItems.length > 0 ? `
            <div class="space-y-2">
              <h3 class="text-xs font-bold uppercase tracking-wide text-amber-800">Excluded Until Clarified (${unresolvedItems.length})</h3>
              <ul class="space-y-1 text-xs text-amber-950 bg-amber-50/50 p-3.5 rounded-lg border border-amber-200 list-disc pl-5">
                ${unresolvedItems.map((r) => `<li><strong>${esc(r.title)}</strong> — ${esc(r.clarification_question)}</li>`).join("")}
              </ul>
            </div>
          ` : ""}

          <!-- Editable Terms -->
          <div class="grid sm:grid-cols-2 gap-4">
            <div class="space-y-1.5">
              <label for="brief-exclusions-input" class="block text-xs font-bold text-slate-700">Not Included / Exclusions (1 per line)</label>
              <textarea id="brief-exclusions-input" rows="4" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc([
                  ...deferredConfirmed.map((r) => `Deferred to Phase 2: ${r.title}`),
                  ...(p.exclusions || []),
                ].join("\n"))}</textarea>
            </div>
            <div class="space-y-1.5">
              <label for="brief-constraints-input" class="block text-xs font-bold text-slate-700">Dependencies &amp; Constraints (1 per line)</label>
              <textarea id="brief-constraints-input" rows="4" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc((p.constraints || []).join("\n"))}</textarea>
            </div>
          </div>

          <div class="grid sm:grid-cols-2 gap-4">
            <div class="space-y-1.5">
              <label for="brief-client-resp" class="block text-xs font-bold text-slate-700">Client Responsibilities (1 per line)</label>
              <textarea id="brief-client-resp" rows="3" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc((resp.client || []).join("\n"))}</textarea>
            </div>
            <div class="space-y-1.5">
              <label for="brief-dev-resp" class="block text-xs font-bold text-slate-700">Your Responsibilities (1 per line)</label>
              <textarea id="brief-dev-resp" rows="3" ${readOnly ? "disabled" : ""}
                class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc((resp.developer || []).join("\n"))}</textarea>
            </div>
          </div>

          <div class="space-y-1.5">
            <label for="brief-acceptance-input" class="block text-xs font-bold text-slate-700">Acceptance Criteria (1 per line)</label>
            <textarea id="brief-acceptance-input" rows="3" ${readOnly ? "disabled" : ""}
              class="w-full p-3 rounded-lg border border-slate-300 text-xs leading-relaxed bg-slate-50/40 disabled:bg-slate-100">${esc((p.acceptance_criteria || []).join("\n"))}</textarea>
          </div>

          ${!readOnly ? `
            <div class="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
              <button onclick="saveBriefEdits()" class="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer">
                Save Brief Edits
              </button>
              <div class="flex flex-wrap items-center gap-2.5">
                ${latestBaseline ? `<span class="text-xs font-mono text-emerald-700 font-semibold">Locked v${latestBaseline.version}</span>` : ""}
                <button onclick="lockProjectBaseline()"
                  class="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer">
                  ${p.baseline_locked ? "Update & Re-Lock Final Brief" : "Approve & Lock Final Brief"}
                </button>
                ${p.baseline_locked ? `
                  <button onclick="goToStep(8)" class="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs sm:text-sm font-semibold transition cursor-pointer">
                    Monitor Scope Changes →
                  </button>
                ` : ""}
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    `;
  }

  // ---------------------------------------------------------------------------
  // STEP 8: MONITOR NEW SCOPE CHANGES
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

    return `
      <div class="max-w-4xl mx-auto space-y-5">
        ${stepHeader(8)}

        ${!p.baseline_locked || readOnly ? `
          <div class="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-3">
            <div class="text-sm font-bold text-slate-900">
              ${readOnly ? "Save a copy of this project to monitor scope changes" : "Lock your Project Brief first"}
            </div>
            <p class="text-xs text-slate-600 max-w-md mx-auto">
              ${readOnly
                ? "Once saved in your workspace, approve and lock the final brief in Step 7 to compare new client requests against it."
                : "Approve and lock your final deliverables in Step 7 so ScopePilot has an agreed baseline to compare new requests against."}
            </p>
            <button onclick="${readOnly ? "cloneActiveSample()" : "goToStep(7)"}"
              class="px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer">
              ${readOnly ? "Save a Copy to Edit" : "Go to Project Brief (Step 7)"}
            </button>
          </div>
        ` : `
          <div class="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 class="text-sm font-bold text-slate-900">Check a New Client Request</h3>
                <p class="text-xs text-slate-500">Comparing against Locked Brief v${latestBaseline ? latestBaseline.version : 1} (${latestBaseline ? latestBaseline.deliverables_json.length : 0} deliverables)</p>
              </div>
            </div>

            <textarea id="creep-input" rows="3" placeholder="Paste the new message or feature request from your client..."
              oninput="ScopePilotState.scopeCreepInput = this.value"
              class="w-full p-3.5 rounded-lg border border-slate-300 bg-slate-50/50 text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-teal-500">${esc(state.scopeCreepInput)}</textarea>

            <div class="flex justify-end">
              <button onclick="submitScopeChangeCheck()" ${state.busy.checkingCreep ? "disabled" : ""}
                class="px-5 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition cursor-pointer">
                ${state.busy.checkingCreep ? "Checking request against your brief..." : "Check Request Against Brief"}
              </button>
            </div>
          </div>

          ${changes.length > 0 ? `
            <div class="space-y-3">
              <h3 class="text-xs font-bold uppercase tracking-wide text-slate-600">Scope Change History (${changes.length})</h3>
              ${changes.map((c) => {
                const badge = clsBadge[c.classification] || clsBadge["Needs Review"];
                const statusColor = c.approval_status === "approved"
                  ? "bg-emerald-100 text-emerald-800"
                  : c.approval_status === "deferred"
                    ? "bg-amber-100 text-amber-800"
                    : c.approval_status === "rejected"
                      ? "bg-slate-200 text-slate-700"
                      : "bg-teal-50 text-teal-800 border border-teal-200";
                return `
                  <div class="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-xs">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="px-2.5 py-0.5 rounded-full border font-semibold ${badge}">${esc(c.classification)}</span>
                      <span class="px-2.5 py-0.5 rounded-full font-medium capitalize ${statusColor}">${esc(c.approval_status)}</span>
                    </div>
                    <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 italic">"${esc(c.request_text)}"</div>
                    <p class="text-slate-700 leading-relaxed">${esc(c.explanation)}</p>
                    ${(c.detected_items_json || []).length > 0 ? `
                      <ul class="list-disc pl-4 text-slate-600 space-y-1">
                        ${c.detected_items_json.map((i) => `<li><strong>${esc(i.feature)}</strong> (+${i.extra_hours}h) — ${esc(i.rationale)}</li>`).join("")}
                      </ul>
                    ` : ""}
                    <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-slate-800">
                      Estimated Impact: +${c.extra_hours} hrs • ${fmt(c.extra_min_cost, p.currency)}–${fmt(c.extra_max_cost, p.currency)} • +${c.extra_days} days
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                      ${c.suggested_reply ? `
                        <button onclick="copyScopeReply('${esc(c.id)}')"
                          class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer">
                          Copy Client Reply
                        </button>
                      ` : "<span></span>"}
                      ${c.approval_status === "pending" ? `
                        <div class="flex flex-wrap gap-2">
                          <button onclick="submitScopeDecision('${esc(c.id)}', 'approved')"
                            class="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">
                            Approve &amp; Update Brief
                          </button>
                          <button onclick="submitScopeDecision('${esc(c.id)}', 'deferred')"
                            class="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer">
                            Defer to Phase 2
                          </button>
                          <button onclick="submitScopeDecision('${esc(c.id)}', 'rejected')"
                            class="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer">
                            Decline
                          </button>
                        </div>
                      ` : ""}
                    </div>
                  </div>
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
