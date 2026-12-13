/**
 * ScopePilot Client State, Safe Escaping, Step Metadata, and Local Calculation Mirror
 */
(function () {
  const STEPS_META = [
    { num: 1, shortTitle: "Project Details", subtitle: "Enter your client's request, budget, and target deadline." },
    { num: 2, shortTitle: "Requirements", subtitle: "Review the deliverables, constraints, and client quotes found in the request." },
    { num: 3, shortTitle: "Review Gaps", subtitle: "Check what is confirmed, unclear, or missing before you quote." },
    { num: 4, shortTitle: "Clarify", subtitle: "Send clear questions to your client and save their answers." },
    { num: 5, shortTitle: "Budget & Time", subtitle: "See whether the client's budget and deadline cover the real effort." },
    { num: 6, shortTitle: "Simulator", subtitle: "Adjust scope, budget, deadline, or daily hours to find a realistic plan." },
    { num: 7, shortTitle: "Project Brief", subtitle: "Edit, export, and lock your final agreement with the client." },
    { num: 8, shortTitle: "Scope Monitor", subtitle: "Check new client requests against your locked brief before saying yes." },
  ];

  const DEFAULT_BENCHMARKS = {
    INR: {
      symbol: "₹",
      code: "INR",
      region: "India Reference Rates",
      source: "Standard Reference Rates",
      updated: "2026-11-15",
      note: "Reference rates are starting estimates. You can enter your own hourly rate anytime.",
      tiers: {
        junior: { label: "Junior (1–2 yrs)", rate: 900, speed_factor: 1.25, default_daily_hours: 6.0 },
        mid: { label: "Mid-Level (3–5 yrs)", rate: 1600, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 2800, speed_factor: 0.82, default_daily_hours: 6.5 },
      },
    },
    USD: {
      symbol: "$",
      code: "USD",
      region: "Global Remote Reference Rates",
      source: "Standard Reference Rates",
      updated: "2026-11-15",
      note: "Reference rates are starting estimates. You can enter your own hourly rate anytime.",
      tiers: {
        junior: { label: "Junior (1–2 yrs)", rate: 30, speed_factor: 1.25, default_daily_hours: 6.0 },
        mid: { label: "Mid-Level (3–5 yrs)", rate: 60, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 105, speed_factor: 0.82, default_daily_hours: 6.5 },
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
      budget_status = { label: "No Deliverables Selected", tone: "amber", desc: "Select at least one deliverable to estimate cost." };
    } else if (budgetRatio < 0.75) {
      budget_status = {
        label: "Under Budget",
        tone: "rose",
        desc: `Offered budget is ${Math.round((1 - budgetRatio) * 100)}% below the minimum estimate (${formatMoney(minCost, curr)}).`,
      };
    } else if (budgetRatio < 1.0) {
      budget_status = {
        label: "Tight Budget",
        tone: "amber",
        desc: "Slightly below the estimated minimum; keep scope tightly bounded.",
      };
    } else {
      budget_status = {
        label: "Realistic Budget",
        tone: "emerald",
        desc: "Client's budget fits within the estimated cost range.",
      };
    }

    let classification = "Realistic", tone = "emerald", reason = "";
    if (activeCount === 0) {
      tone = "amber";
      reason = "No active deliverables selected.";
    } else if (timelineRatio < 0.72) {
      classification = "Unrealistic";
      tone = "rose";
      reason = `Needs about ${realisticCalendarDays} calendar days (${devWorkingDays} build days + ${feedbackQaDays} testing/review days at ${dailyHours}h/day) vs. ${deadlineDays} days requested.`;
    } else if (timelineRatio < 0.95) {
      classification = "Aggressive";
      tone = "amber";
      reason = `Very tight: needs about ${realisticCalendarDays} calendar days vs. ${deadlineDays} days requested, leaving little room for delays.`;
    } else {
      reason = `${deadlineDays} days comfortably covers about ${realisticCalendarDays} calendar days (${devWorkingDays} build days + ${feedbackQaDays} testing/review days).`;
    }

    const dealScore = activeCount > 0
      ? Math.min(100, Math.max(10, Math.min(50, Math.round(budgetRatio * 45)) + Math.min(35, Math.round(timelineRatio * 32)) + Math.max(0, 15 - activeUnconfirmed * 4)))
      : 0;

    return {
      currency: curr,
      currency_symbol: bench.symbol,
      benchmark: {
        region: bench.region,
        source: customRate && Number(customRate) > 0 ? "Your Custom Rate" : bench.source,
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
        workweek_ratio: "5 working days per week",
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

  function getProjectDashboardSummary(project, feasibility) {
    const reqs = project.requirements || [];
    const unresolvedCount = reqs.filter((r) => r.status !== "confirmed").length;
    const pendingChanges = (project.scope_changes || []).filter((c) => c.approval_status === "pending").length;

    if (project.is_sample) {
      return {
        statusLabel: "Example Project",
        statusTone: "amber",
        pendingLabel: `${unresolvedCount} item(s) need clarification`,
        nextText: "Explore the steps or save an editable copy to your workspace.",
        nextStep: 2,
        nextBtnLabel: "View Extracted Requirements",
      };
    }

    if (!project.id || reqs.length === 0) {
      return {
        statusLabel: project.id ? "Saved Draft" : "New Project",
        statusTone: "slate",
        pendingLabel: "Requirements not analyzed yet",
        nextText: "Enter the client's message, budget, and deadline, then run requirement analysis.",
        nextStep: 1,
        nextBtnLabel: "Enter Project Details",
      };
    }

    if (project.baseline_locked) {
      if (pendingChanges > 0) {
        return {
          statusLabel: "Brief Locked",
          statusTone: "emerald",
          pendingLabel: `${pendingChanges} new client request(s) waiting for your decision`,
          nextText: "Review pending scope change requests and decide whether to approve, defer, or reject.",
          nextStep: 8,
          nextBtnLabel: "Review Scope Requests",
        };
      }
      return {
        statusLabel: "Brief Locked",
        statusTone: "emerald",
        pendingLabel: "All baseline deliverables locked",
        nextText: "Paste any new client messages in Scope Monitor to check if they add extra work.",
        nextStep: 8,
        nextBtnLabel: "Monitor Scope Changes",
      };
    }

    if (unresolvedCount > 0) {
      return {
        statusLabel: "Needs Clarification",
        statusTone: "amber",
        pendingLabel: `${unresolvedCount} unclear or missing item(s)`,
        nextText: "Send clarification questions to your client or resolve the gaps before locking your brief.",
        nextStep: 4,
        nextBtnLabel: "Ask Client Questions",
      };
    }

    if (feasibility.budget_status.tone === "rose" || feasibility.timeline.tone === "rose") {
      return {
        statusLabel: "Budget / Timeline Risk",
        statusTone: "rose",
        pendingLabel: "Budget or deadline does not match estimated effort",
        nextText: "Use the Simulator to adjust scope, budget, or timeline before locking your brief.",
        nextStep: 6,
        nextBtnLabel: "Open Simulator",
      };
    }

    return {
      statusLabel: "Ready for Brief",
      statusTone: "teal",
      pendingLabel: "All requirements confirmed",
      nextText: "Review, export, and lock your final Project Brief.",
      nextStep: 7,
      nextBtnLabel: "Finalize Project Brief",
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
        "Custom native iOS/Android mobile apps unless listed in Confirmed Deliverables",
        "Copywriting, logo design, or commercial product photography",
        "Third-party SaaS, messaging, and cloud hosting fees (paid directly by client)",
        "Feature additions beyond 2 rounds of minor revisions",
      ],
      brief_summary: "",
      responsibilities: {
        client: [
          "Provide brand assets, domain access, and third-party accounts on time",
          "Review staging builds and share consolidated feedback within 48 hours",
        ],
        developer: [
          "Deliver all confirmed deliverables with responsive layout and testing",
          "Share deployment notes and source code access upon completion",
        ],
      },
      acceptance_criteria: [
        "All confirmed deliverables work end-to-end on desktop and mobile browsers",
        "Core checkout or login flows pass staging checks before launch",
        "Includes up to 2 consolidated rounds of minor UI or text revisions",
      ],
      extraction_source: "",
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
    getProjectDashboardSummary,
    createEmptyDraftProject,
    currentStep: 1,
    showAdvancedIntake: false,
    showCostBreakdown: false,
    user: null,
    systemStatus: { llm_configured: false, demo_account_enabled: true },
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
