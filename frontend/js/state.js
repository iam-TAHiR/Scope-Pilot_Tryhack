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
      region: "India — Domestic (India Client)",
      source: "Payoneer Freelancer Income Report (Derived Tier Bands)",
      note: "Derived freelance consulting bands in INR, NOT employee CTC wages. Static FX ref updated 2026-12-19.",
      tiers: {
        junior: { label: "Junior (0–2 yrs)", rate: 680, low_rate: 500, high_rate: 950, speed_factor: 1.2, default_daily_hours: 6.0 },
        mid: { label: "Intermediate (3–5 yrs)", rate: 1450, low_rate: 1050, high_rate: 1950, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 2800, low_rate: 2000, high_rate: 3600, speed_factor: 0.85, default_daily_hours: 6.5 },
      },
    },
    USD: {
      symbol: "$",
      code: "USD",
      region: "United States — Domestic (US Onshore)",
      source: "Arc.dev & Clutch.co US Guides (Derived Tier Bands)",
      note: "Derived US onshore freelance/contractor bands; BLS W-2 employee wages are context only.",
      tiers: {
        junior: { label: "Junior (0–2 yrs)", rate: 50, low_rate: 38, high_rate: 65, speed_factor: 1.2, default_daily_hours: 6.0 },
        mid: { label: "Intermediate (3–5 yrs)", rate: 86, low_rate: 62, high_rate: 110, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 135, low_rate: 100, high_rate: 175, speed_factor: 0.85, default_daily_hours: 6.5 },
      },
    },
    EUR: {
      symbol: "€",
      code: "EUR",
      region: "Europe Remote Billing (Static FX over US Remote USD)",
      source: "Upwork & Arc.dev Global Remote (Static Billing FX 2026-12-19)",
      note: "Converted using static billing FX 1 USD = 0.92 EUR (updated 2026-12-19; not live exchange rate).",
      tiers: {
        junior: { label: "Junior (0–2 yrs)", rate: 35, low_rate: 23, high_rate: 48, speed_factor: 1.2, default_daily_hours: 6.0 },
        mid: { label: "Intermediate (3–5 yrs)", rate: 63, low_rate: 44, high_rate: 85, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 101, low_rate: 72, high_rate: 138, speed_factor: 0.85, default_daily_hours: 6.5 },
      },
    },
    GBP: {
      symbol: "£",
      code: "GBP",
      region: "United Kingdom — Domestic (UK Contractor)",
      source: "ITJobsWatch UK & YunoJuno (Day Rate ÷ 7.5h)",
      note: "Derived UK contractor hourly bands (÷ 7.5 billable hrs/day); never derived from USD FX.",
      tiers: {
        junior: { label: "Junior (0–2 yrs)", rate: 46, low_rate: 38, high_rate: 54, speed_factor: 1.2, default_daily_hours: 6.0 },
        mid: { label: "Intermediate (3–5 yrs)", rate: 70, low_rate: 56, high_rate: 80, speed_factor: 1.0, default_daily_hours: 6.5 },
        senior: { label: "Senior (6+ yrs)", rate: 85, low_rate: 76, high_rate: 98, speed_factor: 0.85, default_daily_hours: 6.5 },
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

  const DEVELOPER_LOCATIONS = {
    IN: "India",
    US: "United States",
    GB: "United Kingdom",
  };

  const CLIENT_LOCATIONS = {
    IN: "India",
    US: "United States",
    GB: "United Kingdom",
    GLOBAL: "Global / Remote",
  };

  const MARKET_SEGMENTS = {
    domestic: "Domestic Market",
    international: "International / Cross-Border",
  };

  const PRICING_MODES = {
    multi_role_team: "Multi-Role Team",
    solo_fullstack: "Solo Full-Stack Freelancer",
  };

  function inferDefaultDevLocation(currency) {
    const c = String(currency || "INR").toUpperCase();
    if (c === "USD") return "US";
    if (c === "GBP") return "GB";
    return "IN";
  }

  function inferMarketSegment(devLoc, cliLoc) {
    if (!cliLoc || cliLoc === "GLOBAL") return "international";
    return devLoc === cliLoc ? "domestic" : "international";
  }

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
    const devLoc = project?.developer_location || inferDefaultDevLocation(curr);
    const cliLoc = project?.client_location || devLoc;
    const seg = project?.market_segment || inferMarketSegment(devLoc, cliLoc);
    const cat = window.ScopePilotState?.benchmarkCatalog;
    const mkt = cat?.markets?.[`${devLoc}_${seg}`];
    const baseBench = (window.ScopePilotState.benchmarks && window.ScopePilotState.benchmarks[curr]) || DEFAULT_BENCHMARKS[curr] || DEFAULT_BENCHMARKS.INR;
    let bench = baseBench;
    if (mkt) {
      const fxMap = cat?.billing_fx_from_usd || { USD: 1.0, INR: 84.0, GBP: 0.79, EUR: 0.92 };
      const natCurr = mkt.native_currency || "USD";
      const fx = natCurr === curr ? 1.0 : ((fxMap[curr] || 1.0) / (fxMap[natCurr] || 1.0));
      const fs = mkt.roles?.full_stack;
      if (fs) {
        const tiersResolved = {};
        ["junior", "mid", "senior"].forEach((tKey) => {
          const tMeta = mkt.tiers?.[tKey] || baseBench.tiers[tKey];
          const band = fs[tKey] || { low: 0, median: 0, high: 0 };
          tiersResolved[tKey] = {
            ...tMeta,
            rate: Math.round(Number(band.median || 0) * fx),
            low_rate: Math.round(Number(band.low || 0) * fx),
            high_rate: Math.round(Number(band.high || 0) * fx),
          };
        });
        bench = {
          ...baseBench,
          symbol: (DEFAULT_BENCHMARKS[curr] || DEFAULT_BENCHMARKS.USD).symbol,
          code: curr,
          region: `${mkt.country_label} — ${mkt.segment_label}`,
          source: fs.source_name || baseBench.source,
          native_currency: natCurr,
          billing_fx_applied: natCurr !== curr,
          fx_rate: fx,
          tiers: tiersResolved,
        };
      }
    }
    const reqs = project?.requirements || [];
    return {
      currency: curr,
      currency_symbol: bench.symbol,
      project_category: project?.project_category || "web_app",
      project_category_label: PROJECT_CATEGORIES[project?.project_category || "web_app"] || "Web Application",
      benchmark: { ...bench, benchmark_kind: "market_grounded_configurable" },
      scope_classification: { tier: "basic_mvp", label: "Basic MVP", reason: "Preliminary draft", signals: [] },
      estimate_confidence: { level: "Low", is_preliminary: true, reason: "Analyze requirements to calculate estimate." },
      feature_groups: { confirmed: [], assumed: [], excluded: [] },
      role_breakdown: [],
      third_party_services: [],
      assumptions: {
        scope_tier: "basic_mvp",
        scope_tier_label: "Basic MVP",
        experience_tier: project?.experience_tier || "mid",
        tier_label: bench.tiers[project?.experience_tier || "mid"].label,
        hourly_rate: project?.custom_hourly_rate || bench.tiers[project?.experience_tier || "mid"].rate,
        effective_blended_rate: project?.custom_hourly_rate || bench.tiers[project?.experience_tier || "mid"].rate,
        parallel_factor: 1.0,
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
      hours: { base_dev: 0, ui_ux: 0, frontend: 0, backend: 0, integration_buffer: 0, testing_qa: 0, deployment_handover: 0, documentation: 0, testing_and_deployment: 0, revision_buffer: 0, contingency_buffer: 0, ambiguity_multiplier: 1, min: 0, expected: 0, max: 0 },
      cost: { offered_budget: project?.offered_budget || 0, minimum_viable_quotation: 0, confirmed_only_cost: 0, low: 0, min: 0, expected: 0, high: 0, max: 0, budget_difference: 0, breakdown: {} },
      timeline: { requested_days: project?.deadline_days || 14, person_days: 0, parallel_factor: 1, dev_working_days: 0, integration_days: 0, testing_days: 0, deployment_days: 0, feedback_qa_days: 0, total_working_days: 0, realistic_calendar_days: 0, classification: "Realistic", tone: "slate", reason: "Analyze requirements to calculate timeline." },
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
    const devLoc = inferDefaultDevLocation(currency);
    const cliLoc = devLoc;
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
      developer_location: devLoc,
      client_location: cliLoc,
      market_segment: inferMarketSegment(devLoc, cliLoc),
      pricing_mode: "multi_role_team",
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

  function formatRelativeDate(isoStr) {
    if (!isoStr) return "Just now";
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return "Recently";
    const diffMs = Date.now() - dt.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 2) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHrs = Math.floor(diffMins / 60);
    if (diffHrs < 24) return `${diffHrs}h ago`;
    const diffDays = Math.floor(diffHrs / 24);
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays}d ago`;
    return dt.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function deriveProjectDashboardStatus(summary, detail) {
    const reqCount = summary.requirement_count ?? (detail?.requirements?.length || 0);
    const pendingChanges = (detail?.scope_changes || []).filter(
      (c) => c.approval_status === "pending" || c.approval_status === "clarification_requested"
    ).length;
    const feas = detail?.feasibility;

    if (summary.baseline_locked && pendingChanges === 0) {
      return { key: "completed", label: "Completed", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" };
    }
    if (reqCount === 0) {
      return { key: "draft", label: "Draft", cls: "bg-slate-100 text-slate-700 border-slate-200" };
    }
    const isRisky =
      (typeof summary.deal_score === "number" && summary.deal_score > 0 && summary.deal_score < 60) ||
      feas?.budget_status?.tone === "rose" ||
      feas?.timeline?.tone === "rose" ||
      pendingChanges > 0;
    if (isRisky) {
      return { key: "needs_attention", label: "Needs Attention", cls: "bg-amber-50 text-amber-800 border-amber-200" };
    }
    return { key: "in_progress", label: "In Progress", cls: "bg-teal-50 text-teal-800 border-teal-200" };
  }

  window.ScopePilotState = {
    STEPS_META,
    DEFAULT_BENCHMARKS,
    PROJECT_CATEGORIES,
    DEVELOPER_LOCATIONS,
    CLIENT_LOCATIONS,
    MARKET_SEGMENTS,
    PRICING_MODES,
    inferDefaultDevLocation,
    inferMarketSegment,
    esc,
    formatMoney,
    formatRelativeDate,
    deriveProjectDashboardStatus,
    getActiveFeasibility,
    getProjectDashboardSummary,
    createEmptyDraftProject,
    activeView: "dashboard", // dashboard | projects | workflow | settings | help
    preferredCurrency: "INR",
    selectedBenchmarkMarketKey: "IN_domestic",
    selectedBenchmarkTier: "mid",
    benchmarkCatalog: null,
    projectSearchQuery: "",
    projectStatusFilter: "all",
    projectDetailsById: {},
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
