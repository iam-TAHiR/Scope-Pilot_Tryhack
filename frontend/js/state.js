/**
 * ScopePilot Client State, Safe Escaping, Step Metadata, and Display Helpers
 * Financial & timeline calculations come from the backend estimation engine (`feasibility.py`).
 */
(function () {
  const STEPS_META = [
    { num: 1, shortTitle: "Project Details", subtitle: "Enter your client's request, budget, and target deadline." },
    { num: 2, shortTitle: "Requirements", subtitle: "Inspect evidence-grounded requirements, supporting quotes, dependencies, and contradictions." },
    { num: 3, shortTitle: "Review Gaps", subtitle: "Confirm clear scope, flag ambiguities, adjust complexity, or add missed items." },
    { num: 4, shortTitle: "Clarify", subtitle: "Send prioritized questions to your client and save their answers as new evidence." },
    { num: 5, shortTitle: "Budget & Timeline", subtitle: "Review feature-level effort, pricing benchmarks, timeline feasibility, and assumptions." },
    { num: 6, shortTitle: "Simulator", subtitle: "Test scope, complexity, availability, buffer, and budget changes against the original plan." },
    { num: 7, shortTitle: "Project Brief", subtitle: "Edit, export, and lock your approved project baseline with version history." },
    { num: 8, shortTitle: "Scope Monitor", subtitle: "Evaluate new client requests against your locked baseline and approve or reject changes." },
  ];

  const DEFAULT_BENCHMARKS = {
    INR: {
      symbol: "₹",
      code: "INR",
      region: "India (Illustrative Reference)",
      source: "Illustrative Reference Rates",
      note: "Illustrative reference rates for estimation. Override with your actual hourly rate anytime.",
      tiers: {
        junior: { label: "Junior (1–2 yrs)", rate: 900, speed_factor: 1.25, default_daily_hours: 6.0 },
        mid: { label: "Mid-Level (3–5 yrs)", rate: 1600, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 2800, speed_factor: 0.82, default_daily_hours: 6.5 },
      },
    },
    USD: {
      symbol: "$",
      code: "USD",
      region: "Global Remote (Illustrative Reference)",
      source: "Illustrative Reference Rates",
      note: "Illustrative reference rates for estimation. Override with your actual hourly rate anytime.",
      tiers: {
        junior: { label: "Junior (1–2 yrs)", rate: 30, speed_factor: 1.25, default_daily_hours: 6.0 },
        mid: { label: "Mid-Level (3–5 yrs)", rate: 60, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 105, speed_factor: 0.82, default_daily_hours: 6.5 },
      },
    },
    EUR: {
      symbol: "€",
      code: "EUR",
      region: "Europe Remote (Illustrative Reference)",
      source: "Illustrative Reference Rates",
      note: "Derived via illustrative 0.92 EUR/USD conversion. Override with your actual hourly rate anytime.",
      tiers: {
        junior: { label: "Junior (1–2 yrs)", rate: 28, speed_factor: 1.25, default_daily_hours: 6.0 },
        mid: { label: "Mid-Level (3–5 yrs)", rate: 55, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 96, speed_factor: 0.82, default_daily_hours: 6.5 },
      },
    },
    GBP: {
      symbol: "£",
      code: "GBP",
      region: "UK Remote (Illustrative Reference)",
      source: "Illustrative Reference Rates",
      note: "Derived via illustrative 0.79 GBP/USD conversion. Override with your actual hourly rate anytime.",
      tiers: {
        junior: { label: "Junior (1–2 yrs)", rate: 24, speed_factor: 1.25, default_daily_hours: 6.0 },
        mid: { label: "Mid-Level (3–5 yrs)", rate: 48, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 83, speed_factor: 0.82, default_daily_hours: 6.5 },
      },
    },
  };

  const PROJECT_CATEGORIES = {
    web_app: "Web Application",
    ecommerce: "E-Commerce Storefront",
    saas: "B2B / B2C SaaS Platform",
    booking_portal: "Booking & Scheduling Portal",
    mobile_app: "Mobile Application",
    internal_tool: "Internal Operations Tool",
    ai_automation: "AI / Workflow Automation",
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
    const sym = (DEFAULT_BENCHMARKS[currency] || DEFAULT_BENCHMARKS.USD).symbol;
    const sign = val < 0 ? "-" : "";
    const abs = Math.abs(val);
    if (currency === "INR") {
      return sign + sym + abs.toLocaleString("en-IN");
    }
    return sign + sym + abs.toLocaleString("en-US");
  }

  function getActiveFeasibility(project) {
    if (project?.feasibility) return project.feasibility;
    const curr = project?.currency || "INR";
    const bench = (window.ScopePilotState.benchmarks && window.ScopePilotState.benchmarks[curr]) || DEFAULT_BENCHMARKS[curr] || DEFAULT_BENCHMARKS.INR;
    const reqs = project?.requirements || [];
    return {
      currency: curr,
      currency_symbol: bench.symbol,
      project_category: project?.project_category || "web_app",
      project_category_label: PROJECT_CATEGORIES[project?.project_category || "web_app"] || "Web Application",
      benchmark: { ...bench, benchmark_kind: "illustrative_reference" },
      assumptions: {
        experience_tier: project?.experience_tier || "mid",
        tier_label: bench.tiers[project?.experience_tier || "mid"].label,
        hourly_rate: project?.custom_hourly_rate || bench.tiers[project?.experience_tier || "mid"].rate,
        available_hours_per_day: project?.available_hours_per_day || 6.5,
        available_hours_per_week: (project?.available_hours_per_day || 6.5) * 5,
        revision_buffer_pct: project?.revision_buffer_pct ?? 10,
        contingency_buffer_pct: project?.contingency_buffer_pct ?? 0,
      },
      counts: {
        total: reqs.length,
        active: reqs.filter((r) => r.included).length,
        confirmed: reqs.filter((r) => r.status === "confirmed").length,
        unclear: reqs.filter((r) => r.status === "unclear").length,
        missing: reqs.filter((r) => r.status === "missing").length,
      },
      feature_contributions: [],
      hours: { base_dev: 0, integration_buffer: 0, testing_qa: 0, deployment_handover: 0, documentation: 0, revision_buffer: 0, contingency_buffer: 0, ambiguity_multiplier: 1, min: 0, expected: 0, max: 0 },
      cost: { offered_budget: project?.offered_budget || 0, minimum_viable_quotation: 0, min: 0, expected: 0, max: 0, budget_difference: 0, breakdown: {} },
      timeline: { requested_days: project?.deadline_days || 14, dev_working_days: 0, feedback_qa_days: 0, total_working_days: 0, realistic_calendar_days: 0, classification: "Realistic", tone: "slate", reason: "Analyze requirements to calculate timeline." },
      budget_status: { label: "Not Calculated", tone: "slate", desc: "Analyze requirements to calculate quotation." },
      deal_score: 0,
      explanation: {},
      alternatives: [],
    };
  }

  function getProjectDashboardSummary(project, feasibility) {
    const reqs = project.requirements || [];
    const unresolvedCount = reqs.filter((r) => r.status !== "confirmed").length;
    const pendingChanges = (project.scope_changes || []).filter(
      (c) => c.approval_status === "pending" || c.approval_status === "clarification_requested"
    ).length;

    if (project.is_sample) {
      return {
        statusLabel: "Example Project",
        statusTone: "amber",
        pendingLabel: `${unresolvedCount} item(s) need clarification`,
        nextStep: 2,
        nextBtnLabel: "View Extracted Requirements",
      };
    }

    if (!project.id || reqs.length === 0) {
      return {
        statusLabel: project.id ? "Saved Draft" : "New Project",
        statusTone: "slate",
        pendingLabel: "Requirements not analyzed yet",
        nextStep: 1,
        nextBtnLabel: "Enter Project Details",
      };
    }

    if (project.baseline_locked) {
      if (pendingChanges > 0) {
        return {
          statusLabel: "Brief Locked",
          statusTone: "emerald",
          pendingLabel: `${pendingChanges} new scope request(s) awaiting decision`,
          nextStep: 8,
          nextBtnLabel: "Review Scope Requests",
        };
      }
      return {
        statusLabel: "Brief Locked",
        statusTone: "emerald",
        pendingLabel: "Baseline locked & protected",
        nextStep: 8,
        nextBtnLabel: "Monitor Scope Changes",
      };
    }

    if (unresolvedCount > 0) {
      return {
        statusLabel: "Needs Clarification",
        statusTone: "amber",
        pendingLabel: `${unresolvedCount} unclear or missing item(s)`,
        nextStep: 4,
        nextBtnLabel: "Ask Client Questions",
      };
    }

    if (feasibility.budget_status.tone === "rose" || feasibility.timeline.tone === "rose") {
      return {
        statusLabel: "Budget / Timeline Risk",
        statusTone: "rose",
        pendingLabel: "Budget or deadline does not cover estimated effort",
        nextStep: 6,
        nextBtnLabel: "Open Simulator",
      };
    }

    return {
      statusLabel: "Ready for Brief",
      statusTone: "teal",
      pendingLabel: "All requirements confirmed",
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
      project_category: "web_app",
      raw_text: "",
      offered_budget: currency === "INR" ? 60000 : 1800,
      currency,
      deadline_days: 14,
      experience_tier: "mid",
      available_hours_per_day: 6.5,
      custom_hourly_rate: null,
      revision_limit: 2,
      revision_buffer_pct: 10,
      contingency_buffer_pct: 0,
      constraints: [],
      contradictions: [],
      exclusions: [
        "Custom native iOS/Android mobile apps unless listed in Confirmed Deliverables",
        "Copywriting, logo design, or commercial product photography",
        "Third-party SaaS, messaging, and cloud hosting fees (paid directly by client)",
        "Feature additions beyond agreed rounds of minor revisions",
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
      feasibility: null,
    };
  }

  window.ScopePilotState = {
    STEPS_META,
    DEFAULT_BENCHMARKS,
    PROJECT_CATEGORIES,
    esc,
    formatMoney,
    getActiveFeasibility,
    getProjectDashboardSummary,
    createEmptyDraftProject,
    currentStep: 1,
    showAdvancedIntake: false,
    showCostBreakdown: true,
    expandedReqIds: new Set(),
    expandedProposalIds: new Set(),
    user: null,
    systemStatus: { llm_configured: false, demo_account_enabled: true, demo_credentials: null },
    benchmarks: DEFAULT_BENCHMARKS,
    samples: [],
    projectsList: [],
    activeProject: createEmptyDraftProject("INR"),
    simState: null, // { draft: {...}, originalFeasibility, simulatedFeasibility, deltas, loading }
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
