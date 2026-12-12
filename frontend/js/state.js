/**
 * ScopePilot Client State, Safe Escaping, Step Metadata, and Deterministic Simulator Mirror
 */
(function () {
  const STEPS_META = [
    {
      num: 1,
      shortTitle: "Client Intake",
      title: "Step 1: Client Request Intake & Context",
      engine: "INPUT + VALIDATION",
      engineColor: "slate",
      purpose: "Capture unstructured client requirements alongside budget, currency, requested deadline, daily availability, and project context.",
      aiVsRule: "Structured validation ensures clean project inputs before AI analysis begins.",
      workflow: [
        "Fill in project title, client name, context, and paste the raw client message.",
        "Set offered budget, currency, requested deadline, and your daily working hours.",
        "Click 'Save & Analyze Requirements' to persist the project and run extraction.",
      ],
    },
    {
      num: 2,
      shortTitle: "Requirement Intel",
      title: "Step 2: Quote-Grounded Requirement Extraction",
      engine: "AI / PARSER LAYER",
      engineColor: "teal",
      purpose: "Extract discrete features, deliverables, dependencies, and constraints while anchoring each item to exact client quotes.",
      aiVsRule: "Server-side AI (or explicit Heuristic Fallback if unconfigured) parses text; quote verification checks verbatim grounding.",
      workflow: [
        "Inspect extracted deliverables alongside the original client message.",
        "Check quote verification badges to confirm no features were hallucinated.",
        "Review surfaced technical dependencies and missing essentials.",
      ],
    },
    {
      num: 3,
      shortTitle: "Classification",
      title: "Step 3: Confirmed / Unclear / Missing Review",
      engine: "HUMAN REVIEW",
      engineColor: "teal",
      purpose: "Never let vague assumptions turn into confirmed scope. Review and refine statuses and effort estimates manually.",
      aiVsRule: "Conservative rules keep vague/missing items unconfirmed until you explicitly verify or clarify them.",
      workflow: [
        "Toggle status pills (Confirmed / Unclear / Missing) to reflect true clarity.",
        "Adjust base dev hours or integration buffers, or add missed requirements.",
        "Every edit persists directly to your project database.",
      ],
    },
    {
      num: 4,
      shortTitle: "Feasibility",
      title: "Step 4: Financial & Timeline Feasibility Engine",
      engine: "DETERMINISTIC MATH",
      engineColor: "amber",
      purpose: "Evaluate effort with explicit integration, QA, deployment, and revision buffers against budget and deadline realism.",
      aiVsRule: "100% deterministic formulas with visible assumptions—distinguishing illustrative reference rates from custom rates.",
      workflow: [
        "Audit every hour buffer (Dev + Integration + 15% QA + Deployment + 10% Revisions).",
        "Compare offered budget against the illustrative cost range.",
        "Review timeline classification (Realistic, Aggressive, or Unrealistic) and why.",
      ],
    },
    {
      num: 5,
      shortTitle: "Clarifications",
      title: "Step 5: Prioritized Clarification Engine",
      engine: "QUESTIONS + ANSWERS",
      engineColor: "teal",
      purpose: "Turn Unclear and Missing items into prioritized client questions, record client answers, and update scope.",
      aiVsRule: "User-entered client replies explicitly promote requirements and recalculate risk buffers.",
      workflow: [
        "Copy the ready-to-send clarification message for WhatsApp or email.",
        "Enter the client's actual reply next to each unresolved question.",
        "Click 'Save Answer & Update Scope' to promote resolved items to Confirmed.",
      ],
    },
    {
      num: 6,
      shortTitle: "Reality Simulator",
      title: "Step 6: Project Reality & Trade-Off Simulator",
      engine: "DETERMINISTIC SANDBOX",
      engineColor: "amber",
      purpose: "Adjust features, budget, deadline, and daily hours to see immediate impact and compare achievable alternatives.",
      aiVsRule: "Instant deterministic recalculation with one-click MVP alternatives and persisted saving.",
      workflow: [
        "Adjust budget, deadline, daily working hours, or toggle individual deliverables.",
        "Compare the 3 calculated achievable alternatives (Phase 1 MVP, Renegotiate, Confirmed Only).",
        "Click 'Save Simulation Changes' to persist your chosen trade-offs.",
      ],
    },
    {
      num: 7,
      shortTitle: "Brief & Guardian",
      title: "Step 7: Editable Brief & Scope Change Guardian",
      engine: "APPROVAL + DIFF",
      engineColor: "emerald",
      purpose: "Edit and export a formal project brief, lock an approved baseline, and evaluate mid-project requests with human approval.",
      aiVsRule: "Human sign-off is required before locking a baseline or approving any scope change.",
      workflow: [
        "Edit summary, exclusions, responsibilities, and acceptance criteria, then export (.md / .json / PDF).",
        "Click 'Lock & Approve Scope Baseline' to freeze v1 deliverables.",
        "Paste new client requests into Scope Change Guardian and approve, defer, or reject.",
      ],
    },
  ];

  const DEFAULT_BENCHMARKS = {
    INR: {
      symbol: "₹",
      code: "INR",
      region: "India (Freelance & Boutique Agency Reference)",
      source: "ScopePilot Illustrative Reference Rates (INR)",
      updated: "2026-11-15",
      note: "Illustrative reference rates for estimation. Override with your actual hourly rate at any time.",
      tiers: {
        junior: { label: "Junior Developer (1–2 yrs)", rate: 900, speed_factor: 1.25, default_daily_hours: 6.0 },
        mid: { label: "Mid-Level Full-Stack (3–5 yrs)", rate: 1600, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior / Lead Architect (6+ yrs)", rate: 2800, speed_factor: 0.82, default_daily_hours: 6.5 },
      },
    },
    USD: {
      symbol: "$",
      code: "USD",
      region: "Global / North America & EU Remote Reference",
      source: "ScopePilot Illustrative Reference Rates (USD)",
      updated: "2026-11-15",
      note: "Illustrative reference rates for estimation. Override with your actual hourly rate at any time.",
      tiers: {
        junior: { label: "Junior Developer (1–2 yrs)", rate: 30, speed_factor: 1.25, default_daily_hours: 6.0 },
        mid: { label: "Mid-Level Full-Stack (3–5 yrs)", rate: 60, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior / Lead Architect (6+ yrs)", rate: 105, speed_factor: 0.82, default_daily_hours: 6.5 },
      },
    },
  };

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMoney(amount, currency = "INR") {
    const val = Math.round(Number(amount) || 0);
    if (currency === "INR") {
      return "₹" + val.toLocaleString("en-IN");
    }
    return "$" + val.toLocaleString("en-US");
  }

  function computeLocalFeasibility(project, simOverride = null) {
    const benchmarks = window.ScopePilotState.benchmarks || DEFAULT_BENCHMARKS;
    const curr = project.currency === "USD" ? "USD" : "INR";
    const bench = benchmarks[curr] || DEFAULT_BENCHMARKS[curr];
    const tierKey = simOverride?.experience_tier || project.experience_tier || "mid";
    const tierInfo = bench.tiers[tierKey] || bench.tiers.mid;

    const customRate = simOverride && "custom_hourly_rate" in simOverride
      ? simOverride.custom_hourly_rate
      : project.custom_hourly_rate;
    const hourlyRate = customRate && Number(customRate) > 0 ? Number(customRate) : Number(tierInfo.rate);
    const dailyHours = Math.max(1, Math.min(16, Number(simOverride?.available_hours_per_day ?? project.available_hours_per_day ?? tierInfo.default_daily_hours)));
    const offeredBudget = Math.max(0, Number(simOverride?.offered_budget ?? project.offered_budget ?? 0));
    const deadlineDays = Math.max(1, Number(simOverride?.deadline_days ?? project.deadline_days ?? 14));

    const reqs = (project.requirements || []).map((r) => ({
      ...r,
      included: simOverride?.includedSet ? simOverride.includedSet.has(r.id) : Boolean(r.included),
    }));

    let confirmed = 0, unclear = 0, missing = 0;
    const activeReqs = [];
    for (const r of reqs) {
      if (r.status === "confirmed") confirmed++;
      else if (r.status === "missing") missing++;
      else unclear++;
      if (r.included) activeReqs.push(r);
    }

    const baseDev = Math.round(activeReqs.reduce((s, r) => s + Math.max(0, Number(r.base_hours) || 0), 0) * 10) / 10;
    const integrationBuf = Math.round(activeReqs.reduce((s, r) => s + Math.max(0, Number(r.dep_buffer) || 0), 0) * 10) / 10;
    const activeCount = activeReqs.length;
    const testingQa = activeCount > 0 ? Math.round((baseDev + integrationBuf) * 0.15 * 10) / 10 : 0;
    const deployHandover = activeCount > 0 ? (activeCount >= 5 ? 6 : 4) : 0;
    const revisionBuf = activeCount > 0 ? Math.round(baseDev * 0.10 * 10) / 10 : 0;
    const subtotal = Math.round((baseDev + integrationBuf + testingQa + deployHandover + revisionBuf) * 10) / 10;

    const activeUnconfirmed = activeReqs.filter((r) => r.status !== "confirmed").length;
    const ambiguityMult = Math.round((1 + activeUnconfirmed * 0.06) * 100) / 100;
    const speedFactor = Number(tierInfo.speed_factor);

    const expectedHours = activeCount > 0 ? Math.max(4, Math.round(subtotal * speedFactor * ambiguityMult)) : 0;
    const minHours = activeCount > 0 ? Math.max(4, Math.round(expectedHours * 0.88)) : 0;
    const maxHours = activeCount > 0 ? Math.max(minHours + 2, Math.round(expectedHours * 1.18)) : 0;

    const minCost = Math.round(minHours * hourlyRate);
    const expectedCost = Math.round(expectedHours * hourlyRate);
    const maxCost = Math.round(maxHours * hourlyRate);

    const devWorkingDays = expectedHours > 0 ? Math.ceil(expectedHours / dailyHours) : 0;
    let feedbackQaDays = 0;
    if (activeCount > 0) {
      feedbackQaDays = expectedHours <= 35 ? 1 : expectedHours <= 85 ? 2 : 3;
      if (activeUnconfirmed >= 2) feedbackQaDays += 1;
    }
    const totalWorkingDays = devWorkingDays + feedbackQaDays;
    const realisticCalendarDays = totalWorkingDays > 0 ? Math.max(2, Math.ceil(totalWorkingDays * (7 / 5))) : 0;

    const budgetRatio = minCost > 0 ? offeredBudget / minCost : 1.5;
    const timelineRatio = realisticCalendarDays > 0 ? deadlineDays / realisticCalendarDays : 1.5;

    let budget_status;
    if (activeCount === 0) {
      budget_status = { label: "No Deliverables Selected", tone: "amber", desc: "Enable at least one deliverable to evaluate budget." };
    } else if (budgetRatio < 0.75) {
      budget_status = {
        label: "Severe Under-Budget Risk",
        tone: "rose",
        desc: `Offered budget is ${Math.round((1 - budgetRatio) * 100)}% below minimum illustrative estimate (${formatMoney(minCost, curr)}).`,
      };
    } else if (budgetRatio < 1.0) {
      budget_status = {
        label: "Tight Budget Margin",
        tone: "amber",
        desc: "Slightly below minimum estimate; requires strict v1 scope boundaries.",
      };
    } else {
      budget_status = {
        label: "Healthy Budget",
        tone: "emerald",
        desc: "Offered budget falls within or above the illustrative cost range.",
      };
    }

    let classification = "Realistic", tone = "emerald", reason = "";
    if (activeCount === 0) {
      tone = "amber";
      reason = "No active deliverables selected.";
    } else if (timelineRatio < 0.72) {
      classification = "Unrealistic";
      tone = "rose";
      reason = `Needs ~${realisticCalendarDays} calendar days (${devWorkingDays} dev + ${feedbackQaDays} QA/feedback days at ${dailyHours}h/day) vs. ${deadlineDays} days requested.`;
    } else if (timelineRatio < 0.95) {
      classification = "Aggressive";
      tone = "amber";
      reason = `Tight margin: requires ~${realisticCalendarDays} calendar days vs. ${deadlineDays} days requested.`;
    } else {
      reason = `${deadlineDays} requested days cover ~${realisticCalendarDays} calendar days (${devWorkingDays} dev + ${feedbackQaDays} QA/feedback days at ${dailyHours}h/day).`;
    }

    const dealScore = activeCount > 0
      ? Math.min(100, Math.max(10, Math.min(50, Math.round(budgetRatio * 45)) + Math.min(35, Math.round(timelineRatio * 32)) + Math.max(0, 15 - activeUnconfirmed * 4)))
      : 0;

    return {
      currency: curr,
      currency_symbol: bench.symbol,
      benchmark: {
        region: bench.region,
        source: customRate && Number(customRate) > 0 ? "Custom Hourly Rate Override" : bench.source,
        benchmark_kind: customRate && Number(customRate) > 0 ? "custom_override" : "illustrative_reference",
        updated: bench.updated,
        note: bench.note,
        tiers: bench.tiers,
      },
      assumptions: {
        experience_tier: tierKey,
        tier_label: tierInfo.label,
        hourly_rate: hourlyRate,
        speed_factor: speedFactor,
        available_hours_per_day: dailyHours,
        testing_qa_pct: 15,
        revision_buffer_pct: 10,
        deployment_handover_hours: deployHandover,
        ambiguity_pct_per_unconfirmed: 6,
        workweek_ratio: "5 working days per 7 calendar days",
      },
      counts: {
        total: reqs.length,
        active: activeCount,
        deferred: reqs.length - activeCount,
        confirmed,
        unclear,
        missing,
        active_unconfirmed: activeUnconfirmed,
      },
      hours: {
        base_dev: baseDev,
        integration_buffer: integrationBuf,
        testing_qa: testingQa,
        deployment_handover: deployHandover,
        revision_buffer: revisionBuf,
        subtotal,
        ambiguity_multiplier: ambiguityMult,
        min: minHours,
        expected: expectedHours,
        max: maxHours,
      },
      cost: { offered_budget: offeredBudget, min: minCost, expected: expectedCost, max: maxCost },
      timeline: {
        requested_days: deadlineDays,
        dev_working_days: devWorkingDays,
        feedback_qa_days: feedbackQaDays,
        total_working_days: totalWorkingDays,
        realistic_calendar_days: realisticCalendarDays,
        classification,
        tone,
        reason,
      },
      budget_status,
      deal_score: dealScore,
      alternatives: project.feasibility?.alternatives || [],
    };
  }

  function createEmptyDraftProject(currency = "INR") {
    return {
      id: null,
      is_sample: false,
      is_new_draft: true,
      title: "",
      client_name: "",
      project_context: "Web Application",
      raw_text: "",
      offered_budget: currency === "INR" ? 60000 : 1800,
      currency,
      deadline_days: 14,
      experience_tier: "mid",
      available_hours_per_day: 6.5,
      custom_hourly_rate: null,
      constraints: [],
      exclusions: [
        "Custom native iOS/Android mobile apps unless explicitly listed in Confirmed Deliverables",
        "Commercial copywriting, brand logo design, or stock/product photography",
        "Third-party SaaS, API messaging, and cloud hosting fees (billed directly to client)",
        "Post-launch feature additions beyond 2 consolidated rounds of minor UI revisions",
      ],
      brief_summary: "",
      responsibilities: {
        client: [
          "Provide brand assets, domain access, and third-party API accounts/keys on time",
          "Review staging builds and submit consolidated feedback within 48 hours",
        ],
        developer: [
          "Deliver all confirmed v1 requirements with responsive layout and baseline QA",
          "Provide deployment handover notes and source repository access upon milestone completion",
        ],
      },
      acceptance_criteria: [
        "All Confirmed v1 deliverables function end-to-end on agreed desktop and mobile viewports",
        "Critical payment/auth flows pass staging verification before production release",
        "Up to 2 consolidated rounds of minor UI/copy revisions included within agreed scope",
      ],
      extraction_source: "Not Yet Analyzed",
      extraction_notes: "",
      baseline_locked: false,
      requirements: [],
      baselines: [],
      scope_changes: [],
    };
  }

  window.ScopePilotState = {
    STEPS_META,
    DEFAULT_BENCHMARKS,
    esc,
    formatMoney,
    computeLocalFeasibility,
    createEmptyDraftProject,
    currentStep: 1,
    explainerOpen: true,
    user: null,
    systemStatus: { llm_configured: false, llm_provider: "checking", demo_account_enabled: true },
    benchmarks: DEFAULT_BENCHMARKS,
    samples: [],
    projectsList: [],
    activeProject: createEmptyDraftProject("INR"),
    simDraft: null,
    scopeCreepInput: "",
    busy: {
      saving: false,
      analyzing: false,
      simulating: false,
      checkingCreep: false,
      auth: false,
    },
    lastError: null,
  };
})();
