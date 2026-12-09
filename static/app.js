const todayIso = getLocalDateString(new Date());

const PRODUCT_CONFIG = {
  skin: {
    newTitle: "Novo Produto de Rosto (Skincare)",
    editTitle: "Editar Produto de Rosto",
    slotLabel: "Turno de uso",
    slots: ["", "Manhã", "Noite", "Manhã e Noite", "Pontual / Semanal"],
    subcats: [
      "Gel de limpeza",
      "Sérum",
      "Hidratante",
      "Protetor solar",
      "Ácido / Tratamento",
      "Tônico",
      "Demaquilante",
      "Esfoliante / Máscara",
    ],
  },
  hair: {
    newTitle: "Novo Produto de Cabelo",
    editTitle: "Editar Produto de Cabelo",
    slotLabel: "Etapa / Uso",
    slots: [
      "",
      "Hidratação (H)",
      "Nutrição (N)",
      "Reconstrução (R)",
      "Uso diário / Lavagem",
      "Finalização",
      "Pré-poo / Umectação",
    ],
    subcats: [
      "Shampoo",
      "Condicionador",
      "Máscara H",
      "Máscara N",
      "Máscara R",
      "Óleo reparador",
      "Leave-in / Creme",
      "Protetor térmico",
      "Acidificante / Tônico",
    ],
  },
};

const FREQ_LABELS = {
  daily: "Todos os dias",
  alternate_days: "Dia sim, dia não",
  adaptation_14d: "Adaptação 14d → diário",
  weekly: "Pontual / Semanal",
};

const OILINESS_LABELS = {
  baixa: "Baixa / Seca",
  media: "Média / Normal",
  alta: "Alta / Oleosa",
};

const SENSITIVITY_LABELS = {
  baixa: "Normal",
  media: "Levemente sensível",
  alta: "Irritada / Sensível",
};

const NOTE_COLOR_BORDER = {
  violet: "#7c3aed",
  sage: "#16a34a",
  sky: "#0284c7",
  rose: "#e11d48",
  coral: "#ea580c",
  amber: "#d97706",
  neutral: "#64748b",
};

const state = {
  selectedDate: todayIso,
  hubYear: new Date().getFullYear(),
  hubMonth: new Date().getMonth(),
  cycleYear: new Date().getFullYear(),
  cycleMonth: new Date().getMonth(),
  cycleSelectedDate: todayIso,

  habits: [],
  habitLogs: [],
  contexts: [],
  products: [],
  skinRoutine: { date: todayIso, morning: [], night: [], washes_today: 0 },
  skinEntries: [],
  cycleDays: [],
  cycleSummary: null,
  hairLogs: [],
  insights: null,
  subjects: [],
  sessions: [],
  notes: [],
  pendingFinance: [],
  financeAccounts: [],
  vehicleSummary: null,
  vehicleMaintenances: [],
  vehicleDocuments: [],
  peopleSummary: null,

  selectedCheckinHabits: new Set(),
  selectedSkinHabits: new Set(),
  selectedHairProducts: new Set(),
};

const brlFmt = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

// ==================== UTILITÁRIOS ====================

function getLocalDateString(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shiftDate(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return getLocalDateString(new Date(y, m - 1, d + deltaDays));
}

function daysBetween(isoA, isoB) {
  const [y1, m1, d1] = isoA.split("-").map(Number);
  const [y2, m2, d2] = isoB.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

function formatDateBR(isoDate) {
  if (!isoDate) return "—";
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

function formatMonthLabel(year, month) {
  return new Date(year, month, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(msg, type = "info") {
  window.atlasUI.toast(msg, { type });
}

function openModal(id) {
  document.getElementById(id)?.classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id)?.classList.add("hidden");
}

function showErrors(errors) {
  const banner = document.getElementById("error-banner");
  if (!banner) return;
  if (!errors.length) {
    banner.classList.add("hidden");
    banner.textContent = "";
    return;
  }
  banner.classList.remove("hidden");
  banner.innerHTML = `<strong>Aviso de conexão com a API:</strong> ${errors.map(escapeHtml).join(" · ")}`;
}

async function apiFetch(url, options = {}) {
  const cfg = { ...options };
  if (cfg.body && typeof cfg.body !== "string") {
    cfg.headers = { "Content-Type": "application/json", ...(cfg.headers || {}) };
    cfg.body = JSON.stringify(cfg.body);
  }
  const res = await fetch(url, cfg);
  if (!res.ok) {
    let detail = `Erro ${res.status}`;
    try {
      const err = await res.json();
      detail = err.detail || detail;
    } catch (_) {}
    throw new Error(`${url}: ${detail}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Erro ao ler a imagem."));
    reader.readAsDataURL(file);
  });
}

function getPredictedDatesSet() {
  const set = new Set();
  const cs = state.cycleSummary;
  if (!cs || !cs.has_data || !cs.next_predicted_date) return set;
  for (let i = 0; i < cs.avg_period_length; i++) {
    set.add(shiftDate(cs.next_predicted_date, i));
  }
  return set;
}

function getPhaseLabelForDate(isoDate) {
  const cs = state.cycleSummary;
  if (!cs || !cs.has_data || !cs.periods.length) return null;
  const past = cs.periods.filter((p) => p.start_date <= isoDate);
  if (!past.length) return null;
  const latest = past[0];
  const day = daysBetween(latest.start_date, isoDate) + 1;
  if (day < 1) return null;
  if (isoDate <= latest.end_date || day <= cs.avg_period_length) return `Dia ${day} · Menstrual`;
  if (day < cs.avg_cycle_length - 16) return `Dia ${day} · Folicular`;
  if (day <= cs.avg_cycle_length - 12) return `Dia ${day} · Ovulatória`;
  if (day <= cs.avg_cycle_length) return `Dia ${day} · Lútea / TPM`;
  return `Dia ${day}`;
}

function buildNoteDueBadge(note) {
  if (!note.due_date) {
    return { label: "S/ prazo", cls: "pill-neutral" };
  }
  const [, m, d] = note.due_date.split("-");
  const shortDate = `${d}/${m}`;
  const diff = daysBetween(todayIso, note.due_date);
  if (diff < 0) return { label: `Atras. ${shortDate}`, cls: "pill-danger" };
  if (diff === 0) return { label: "Hoje", cls: "pill-coral" };
  if (diff === 1) return { label: "Amanhã", cls: "pill-amber" };
  if (diff <= 5) return { label: `${shortDate} · ${diff}d`, cls: "pill-amber" };
  return { label: shortDate, cls: "pill-sky" };
}

// ==================== NAVEGAÇÃO & SUB-ABAS ====================

function switchView(viewId) {
  document.querySelectorAll(".nav-item").forEach((n) => {
    n.classList.toggle("active", n.dataset.view === viewId);
  });
  document.querySelectorAll(".view").forEach((v) => {
    v.classList.toggle("active", v.id === viewId);
  });
}

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});

function bindSubtabs(attrName, viewSelector) {
  document.querySelectorAll(`[${attrName}]`).forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(`[${attrName}]`).forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(`${viewSelector} .subtab-panel`).forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.getAttribute(attrName))?.classList.add("active");
    });
  });
}

bindSubtabs("data-hab-tab", "#habits-view");
bindSubtabs("data-skin-tab", "#skin-view");
bindSubtabs("data-hair-tab", "#hair-view");

// ==================== CARREGAMENTO RESILIENTE ====================

async function loadSkinRoutineForDate() {
  try {
    state.skinRoutine = await apiFetch(`/api/selfcare/routine/today?target_date=${state.selectedDate}`);
  } catch (err) {
    console.error(err);
  }
}

async function refreshAll() {
  const startRange = shiftDate(todayIso, -120);
  const endRange = shiftDate(todayIso, 45);

  const requests = [
    ["habits", apiFetch("/api/habits")],
    ["habitLogs", apiFetch(`/api/habits/logs?start_date=${startRange}&end_date=${endRange}`)],
    ["contexts", apiFetch(`/api/selfcare/context?start_date=${startRange}&end_date=${endRange}`)],
    ["products", apiFetch("/api/selfcare/products")],
    ["skinRoutine", apiFetch(`/api/selfcare/routine/today?target_date=${state.selectedDate}`)],
    ["skinEntries", apiFetch("/api/selfcare/skin")],
    ["cycleDays", apiFetch("/api/selfcare/cycle/days")],
    ["cycleSummary", apiFetch("/api/selfcare/cycle/summary")],
    ["hairLogs", apiFetch("/api/selfcare/hair")],
    ["insights", apiFetch("/api/selfcare/insights")],
    ["subjects", apiFetch("/api/subjects")],
    ["sessions", apiFetch("/api/sessions")],
    ["notes", apiFetch("/api/notes")],
    ["pendingFinance", apiFetch("/api/finance/transactions?status_filter=pending")],
    ["financeAccounts", apiFetch("/api/finance/accounts")],
    ["vehicleSummary", apiFetch("/api/vehicles/summary")],
    ["vehicleMaintenances", apiFetch("/api/vehicles/maintenances")],
    ["vehicleDocuments", apiFetch("/api/vehicles/documents")],
    ["peopleSummary", apiFetch("/api/people/summary")],
  ];

  const results = await Promise.allSettled(requests.map((r) => r[1]));
  const errors = [];

  results.forEach((res, idx) => {
    const key = requests[idx][0];
    if (res.status === "fulfilled") {
      state[key] = res.value;
    } else {
      errors.push(res.reason?.message || key);
    }
  });

  showErrors(errors);

  renderHubView();
  renderHabitsView();
  renderSkinView();
  renderCycleView();
  renderHairView();
  renderStudiesView();
}

window.addEventListener("atlas:data-changed", refreshAll);

// ==================== 1. CENTRAL: PENDÊNCIAS, CALENDÁRIO, VENCIMENTOS & PADRÕES ====================

function getOpenPendingNotes() {
  return (state.notes || [])
    .filter((n) => n.is_pending && !n.is_done)
    .sort((a, b) => {
      if (a.due_date && b.due_date) {
        const cmp = a.due_date.localeCompare(b.due_date);
        if (cmp !== 0) return cmp;
      } else if (a.due_date) {
        return -1;
      } else if (b.due_date) {
        return 1;
      }
      if (Boolean(b.is_pinned) !== Boolean(a.is_pinned)) {
        return b.is_pinned ? 1 : -1;
      }
      return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
    });
}

function renderHubPendingNotes() {
  const listEl = document.getElementById("hub-pending-notes-list");
  const countEl = document.getElementById("hub-pending-count");
  if (!listEl) return;

  const open = getOpenPendingNotes();
  const overdueCnt = open.filter((n) => n.due_date && n.due_date < todayIso).length;

  if (countEl) {
    countEl.textContent = String(open.length);
    countEl.className = `pill ${overdueCnt ? "pill-danger" : open.length ? "pill-amber" : "pill-sage"}`;
  }

  if (!open.length) {
    listEl.innerHTML = `<p class="muted small">Nenhuma pendência em aberto.</p>`;
    return;
  }

  listEl.innerHTML = open
    .map((n) => {
      const badge = buildNoteDueBadge(n);
      const accent = NOTE_COLOR_BORDER[n.color] || NOTE_COLOR_BORDER.amber;
      const sub = (n.content || "").trim();
      const tooltip = `${n.title}${sub ? ` — ${sub}` : ""}${n.due_date ? ` (Prazo: ${formatDateBR(n.due_date)})` : ""}`;

      return `
        <div class="pending-mini-row" style="border-left-color:${accent};" title="${escapeHtml(tooltip)}">
          <button type="button" class="pending-check-btn" data-hub-done-note="${n.id}" title="Marcar como feita">✓</button>
          <div class="pending-mini-body" data-hub-open-note="${n.id}">
            <span class="pending-mini-title">${n.is_pinned ? "★ " : ""}${escapeHtml(n.title)}</span>
            ${sub ? `<span class="pending-mini-sub">${escapeHtml(sub)}</span>` : ""}
          </div>
          <span class="pill pending-mini-due ${badge.cls}">${escapeHtml(badge.label)}</span>
        </div>
      `;
    })
    .join("");
}

function getDueItemsForMonth(year, month) {
  const map = {};
  const addItem = (iso, item) => {
    if (!map[iso]) map[iso] = [];
    map[iso].push(item);
  };

  (state.notes || []).forEach((n) => {
    if (n.is_pending && !n.is_done && n.due_date) {
      addItem(n.due_date, {
        kind: "note",
        noteId: n.id,
        title: n.title,
        sub: n.category,
        amount: null,
        overdue: n.due_date < todayIso,
      });
    }
  });

  (state.pendingFinance || []).forEach((t) => {
    if (t.tx_type === "expense" || t.tx_type === "savings") {
      addItem(t.tx_date, {
        kind: "bill",
        title: t.description,
        sub: t.account_name,
        amount: t.amount,
        overdue: t.tx_date < todayIso,
      });
    }
  });

  const lastDay = new Date(year, month + 1, 0).getDate();
  (state.financeAccounts || []).forEach((a) => {
    if (a.account_type === "credit_card" && a.due_day) {
      const day = Math.min(a.due_day, lastDay);
      const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      addItem(iso, {
        kind: "bill",
        title: `Venc. Fatura ${a.name}`,
        sub: a.month_bill > 0 ? `Fatura atual: ${brlFmt.format(a.month_bill)}` : "Cartão de crédito",
        amount: a.month_bill_pending > 0 ? a.month_bill_pending : null,
        overdue: iso < todayIso && a.month_bill_pending > 0,
      });
    }
  });

  (state.vehicleDocuments || []).forEach((d) => {
    if (d.status === "pending") {
      addItem(d.due_date, {
        kind: "vehicle",
        title: `${d.doc_type}: ${d.title}`,
        sub: d.vehicle_name,
        amount: d.amount > 0 ? d.amount : null,
        overdue: d.due_date < todayIso,
      });
    }
  });

  (state.vehicleMaintenances || []).forEach((m) => {
    if (m.status === "scheduled") {
      addItem(m.service_date, {
        kind: "vehicle",
        title: `${m.category}: ${m.description}`,
        sub: m.vehicle_name,
        amount: m.cost > 0 ? m.cost : null,
        overdue: m.service_date < todayIso,
      });
    } else if (m.next_due_date) {
      addItem(m.next_due_date, {
        kind: "vehicle",
        title: `Próx. revisão: ${m.category}`,
        sub: m.vehicle_name,
        amount: null,
        overdue: m.next_due_date < todayIso,
      });
    }
  });

  (state.peopleSummary?.upcoming_events || []).forEach((ev) => {
    const [, em, ed] = ev.next_date.split("-").map(Number);
    if (em === month + 1) {
      const iso = `${year}-${String(em).padStart(2, "0")}-${String(Math.min(ed, lastDay)).padStart(2, "0")}`;
      addItem(iso, {
        kind: "person",
        title: ev.title,
        sub: ev.turning_age ? `Faz ${ev.turning_age} anos` : "Data especial",
        amount: null,
        overdue: false,
      });
    }
  });

  return map;
}

function getAllUpcomingDueItems() {
  const horizon = shiftDate(todayIso, 15);
  const items = [];

  (state.pendingFinance || []).forEach((t) => {
    if ((t.tx_type === "expense" || t.tx_type === "savings") && t.tx_date <= horizon) {
      items.push({ date: t.tx_date, kind: "bill", title: t.description, amount: t.amount, overdue: t.tx_date < todayIso });
    }
  });

  (state.vehicleDocuments || []).forEach((d) => {
    if (d.status === "pending" && d.due_date <= horizon) {
      items.push({ date: d.due_date, kind: "vehicle", title: `${d.doc_type} · ${d.vehicle_name}`, amount: d.amount || null, overdue: d.due_date < todayIso });
    }
  });

  (state.vehicleMaintenances || []).forEach((m) => {
    if (m.status === "scheduled" && m.service_date <= horizon) {
      items.push({ date: m.service_date, kind: "vehicle", title: `${m.category} · ${m.vehicle_name}`, amount: m.cost || null, overdue: m.service_date < todayIso });
    }
  });

  return items.sort((a, b) => a.date.localeCompare(b.date));
}

function renderHubView() {
  const pretty = new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  document.getElementById("today-pretty-date").textContent =
    pretty.charAt(0).toUpperCase() + pretty.slice(1);
  document.getElementById("hub-month-label").textContent = formatMonthLabel(state.hubYear, state.hubMonth);

  const openPending = getOpenPendingNotes();
  const overdueNotes = openPending.filter((n) => n.due_date && n.due_date < todayIso).length;
  const dueTodayNotes = openPending.filter((n) => n.due_date === todayIso).length;
  const kpiPendingEl = document.getElementById("kpi-pending");
  if (kpiPendingEl) {
    kpiPendingEl.textContent = openPending.length ? `${openPending.length} aberta(s)` : "Zerado";
    kpiPendingEl.className = `kpi-value ${overdueNotes ? "val-neg" : openPending.length ? "" : "val-pos"}`;
    const subEl = document.getElementById("kpi-pending-sub");
    if (subEl) {
      if (!openPending.length) subEl.textContent = "Tudo feito por enquanto";
      else if (overdueNotes) subEl.textContent = `${overdueNotes} atrasada(s)${dueTodayNotes ? ` · ${dueTodayNotes} hoje` : ""}`;
      else if (dueTodayNotes) subEl.textContent = `${dueTodayNotes} vence(m) hoje`;
      else {
        const nextDated = openPending.find((n) => n.due_date);
        subEl.textContent = nextDated ? `Próxima: ${formatDateBR(nextDated.due_date)}` : "Sem prazo definido";
      }
    }
  }

  const limit7 = shiftDate(todayIso, 7);
  const dueSoon = getAllUpcomingDueItems().filter((i) => i.date <= limit7);
  const overdueCnt = dueSoon.filter((i) => i.overdue).length;
  const dueSum = dueSoon.reduce((acc, i) => acc + (i.amount || 0), 0);

  const dueEl = document.getElementById("kpi-due");
  dueEl.textContent = dueSoon.length ? `${dueSoon.length} pendente(s)` : "Em dia";
  dueEl.className = `kpi-value ${overdueCnt ? "val-neg" : dueSoon.length ? "" : "val-pos"}`;
  document.getElementById("kpi-due-sub").textContent = dueSoon.length
    ? `${overdueCnt ? `${overdueCnt} vencido(s) · ` : ""}${dueSum > 0 ? brlFmt.format(dueSum) : "Próximos 7 dias"}`
    : "Nenhuma conta nos próximos 7d";

  const vs = state.vehicleSummary;
  if (vs && vs.vehicles.length) {
    const first = vs.vehicles[0];
    document.getElementById("kpi-vehicles").textContent = vs.alerts.length
      ? `${vs.alerts.length} alerta(s)`
      : `${first.current_km.toLocaleString("pt-BR")} km`;
    document.getElementById("kpi-vehicles-sub").textContent = vs.alerts.length
      ? vs.alerts[0].title
      : `${vs.vehicles.length} veículo(s) · ${first.avg_km_per_liter ? `${first.avg_km_per_liter} km/L` : "Tudo em dia"}`;
  } else {
    document.getElementById("kpi-vehicles").textContent = "—";
    document.getElementById("kpi-vehicles-sub").textContent = "Clique para cadastrar";
  }

  const doneToday = state.habitLogs.filter((l) => l.log_date === todayIso && l.status === "completed").length;
  document.getElementById("kpi-habits").textContent = `${doneToday}/${state.habits.length}`;
  document.getElementById("kpi-habits-sub").textContent = state.habits.length
    ? `${state.habits.length - doneToday} pendentes hoje`
    : "Cadastre seu primeiro hábito";

  const ins = state.insights;
  if (ins) {
    document.getElementById("kpi-skin").textContent = `${ins.active_acne_count} ativa(s)`;
    document.getElementById("kpi-skin-sub").textContent = `Últimos 30d: ${ins.acne_last_30_days}`;
  }

  renderHubPendingNotes();
  renderMonthlyCalendar("hub-calendar", state.hubYear, state.hubMonth, state.selectedDate, "hub");
  renderDayPanel();
  renderInsights();
}

function renderMonthlyCalendar(containerId, year, month, activeIso, mode) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const predicted = getPredictedDatesSet();

  const cycleByDate = Object.fromEntries(state.cycleDays.map((c) => [c.log_date, c]));
  const habitDates = new Set(state.habitLogs.filter((l) => l.status === "completed").map((l) => l.log_date));
  const skinDates = new Set(state.skinEntries.filter((s) => s.acne_count > 0).map((s) => s.entry_date));
  const hairDates = new Set(state.hairLogs.map((h) => h.log_date));
  const dueMap = mode === "hub" ? getDueItemsForMonth(year, month) : {};

  let html = "";
  for (let i = 0; i < firstDay; i++) html += `<div class="cal-cell empty"></div>`;

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const classes = ["cal-cell"];
    if (iso === todayIso) classes.push("is-today");
    if (iso === activeIso) classes.push("is-selected");

    let dots = "";
    if (mode === "hub") {
      const dueItems = dueMap[iso] || [];
      const hasOverdue = dueItems.some((d) => d.overdue);
      const hasNote = dueItems.some((d) => d.kind === "note");
      const hasBill = dueItems.some((d) => d.kind === "bill");
      const hasVeh = dueItems.some((d) => d.kind === "vehicle");
      const hasPerson = dueItems.some((d) => d.kind === "person");

      if (hasOverdue) classes.push("is-due-overdue");
      else if (hasBill || hasVeh || hasNote) classes.push("is-due-bill");

      if (hasOverdue) dots += `<i class="dot dot-danger" title="Atrasado / Vencido"></i>`;
      else if (hasBill) dots += `<i class="dot dot-amber" title="Conta / Fatura"></i>`;
      if (hasNote && !hasOverdue) dots += `<i class="dot dot-violet" title="Pendência / Anotação"></i>`;
      if (hasVeh) dots += `<i class="dot dot-sky" title="Veículo"></i>`;
      if (hasPerson) dots += `<i class="dot dot-rose" title="Aniversário / Data"></i>`;
      if (habitDates.has(iso)) dots += `<i class="dot dot-sage" title="Hábitos"></i>`;
      if (skinDates.has(iso)) dots += `<i class="dot dot-coral" title="Pele"></i>`;
      if (hairDates.has(iso) && !hasNote) dots += `<i class="dot dot-violet" title="Cabelo"></i>`;
    } else {
      const cyc = cycleByDate[iso];
      const isPeriod = cyc && ["light", "moderate", "heavy"].includes(cyc.flow_level);
      const isSpotting = cyc && cyc.flow_level === "spotting";
      const isPred = !isPeriod && predicted.has(iso);

      if (isPeriod) classes.push("is-period");
      else if (isSpotting) classes.push("is-spotting");
      else if (isPred) classes.push("is-predicted");

      if (isPeriod) dots += `<i class="dot dot-rose"></i>`;
      if (isSpotting) dots += `<i class="dot dot-amber"></i>`;
      if (cyc && (cyc.symptoms || cyc.cramp_intensity > 0)) dots += `<i class="dot dot-violet" title="Sintomas"></i>`;
    }

    html += `
      <div class="${classes.join(" ")}" data-cal-mode="${mode}" data-cal-date="${iso}">
        <span class="cal-day-num">${day}</span>
        <div class="cal-dots">${dots}</div>
      </div>
    `;
  }

  container.innerHTML = html;
}

function renderDayPanel() {
  const d = state.selectedDate;
  const [y, m] = d.split("-").map(Number);
  const dueItems = getDueItemsForMonth(y, m - 1)[d] || [];

  document.getElementById("day-panel-title").textContent =
    `Dia ${formatDateBR(d)}` + (d === todayIso ? " (Hoje)" : "");

  const statusBadge = document.getElementById("day-panel-status");
  if (dueItems.some((i) => i.overdue)) {
    statusBadge.textContent = `${dueItems.length} vencido(s)`;
    statusBadge.className = "pill pill-danger";
  } else if (dueItems.length) {
    statusBadge.textContent = `${dueItems.length} evento(s)`;
    statusBadge.className = "pill pill-amber";
  } else {
    statusBadge.textContent = "Sem pendências";
    statusBadge.className = "pill pill-neutral";
  }

  const ctx = state.contexts.find((c) => c.context_date === d);
  const water = ctx?.water_ml || 0;
  const goal = ctx?.water_goal_ml || 2000;
  const pct = Math.min(100, Math.round((water / goal) * 100));

  document.getElementById("ctx-water-label").textContent = `${water} / ${goal} ml (${pct}%)`;
  document.getElementById("ctx-water-bar").style.width = `${pct}%`;
  document.getElementById("ctx-sleep").value = ctx?.sleep_hours ?? "";
  document.getElementById("ctx-energy").value = ctx?.energy_level ?? "";
  document.getElementById("ctx-mood").value = ctx?.mood_level ?? "";
  document.getElementById("ctx-skincare-am").checked = Boolean(ctx?.skincare_morning);
  document.getElementById("ctx-skincare-pm").checked = Boolean(ctx?.skincare_night);

  const summaryEl = document.getElementById("day-panel-summary");
  const rows = [];

  dueItems.forEach((item) => {
    const pillCls = item.overdue
      ? "pill-danger"
      : item.kind === "note"
      ? "pill-violet"
      : item.kind === "vehicle"
      ? "pill-sky"
      : item.kind === "person"
      ? "pill-rose"
      : "pill-amber";
    const pillLbl =
      item.kind === "note"
        ? "Pendência"
        : item.kind === "vehicle"
        ? "Veículo"
        : item.kind === "person"
        ? "Pessoas"
        : "Conta";

    if (item.kind === "note" && item.noteId) {
      rows.push(`
        <div class="item-card">
          <div style="cursor:pointer;" data-hub-open-note="${item.noteId}">
            <span class="pill ${pillCls}">${pillLbl}</span>
            <strong class="small" style="margin-left:6px;">${escapeHtml(item.title)}</strong>
            ${item.sub ? `<div class="muted small">${escapeHtml(item.sub)}</div>` : ""}
          </div>
          <button type="button" class="btn-chip" data-hub-done-note="${item.noteId}">✓ Feito</button>
        </div>
      `);
    } else {
      rows.push(`
        <div class="item-card">
          <div>
            <span class="pill ${pillCls}">${pillLbl}</span>
            <strong class="small" style="margin-left:6px;">${escapeHtml(item.title)}</strong>
            ${item.sub ? `<div class="muted small">${escapeHtml(item.sub)}</div>` : ""}
          </div>
          ${item.amount ? `<strong class="small val-neg">${brlFmt.format(item.amount)}</strong>` : ""}
        </div>
      `);
    }
  });

  if (ctx && (ctx.skincare_morning || ctx.skincare_night || ctx.skin_oiliness || ctx.skin_sensitivity || ctx.skincare_notes)) {
    const parts = [];
    if (ctx.skincare_morning) parts.push("Manhã ✓");
    if (ctx.skincare_night) parts.push("Noite ✓");
    if (ctx.skin_oiliness) parts.push(`Oleosidade: ${OILINESS_LABELS[ctx.skin_oiliness] || ctx.skin_oiliness}`);
    if (ctx.skin_sensitivity) parts.push(`Sensibilidade: ${SENSITIVITY_LABELS[ctx.skin_sensitivity] || ctx.skin_sensitivity}`);
    rows.push(`
      <div class="item-card column" data-jump="skin-view" style="cursor:pointer;">
        <div class="item-top">
          <span class="pill pill-sage">Skincare</span>
          <span class="small">${escapeHtml(parts.join(" · ") || "Registrado")}</span>
        </div>
        ${ctx.skincare_notes ? `<div class="muted small">${escapeHtml(ctx.skincare_notes)}</div>` : ""}
      </div>
    `);
  }

  const dayHabits = state.habitLogs.filter((l) => l.log_date === d);
  if (dayHabits.length) {
    const names = dayHabits
      .map((l) => `${l.habit_name} (${l.status === "completed" ? "ok" : l.status === "partial" ? "parcial" : "quebrei"})`)
      .join(" · ");
    rows.push(`<div class="item-card"><span class="pill pill-sage">Hábitos</span><span class="small">${escapeHtml(names)}</span></div>`);
  }

  state.skinEntries.filter((s) => s.entry_date === d).forEach((s) => {
    rows.push(`<div class="item-card"><span class="pill pill-coral">Pele</span><span class="small">${s.acne_count} espinha(s) · ${escapeHtml(s.location)} (${escapeHtml(s.status)})</span></div>`);
  });

  state.hairLogs.filter((h) => h.log_date === d).forEach((h) => {
    rows.push(`<div class="item-card"><span class="pill pill-violet">Cabelo</span><span class="small">${escapeHtml(h.treatment_type)} (nota ${h.result_rating}/5)</span></div>`);
  });

  summaryEl.innerHTML = rows.length
    ? rows.join("")
    : `<p class="muted small">Nenhum vencimento ou registro neste dia.</p>`;
}

function renderInsights() {
  const grid = document.getElementById("insights-grid");
  const ins = state.insights;
  const upcoming = getAllUpcomingDueItems().slice(0, 4);
  const vehAlerts = (state.vehicleSummary?.alerts || []).slice(0, 3);

  const dueHtml = upcoming.length
    ? upcoming
        .map(
          (i) => `
          <div class="item-top small">
            <span>${escapeHtml(i.title)}</span>
            <span class="pill ${i.overdue ? "pill-danger" : "pill-amber"}">${formatDateBR(i.date)}${i.amount ? ` · ${brlFmt.format(i.amount)}` : ""}</span>
          </div>
        `
        )
        .join("")
    : `<p class="muted small">Nenhuma conta vencendo nos próximos 15 dias.</p>`;

  const vehHtml = vehAlerts.length
    ? vehAlerts
        .map(
          (a) => `
          <div class="item-top small">
            <span>${escapeHtml(a.title)}</span>
            <span class="pill ${a.severity === "overdue" ? "pill-danger" : "pill-sky"}">${escapeHtml(a.detail)}</span>
          </div>
        `
        )
        .join("")
    : `<p class="muted small">Sem alertas de revisão ou KM no momento.</p>`;

  const corrHtml = ins?.habit_correlations?.length
    ? ins.habit_correlations
        .slice(0, 3)
        .map(
          (c) => `
          <div class="item-top small">
            <span>${escapeHtml(c.habit_name)}</span>
            <span class="pill ${c.rate_percent >= 50 ? "pill-coral" : "pill-neutral"}">${c.rate_percent}% (${c.followed_by_acne_days}/${c.broken_days}x)</span>
          </div>
        `
        )
        .join("")
    : `<p class="muted small">Registre hábitos e pele para ver cruzamentos automáticos.</p>`;

  grid.innerHTML = `
    <div class="insight-box"><h3>Próximos Vencimentos (15d)</h3>${dueHtml}</div>
    <div class="insight-box"><h3>Alertas de Veículos</h3>${vehHtml}</div>
    <div class="insight-box"><h3>Hábito → Espinhas (1–3d)</h3>${corrHtml}</div>
  `;
}

// ==================== 2. HÁBITOS ====================

function renderHabitsView() {
  document.getElementById("habit-date").value = state.selectedDate;
  document.getElementById("habit-date-label").textContent =
    formatDateBR(state.selectedDate) + (state.selectedDate === todayIso ? " (Hoje)" : "");

  const last14 = Array.from({ length: 14 }, (_, i) => shiftDate(state.selectedDate, i - 13));
  const doneDay = state.habitLogs.filter(
    (l) => l.log_date === state.selectedDate && l.status === "completed"
  ).length;

  let avgRate = 0;
  if (state.habits.length) {
    const sumRates = state.habits.reduce((acc, h) => {
      const done = last14.filter((dt) =>
        state.habitLogs.some((l) => l.habit_id === h.id && l.log_date === dt && l.status === "completed")
      ).length;
      return acc + (done / 14) * 100;
    }, 0);
    avgRate = Math.round(sumRates / state.habits.length);
  }

  document.getElementById("hab-kpi-today").textContent = `${doneDay}/${state.habits.length}`;
  document.getElementById("hab-kpi-today-sub").textContent = state.habits.length
    ? `${state.habits.length - doneDay} pendente(s) em ${formatDateBR(state.selectedDate)}`
    : "Clique em + Novo Hábito";
  document.getElementById("hab-kpi-rate").textContent = `${avgRate}%`;
  document.getElementById("hab-kpi-logs").textContent = String(state.habitLogs.length);

  const filterHabSel = document.getElementById("hab-filter-habit");
  const prevHab = filterHabSel.value;
  filterHabSel.innerHTML =
    `<option value="">Todos os hábitos</option>` +
    state.habits.map((h) => `<option value="${h.id}">${escapeHtml(h.name)}</option>`).join("");
  filterHabSel.value = prevHab;

  const listEl = document.getElementById("habits-list");
  if (!state.habits.length) {
    listEl.innerHTML = `<p class="muted small">Nenhum hábito cadastrado. Clique em <strong>+ Novo Hábito</strong> no topo.</p>`;
  } else {
    listEl.innerHTML = state.habits
      .map((h) => {
        const log = state.habitLogs.find((l) => l.habit_id === h.id && l.log_date === state.selectedDate);
        const st = log?.status || "";
        const done14 = last14.filter((dt) =>
          state.habitLogs.some((l) => l.habit_id === h.id && l.log_date === dt && l.status === "completed")
        ).length;
        const pct = Math.round((done14 / 14) * 100);

        const squares = last14
          .map((dt) => {
            const l = state.habitLogs.find((x) => x.habit_id === h.id && x.log_date === dt);
            return `<span class="heat-sq ${l ? `st-${l.status}` : ""}" title="${formatDateBR(dt)}"></span>`;
          })
          .join("");

        const control =
          h.tracking_mode === "numeric"
            ? `<div style="display:flex; gap:6px; align-items:center;">
                <input type="number" step="any" min="0" style="width:90px; padding:5px 8px;" value="${log?.numeric_value ?? ""}" placeholder="${h.daily_target || ""}" data-num-input="${h.id}" />
                <span class="muted small">${escapeHtml(h.unit || "")}</span>
                <button class="btn-chip" data-save-num="${h.id}">OK</button>
              </div>`
            : `<div class="status-group">
                <button class="status-btn ${st === "completed" ? "active-completed" : ""}" data-quick-habit="${h.id}" data-status="completed">Cumprido</button>
                <button class="status-btn ${st === "partial" ? "active-partial" : ""}" data-quick-habit="${h.id}" data-status="partial">Parcial</button>
                <button class="status-btn ${st === "failed" ? "active-failed" : ""}" data-quick-habit="${h.id}" data-status="failed">Quebrei</button>
              </div>`;

        return `
          <div class="item-card column">
            <div class="item-top">
              <div>
                <strong>${escapeHtml(h.name)}</strong>
                <span class="pill ${h.habit_type === "avoid" ? "pill-amber" : "pill-sage"}" style="margin-left:5px;">${h.habit_type === "avoid" ? "Evitar" : "Fazer"}</span>
                <span class="pill pill-neutral" style="margin-left:4px;">${escapeHtml(h.category)}</span>
              </div>
              <button class="btn-delete" data-delete-habit="${h.id}">Excluir</button>
            </div>
            <div class="item-top">
              <div>
                <div class="muted small">Consistência 14d: ${pct}% (${done14}/14)</div>
                <div class="heatmap-row">${squares}</div>
              </div>
              ${control}
            </div>
          </div>
        `;
      })
      .join("");
  }

  renderHabitChipSelector("checkin-habit-selector", state.selectedCheckinHabits);
  renderHabitChipSelector("skin-habit-selector", state.selectedSkinHabits);
  renderHabitLogsHistory();
}

function renderHabitLogsHistory() {
  const logsEl = document.getElementById("habit-logs-list");
  const filterHab = document.getElementById("hab-filter-habit")?.value || "";
  const filterSt = document.getElementById("hab-filter-status")?.value || "";

  const filtered = state.habitLogs.filter((l) => {
    if (filterHab && String(l.habit_id) !== filterHab) return false;
    if (filterSt && l.status !== filterSt) return false;
    return true;
  });

  if (!filtered.length) {
    logsEl.innerHTML = `<p class="muted small">Nenhum check-in encontrado para os filtros atuais.</p>`;
    return;
  }

  const map = {
    completed: ["Cumprido", "pill-sage"],
    partial: ["Parcial", "pill-amber"],
    failed: ["Quebrei", "pill-danger"],
  };

  logsEl.innerHTML = filtered
    .slice(0, 40)
    .map((l) => {
      const [lbl, cls] = map[l.status] || [l.status, "pill-neutral"];
      return `
        <div class="item-card column">
          <div class="item-top">
            <div>
              <strong>${escapeHtml(l.habit_name)}</strong>
              <span class="pill ${cls}" style="margin-left:5px;">${lbl}</span>
              ${l.numeric_value !== null ? `<span class="pill pill-neutral" style="margin-left:4px;">${l.numeric_value} ${escapeHtml(l.unit || "")}</span>` : ""}
              ${l.trigger ? `<span class="pill pill-violet" style="margin-left:4px;">Gatilho: ${escapeHtml(l.trigger)}</span>` : ""}
            </div>
            <div style="display:flex; gap:8px; align-items:center;">
              <span class="muted small">${formatDateBR(l.log_date)}</span>
              <button class="btn-delete" data-delete-habit-log="${l.id}">Remover</button>
            </div>
          </div>
          ${l.note ? `<p class="small muted">${escapeHtml(l.note)}</p>` : ""}
        </div>
      `;
    })
    .join("");
}

function renderHabitChipSelector(containerId, selectedSet) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!state.habits.length) {
    el.innerHTML = `<span class="muted small">Cadastre hábitos primeiro.</span>`;
    return;
  }
  el.innerHTML = state.habits
    .map(
      (h) => `
      <button type="button" class="select-chip ${selectedSet.has(h.id) ? "selected" : ""}" data-chip-target="${containerId}" data-chip-id="${h.id}">
        ${escapeHtml(h.name)}
      </button>
    `
    )
    .join("");
}

// ==================== 3. PELE & SKINCARE (ROTINA ATIVA + HISTÓRICO DE CHECK-INS) ====================

function renderSkinRoutineBlock(items, emptyMsg) {
  if (!items || !items.length) {
    return `<p class="muted small">${emptyMsg}</p>`;
  }
  return items
    .map((item, idx) => {
      const paused = !item.active_today;
      const pillCls = paused ? "pill-neutral" : item.used ? "pill-sage" : "pill-violet";
      const btnCls = item.used ? "btn-secondary" : "btn-primary";
      const btnLbl = item.used ? "✓ Usado" : "Usar agora";
      return `
        <div class="item-card column" style="${paused ? "opacity:0.62;" : item.used ? "border-left:3px solid #16a34a;" : ""}">
          <div class="item-top">
            <div style="flex:1;">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                <span class="pill pill-neutral">Passo ${idx + 1}</span>
                <strong>${escapeHtml(item.name)}</strong>
                <span class="pill ${pillCls}">${escapeHtml(item.schedule_label)}</span>
              </div>
              ${item.usage_instructions ? `<div class="small" style="margin-top:3px;">${escapeHtml(item.usage_instructions)}</div>` : ""}
              ${item.notes ? `<div class="muted small" style="margin-top:3px;">Obs: ${escapeHtml(item.notes)}</div>` : ""}
            </div>
            <button type="button" class="${btnCls}" data-toggle-prod-use="${item.id}" data-slot="${item.slot}" style="white-space:nowrap;">
              ${paused && !item.used ? "Usar mesmo assim" : btnLbl}
            </button>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderSkinCheckinsHistory() {
  const listEl = document.getElementById("skin-checkins-history");
  const countEl = document.getElementById("skin-checkins-count");
  if (!listEl) return;

  const skinContexts = (state.contexts || [])
    .filter((c) => c.skincare_morning || c.skincare_night || c.skin_oiliness || c.skin_sensitivity || c.skincare_notes)
    .sort((a, b) => b.context_date.localeCompare(a.context_date));

  if (countEl) {
    countEl.textContent = `${skinContexts.length} dia(s) registrado(s)`;
  }

  if (!skinContexts.length) {
    listEl.innerHTML = `<p class="muted small">Nenhum check-in de pele registrado ainda. Marque os produtos usados acima ou preencha oleosidade/sensibilidade.</p>`;
    return;
  }

  listEl.innerHTML = skinContexts
    .slice(0, 30)
    .map((c) => {
      const isSelected = c.context_date === state.selectedDate;
      const isToday = c.context_date === todayIso;
      return `
        <div class="item-card column" style="${isSelected ? "border-left:3px solid var(--violet, #7c3aed);" : ""}">
          <div class="item-top">
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
              <strong>${formatDateBR(c.context_date)}${isToday ? " (Hoje)" : ""}</strong>
              <span class="pill ${c.skincare_morning ? "pill-sage" : "pill-neutral"}">Manhã ${c.skincare_morning ? "✓" : "—"}</span>
              <span class="pill ${c.skincare_night ? "pill-violet" : "pill-neutral"}">Noite ${c.skincare_night ? "✓" : "—"}</span>
              ${c.skin_oiliness ? `<span class="pill pill-amber">Oleosidade: ${escapeHtml(OILINESS_LABELS[c.skin_oiliness] || c.skin_oiliness)}</span>` : ""}
              ${c.skin_sensitivity ? `<span class="pill pill-coral">Sensibilidade: ${escapeHtml(SENSITIVITY_LABELS[c.skin_sensitivity] || c.skin_sensitivity)}</span>` : ""}
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <button type="button" class="btn-chip" data-open-skin-date="${c.context_date}">${isSelected ? "Selecionado" : "Abrir dia"}</button>
              <button type="button" class="btn-delete" data-clear-skin-checkin="${c.context_date}">Limpar</button>
            </div>
          </div>
          ${c.skincare_notes ? `<div class="small muted">${escapeHtml(c.skincare_notes)}</div>` : ""}
        </div>
      `;
    })
    .join("");
}

function renderSkinView() {
  const ins = state.insights;
  const ctx = state.contexts.find((c) => c.context_date === state.selectedDate);
  const rt = state.skinRoutine || { morning: [], night: [], washes_today: 0 };

  const skinDatePicker = document.getElementById("skin-date-picker");
  if (skinDatePicker) skinDatePicker.value = state.selectedDate;

  document.getElementById("skin-kpi-active").textContent = String(ins?.active_acne_count ?? 0);
  document.getElementById("skin-kpi-active-sub").textContent =
    ins?.active_acne_count ? "Clique no status para atualizar" : "Nenhuma ativa agora";
  document.getElementById("skin-kpi-30d").textContent = String(ins?.acne_last_30_days ?? 0);
  document.getElementById("skin-kpi-30d-sub").textContent = `Região frequente: ${ins?.top_location || "—"}`;
  document.getElementById("skin-kpi-heal").textContent =
    ins?.avg_days_to_resolve ? `${ins.avg_days_to_resolve} dia(s)` : "—";

  const am = Boolean(ctx?.skincare_morning);
  const pm = Boolean(ctx?.skincare_night);
  document.getElementById("skin-kpi-routine").textContent =
    am && pm ? "Manhã + Noite" : am ? "Só Manhã" : pm ? "Só Noite" : "Pendente";
  document.getElementById("skin-kpi-routine-sub").textContent =
    ctx?.skin_oiliness ? `Oleosidade: ${OILINESS_LABELS[ctx.skin_oiliness] || ctx.skin_oiliness}` : formatDateBR(state.selectedDate);

  const dateLbl = document.getElementById("skin-ctx-date-label");
  if (dateLbl) {
    dateLbl.innerHTML = `${escapeHtml(formatDateBR(state.selectedDate))} ${(am || pm) ? `<span class="pill pill-sage" style="margin-left:6px;">Sincronizado automaticamente</span>` : ""}`;
  }

  document.getElementById("skin-oiliness").value = ctx?.skin_oiliness || "";
  document.getElementById("skin-sensitivity").value = ctx?.skin_sensitivity || "";
  document.getElementById("skin-am-check").checked = am;
  document.getElementById("skin-pm-check").checked = pm;
  document.getElementById("skin-routine-notes").value = ctx?.skincare_notes || "";

  const washesBadge = document.getElementById("skin-washes-badge");
  if (washesBadge) {
    const w = rt.washes_today || 0;
    washesBadge.textContent = `Lavagens hoje: ${w}/2`;
    washesBadge.className = `pill ${w > 2 ? "pill-danger" : w === 2 ? "pill-sage" : "pill-neutral"}`;
  }

  const amEl = document.getElementById("skin-routine-am-list");
  if (amEl) {
    amEl.innerHTML = renderSkinRoutineBlock(
      rt.morning,
      "Nenhum produto da manhã. Clique em <strong>Carregar Rotina Base</strong> no topo."
    );
  }

  const pmEl = document.getElementById("skin-routine-pm-list");
  if (pmEl) {
    pmEl.innerHTML = renderSkinRoutineBlock(
      rt.night,
      "Nenhum produto da noite. Clique em <strong>Carregar Rotina Base</strong> no topo."
    );
  }

  renderSkinCheckinsHistory();
  renderSkinEntriesList();
  renderProductsShelf("skin");
}

function renderSkinEntriesList() {
  const listEl = document.getElementById("skin-list");
  const filterSt = document.getElementById("skin-filter-status")?.value || "";
  const list = state.skinEntries.filter((s) => {
    if (filterSt === "active") return s.status !== "resolvida";
    if (filterSt) return s.status === filterSt;
    return true;
  });

  if (!list.length) {
    listEl.innerHTML = `<p class="muted small">Nenhum registro de pele encontrado.</p>`;
    return;
  }

  const colors = {
    nova: "pill-coral",
    inflamada: "pill-danger",
    cicatrizando: "pill-amber",
    resolvida: "pill-sage",
  };

  listEl.innerHTML = list
    .map((s) => {
      const phase = getPhaseLabelForDate(s.entry_date);
      const habits = (s.related_habit_names || [])
        .map((n) => `<span class="pill pill-violet">${escapeHtml(n)}</span>`)
        .join("");

      return `
        <div class="item-card column">
          <div class="item-top">
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
              <strong>${formatDateBR(s.entry_date)}</strong>
              <span class="pill pill-coral">${s.acne_count} espinha(s)</span>
              <span class="pill pill-neutral">${escapeHtml(s.location)}</span>
              <span class="pill pill-neutral">${escapeHtml(s.acne_type)} · Nível ${s.severity}/5</span>
              ${phase ? `<span class="pill pill-rose">${escapeHtml(phase)}</span>` : ""}
              ${s.resolved_date ? `<span class="muted small">Resolvida em ${formatDateBR(s.resolved_date)}</span>` : ""}
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <button class="pill clickable-status ${colors[s.status] || "pill-neutral"}" data-cycle-skin-status="${s.id}" data-current-status="${s.status}">
                ${escapeHtml(s.status)}
              </button>
              <button class="btn-delete" data-delete-skin="${s.id}">Excluir</button>
            </div>
          </div>
          <div style="display:flex; gap:12px; align-items:flex-start; flex-wrap:wrap;">
            ${s.photo_path ? `<a href="${escapeHtml(s.photo_path)}" target="_blank"><img src="${escapeHtml(s.photo_path)}" class="skin-thumb" alt="Foto" /></a>` : ""}
            <div style="flex:1; display:flex; flex-direction:column; gap:6px;">
              ${habits ? `<div style="display:flex; flex-wrap:wrap; gap:6px;">${habits}</div>` : ""}
              ${s.notes ? `<p class="small muted">${escapeHtml(s.notes)}</p>` : ""}
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

// ==================== 4. CABELO ====================

function renderHairView() {
  const ins = state.insights;
  const h = ins?.hair_30d_counts || { H: 0, N: 0, R: 0 };
  const last = state.hairLogs[0];

  const kpisEl = document.getElementById("hair-kpis");
  if (kpisEl) {
    kpisEl.innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">Último Cuidado</span>
        <strong class="kpi-value">${last ? escapeHtml(last.treatment_type) : "—"}</strong>
        <span class="kpi-sub">${ins?.hair_days_since_last !== null && ins?.hair_days_since_last !== undefined ? `Há ${ins.hair_days_since_last} dia(s)` : "Sem registros"}</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Cronograma (30 dias)</span>
        <strong class="kpi-value">H:${h.H} · N:${h.N} · R:${h.R}</strong>
        <span class="kpi-sub">Hidratação · Nutrição · Reconstrução</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">Próxima Etapa Sugerida</span>
        <strong class="kpi-value">${escapeHtml(ins?.hair_next_suggestion || "Hidratação")}</strong>
        <span class="kpi-sub">Baseado no equilíbrio do mês</span>
      </div>
    `;
  }

  const hairProds = state.products.filter((p) => p.area === "hair");
  const selEl = document.getElementById("hair-product-selector");
  if (selEl) {
    selEl.innerHTML = hairProds.length
      ? hairProds
          .map(
            (p) => `
            <button type="button" class="select-chip ${state.selectedHairProducts.has(p.id) ? "selected" : ""}" data-chip-target="hair-product-selector" data-chip-id="${p.id}">
              ${escapeHtml(p.name)}
            </button>
          `
          )
          .join("")
      : `<span class="muted small">Cadastre seus produtos na aba "Meus Produtos de Cabelo".</span>`;
  }

  renderHairLogsList();
  renderProductsShelf("hair");
}

function renderHairLogsList() {
  const listEl = document.getElementById("hair-list");
  const filterType = document.getElementById("hair-filter-type")?.value || "";
  const list = filterType
    ? state.hairLogs.filter((hl) => hl.treatment_type === filterType)
    : state.hairLogs;

  listEl.innerHTML = list.length
    ? list
        .map((hl) => {
          const prods = [...(hl.product_names || []), ...(hl.products_text ? [hl.products_text] : [])].join(", ");
          return `
            <div class="item-card column">
              <div class="item-top">
                <div>
                  <strong>${formatDateBR(hl.log_date)}</strong>
                  <span class="pill pill-violet" style="margin-left:6px;">${escapeHtml(hl.treatment_type)}</span>
                  <span class="pill pill-sage">Nota ${hl.result_rating}/5</span>
                </div>
                <button class="btn-delete" data-delete-hair="${hl.id}">Excluir</button>
              </div>
              ${prods ? `<div class="small"><strong>Produtos:</strong> ${escapeHtml(prods)}</div>` : ""}
              ${hl.day_after_notes ? `<div class="small muted"><strong>Day after:</strong> ${escapeHtml(hl.day_after_notes)}</div>` : ""}
              ${hl.notes ? `<p class="small muted">${escapeHtml(hl.notes)}</p>` : ""}
            </div>
          `;
        })
        .join("")
    : `<p class="muted small">Nenhum cuidado capilar registrado. Clique em <strong>+ Registrar Cuidado</strong>.</p>`;
}

// ==================== PRATELEIRAS SEPARADAS (ROSTO vs CABELO) ====================

function renderProductsShelf(area) {
  const containerId = area === "skin" ? "skin-products-shelf" : "hair-products-shelf";
  const container = document.getElementById(containerId);
  if (!container) return;

  const statusFilter = document.getElementById(
    area === "skin" ? "skin-prod-filter-status" : "hair-prod-filter-status"
  )?.value || "";
  const slotFilter = area === "skin"
    ? document.getElementById("skin-prod-filter-slot")?.value || ""
    : "";

  const items = state.products.filter((p) => {
    if (p.area !== area) return false;
    if (statusFilter && p.status !== statusFilter) return false;
    if (slotFilter && p.routine_slot !== slotFilter) return false;
    return true;
  });

  if (!items.length) {
    const btnLbl = area === "skin" ? "+ Produto de Rosto" : "+ Produto de Cabelo";
    container.innerHTML = `<p class="muted small">Nenhum produto cadastrado aqui. Clique em <strong>${btnLbl}</strong> acima.</p>`;
    return;
  }

  const stMeta = {
    aprovado: ["Aprovado", "pill-sage"],
    em_teste: ["Em teste", "pill-amber"],
    reprovado: ["Reprovado / Reação", "pill-danger"],
  };

  container.innerHTML = items
    .map((p) => {
      const [lbl, cls] = stMeta[p.status] || [p.status, "pill-neutral"];
      return `
        <div class="product-card">
          <div class="item-top">
            <div style="min-width:0;">
              <strong>#${p.step_order || 1} ${escapeHtml(p.name)}</strong>
              ${p.brand ? `<div class="muted small">${escapeHtml(p.brand)}</div>` : ""}
            </div>
            <button class="pill clickable-status ${cls}" data-cycle-prod-status="${p.id}" data-current-status="${p.status}" title="Clique para alternar status">
              ${lbl}
            </button>
          </div>
          <div style="display:flex; gap:6px; flex-wrap:wrap;">
            <span class="pill pill-neutral">${escapeHtml(p.subcategory)}</span>
            ${p.routine_slot ? `<span class="pill pill-violet">${escapeHtml(p.routine_slot)}</span>` : ""}
            ${p.frequency ? `<span class="pill pill-neutral">${escapeHtml(FREQ_LABELS[p.frequency] || p.frequency)}</span>` : ""}
          </div>
          ${p.usage_instructions ? `<div class="small" style="margin-top:4px;"><strong>Como usar:</strong> ${escapeHtml(p.usage_instructions)}</div>` : ""}
          ${p.started_date ? `<div class="muted small">Em uso desde: ${formatDateBR(p.started_date)}</div>` : ""}
          ${p.notes ? `<div class="small muted">${escapeHtml(p.notes)}</div>` : ""}
          <div style="display:flex; justify-content:flex-end; gap:6px; margin-top:auto; padding-top:4px;">
            <button class="btn-chip" data-edit-product="${p.id}">Editar</button>
            <button class="btn-delete" data-delete-product="${p.id}">Excluir</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function openProductModal(area, existingProduct = null) {
  const cfg = PRODUCT_CONFIG[area] || PRODUCT_CONFIG.skin;
  document.getElementById("product-form").reset();
  document.getElementById("prod-edit-id").value = existingProduct ? String(existingProduct.id) : "";
  document.getElementById("prod-area").value = area;
  document.getElementById("sc-prod-modal-title").textContent = existingProduct ? cfg.editTitle : cfg.newTitle;
  document.getElementById("prod-submit-btn").textContent = existingProduct ? "Salvar Alterações" : "Salvar Produto";
  document.getElementById("prod-slot-label").textContent = cfg.slotLabel;

  document.getElementById("prod-subcat-list").innerHTML = cfg.subcats
    .map((s) => `<option value="${escapeHtml(s)}"></option>`)
    .join("");
  document.getElementById("prod-subcat-chips").innerHTML = cfg.subcats
    .map((s) => `<button type="button" class="chip" data-pick-prod-subcat="${escapeHtml(s)}">${escapeHtml(s)}</button>`)
    .join("");

  document.getElementById("prod-slot").innerHTML = cfg.slots
    .map((s) => `<option value="${escapeHtml(s)}">${s || "Não especificado"}</option>`)
    .join("");

  if (existingProduct) {
    document.getElementById("prod-name").value = existingProduct.name || "";
    document.getElementById("prod-brand").value = existingProduct.brand || "";
    document.getElementById("prod-subcat").value = existingProduct.subcategory || "";
    document.getElementById("prod-slot").value = existingProduct.routine_slot || "";
    document.getElementById("prod-order").value = existingProduct.step_order || 1;
    document.getElementById("prod-freq").value = existingProduct.frequency || "daily";
    document.getElementById("prod-usage").value = existingProduct.usage_instructions || "";
    document.getElementById("prod-status").value = existingProduct.status || "em_teste";
    document.getElementById("prod-started").value = existingProduct.started_date || "";
    document.getElementById("prod-notes").value = existingProduct.notes || "";
  } else {
    document.getElementById("prod-order").value = 1;
    document.getElementById("prod-freq").value = "daily";
    document.getElementById("prod-started").value = todayIso;
  }

  openModal("sc-product-modal");
  setTimeout(() => document.getElementById("prod-name").focus(), 40);
}

// ==================== 5. CICLO MENSTRUAL ====================

function renderCycleView() {
  document.getElementById("cycle-month-label").textContent = formatMonthLabel(state.cycleYear, state.cycleMonth);
  const kpisEl = document.getElementById("cycle-kpis");
  const cs = state.cycleSummary;

  if (!cs || !cs.has_data) {
    kpisEl.innerHTML = `
      <div class="kpi-card"><span class="kpi-label">Fase Atual</span><strong class="kpi-value">—</strong><span class="kpi-sub">Clique num dia ou lance um período</span></div>
      <div class="kpi-card"><span class="kpi-label">Média do Ciclo</span><strong class="kpi-value">28 dias</strong><span class="kpi-sub">Padrão inicial</span></div>
      <div class="kpi-card"><span class="kpi-label">Próxima Previsão</span><strong class="kpi-value">—</strong><span class="kpi-sub">Aguardando 1º registro</span></div>
    `;
  } else {
    kpisEl.innerHTML = `
      <div class="kpi-card"><span class="kpi-label">Fase Atual</span><strong class="kpi-value">${escapeHtml(cs.current_phase)}</strong><span class="kpi-sub">${escapeHtml(cs.phase_description)}</span></div>
      <div class="kpi-card"><span class="kpi-label">Dia do Ciclo</span><strong class="kpi-value">Dia ${cs.current_cycle_day}</strong><span class="kpi-sub">Média: ${cs.avg_cycle_length}d · Fluxo: ${cs.avg_period_length}d</span></div>
      <div class="kpi-card"><span class="kpi-label">Próxima Previsão</span><strong class="kpi-value">${formatDateBR(cs.next_predicted_date)}</strong><span class="kpi-sub">${cs.days_until_next >= 0 ? `Faltam ${cs.days_until_next} dia(s)` : `${Math.abs(cs.days_until_next)} dia(s) após a média`}</span></div>
    `;
  }

  renderMonthlyCalendar("cycle-calendar", state.cycleYear, state.cycleMonth, state.cycleSelectedDate, "cycle");

  document.getElementById("cycle-day-title").textContent = `Dia ${formatDateBR(state.cycleSelectedDate)}`;
  const existing = state.cycleDays.find((c) => c.log_date === state.cycleSelectedDate);
  document.getElementById("cycle-day-flow").value = existing?.flow_level || "none";
  document.getElementById("cycle-day-cramp").value = String(existing?.cramp_intensity ?? 0);
  document.getElementById("cycle-day-symptoms").value = existing?.symptoms || "";
  document.getElementById("cycle-day-mood").value = existing?.mood || "";
  document.getElementById("cycle-day-med").value = existing?.medication || "";
  document.getElementById("cycle-day-notes").value = existing?.notes || "";

  const periodsEl = document.getElementById("cycle-periods-list");
  periodsEl.innerHTML =
    cs && cs.periods.length
      ? cs.periods
          .slice(0, 8)
          .map(
            (p) => `
            <div class="item-card">
              <div>
                <strong>${formatDateBR(p.start_date)} → ${formatDateBR(p.end_date)}</strong>
                <span class="pill pill-rose" style="margin-left:6px;">${p.length_days} dia(s)</span>
              </div>
              <span class="muted small">${p.cycle_gap_days ? `Ciclo de ${p.cycle_gap_days}d` : "1º registro"}</span>
            </div>
          `
          )
          .join("")
      : `<p class="muted small">Nenhum período registrado ainda.</p>`;
}

// ==================== 6. ESTUDOS ====================

function renderStudiesView() {
  const subjectsEl = document.getElementById("subjects-list");
  const weekStart = shiftDate(todayIso, -6);

  subjectsEl.innerHTML = state.subjects.length
    ? state.subjects
        .map((subj) => {
          const subs = state.sessions.filter((s) => s.subject_id === subj.id);
          const total = subs.reduce((a, s) => a + s.duration_minutes, 0);
          const week = subs.filter((s) => s.study_date >= weekStart).reduce((a, s) => a + s.duration_minutes, 0);
          const pct = subj.target_minutes_per_week ? Math.min(100, Math.round((week / subj.target_minutes_per_week) * 100)) : 0;
          return `
            <div class="item-card column">
              <div class="item-top">
                <strong>${escapeHtml(subj.name)}</strong>
                <button class="btn-delete" data-delete-subject="${subj.id}">Excluir</button>
              </div>
              <div class="muted small">Semana: ${week} min ${subj.target_minutes_per_week ? `/ ${subj.target_minutes_per_week} min (${pct}%)` : ""} · Total: ${total} min</div>
              ${subj.target_minutes_per_week ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>` : ""}
            </div>
          `;
        })
        .join("")
    : `<p class="muted small">Cadastre sua primeira matéria abaixo.</p>`;

  const sel = document.getElementById("session-subject");
  const fil = document.getElementById("filter-subject");
  const prev = fil.value;
  sel.innerHTML = state.subjects.length
    ? state.subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("")
    : `<option value="">Cadastre uma matéria primeiro</option>`;
  fil.innerHTML = `<option value="">Todas as matérias</option>` + state.subjects.map((s) => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join("");
  fil.value = prev;

  renderSessionsList();
}

function renderSessionsList() {
  const filterId = document.getElementById("filter-subject").value;
  const list = filterId ? state.sessions.filter((s) => String(s.subject_id) === filterId) : state.sessions;
  document.getElementById("sessions-list").innerHTML = list.length
    ? list
        .map(
          (s) => `
          <div class="item-card">
            <div>
              <strong>${escapeHtml(s.subject_name)}</strong>
              <span class="pill pill-violet" style="margin-left:6px;">${s.duration_minutes} min</span>
              <span class="muted small" style="margin-left:6px;">${formatDateBR(s.study_date)}</span>
              <div class="small">${escapeHtml(s.topic_studied)}</div>
            </div>
            <button class="btn-delete" data-delete-session="${s.id}">Excluir</button>
          </div>
        `
        )
        .join("")
    : `<p class="muted small">Nenhuma sessão registrada.</p>`;
}

// ==================== AUTO-SAVE CHECK-IN DA PELE ====================

async function saveSkinCheckinAuto(silent = false) {
  try {
    await apiFetch("/api/selfcare/context", {
      method: "POST",
      body: {
        context_date: state.selectedDate,
        skin_oiliness: document.getElementById("skin-oiliness").value || null,
        skin_sensitivity: document.getElementById("skin-sensitivity").value || null,
        skincare_morning: document.getElementById("skin-am-check").checked,
        skincare_night: document.getElementById("skin-pm-check").checked,
        skincare_notes: document.getElementById("skin-routine-notes").value.trim() || null,
      },
    });
    await refreshAll();
    if (!silent) showToast("Check-in da pele atualizado!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
}

["skin-oiliness", "skin-sensitivity", "skin-am-check", "skin-pm-check"].forEach((id) => {
  document.getElementById(id)?.addEventListener("change", () => saveSkinCheckinAuto(false));
});

// ==================== EVENTOS ====================

async function changeSelectedDate(newIso) {
  state.selectedDate = newIso;
  await loadSkinRoutineForDate();
  renderHabitsView();
  renderHubView();
  renderSkinView();
}

document.getElementById("hub-open-new-pending")?.addEventListener("click", () => {
  switchView("notes-view");
  window.dispatchEvent(new CustomEvent("atlas:open-note", { detail: { createPending: true } }));
});

document.getElementById("hub-quick-pending-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const titleInput = document.getElementById("hub-quick-title");
  const dueInput = document.getElementById("hub-quick-due");
  const title = titleInput?.value.trim();
  if (!title) return;

  try {
    await apiFetch("/api/notes", {
      method: "POST",
      body: {
        title,
        category: "Pendências",
        content: "",
        color: "amber",
        is_pinned: false,
        is_pending: true,
        is_done: false,
        due_date: dueInput?.value || null,
      },
    });
    if (titleInput) titleInput.value = "";
    if (dueInput) dueInput.value = "";
    await refreshAll();
    window.dispatchEvent(new CustomEvent("atlas:notes-refresh"));
    showToast("Pendência adicionada!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("skin-date-picker")?.addEventListener("change", async (e) => {
  if (e.target.value) await changeSelectedDate(e.target.value);
});
document.getElementById("skin-prev-day")?.addEventListener("click", () => changeSelectedDate(shiftDate(state.selectedDate, -1)));
document.getElementById("skin-next-day")?.addEventListener("click", () => changeSelectedDate(shiftDate(state.selectedDate, 1)));
document.getElementById("skin-today-btn")?.addEventListener("click", () => changeSelectedDate(todayIso));

document.getElementById("skin-seed-routine-btn")?.addEventListener("click", async () => {
  try {
    const res = await apiFetch("/api/selfcare/products/seed-routine", { method: "POST" });
    await refreshAll();
    showToast(
      res.added > 0 ? `Rotina carregada! ${res.added} produtos adicionados.` : "Sua rotina base já está carregada.",
      "success"
    );
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("hab-open-new-modal").addEventListener("click", () => {
  document.getElementById("habit-form").reset();
  document.getElementById("habit-category").value = "Saúde";
  document.getElementById("habit-target").value = 7;
  document.getElementById("habit-affects-skin").checked = true;
  document.getElementById("habit-numeric-fields").classList.add("hidden");
  openModal("hab-new-modal");
});

document.getElementById("hab-open-checkin-modal").addEventListener("click", () => {
  if (!state.habits.length) {
    showToast("Cadastre pelo menos um hábito primeiro.", "warning");
    return;
  }
  state.selectedCheckinHabits.clear();
  document.getElementById("habit-checkin-form").reset();
  document.getElementById("checkin-date-display").textContent = formatDateBR(state.selectedDate);
  renderHabitChipSelector("checkin-habit-selector", state.selectedCheckinHabits);
  openModal("hab-checkin-modal");
});

document.getElementById("skin-open-entry-modal").addEventListener("click", () => {
  state.selectedSkinHabits.clear();
  document.getElementById("skin-form").reset();
  document.getElementById("skin-date").value = state.selectedDate;
  document.getElementById("skin-count").value = 1;
  document.getElementById("skin-severity").value = 2;
  renderHabitChipSelector("skin-habit-selector", state.selectedSkinHabits);
  openModal("skin-entry-modal");
});

document.getElementById("skin-open-prod-modal").addEventListener("click", () => openProductModal("skin"));
document.getElementById("hair-open-prod-modal").addEventListener("click", () => openProductModal("hair"));

document.getElementById("hair-open-log-modal").addEventListener("click", () => {
  state.selectedHairProducts.clear();
  document.getElementById("hair-form").reset();
  document.getElementById("hair-date").value = todayIso;
  renderHairView();
  openModal("hair-log-modal");
});

// Filtros
document.getElementById("hab-filter-habit").addEventListener("change", renderHabitLogsHistory);
document.getElementById("hab-filter-status").addEventListener("change", renderHabitLogsHistory);
document.getElementById("skin-filter-status").addEventListener("change", renderSkinEntriesList);
document.getElementById("skin-prod-filter-slot").addEventListener("change", () => renderProductsShelf("skin"));
document.getElementById("skin-prod-filter-status").addEventListener("change", () => renderProductsShelf("skin"));
document.getElementById("hair-filter-type").addEventListener("change", renderHairLogsList);
document.getElementById("hair-prod-filter-status").addEventListener("change", () => renderProductsShelf("hair"));
document.getElementById("filter-subject").addEventListener("change", renderSessionsList);

// Navegação de meses e datas
document.getElementById("hub-prev-month").addEventListener("click", () => {
  state.hubMonth -= 1;
  if (state.hubMonth < 0) { state.hubMonth = 11; state.hubYear -= 1; }
  renderHubView();
});
document.getElementById("hub-next-month").addEventListener("click", () => {
  state.hubMonth += 1;
  if (state.hubMonth > 11) { state.hubMonth = 0; state.hubYear += 1; }
  renderHubView();
});
document.getElementById("hub-today-btn").addEventListener("click", async () => {
  state.hubYear = new Date().getFullYear();
  state.hubMonth = new Date().getMonth();
  await changeSelectedDate(todayIso);
});

document.getElementById("cycle-prev-month").addEventListener("click", () => {
  state.cycleMonth -= 1;
  if (state.cycleMonth < 0) { state.cycleMonth = 11; state.cycleYear -= 1; }
  renderCycleView();
});
document.getElementById("cycle-next-month").addEventListener("click", () => {
  state.cycleMonth += 1;
  if (state.cycleMonth > 11) { state.cycleMonth = 0; state.cycleYear += 1; }
  renderCycleView();
});

document.getElementById("habit-date").addEventListener("change", async (e) => {
  if (e.target.value) await changeSelectedDate(e.target.value);
});
document.getElementById("habit-prev-day").addEventListener("click", () => changeSelectedDate(shiftDate(state.selectedDate, -1)));
document.getElementById("habit-next-day").addEventListener("click", () => changeSelectedDate(shiftDate(state.selectedDate, 1)));
document.getElementById("habit-today-btn").addEventListener("click", () => changeSelectedDate(todayIso));

document.getElementById("habit-mode").addEventListener("change", (e) => {
  document.getElementById("habit-numeric-fields").classList.toggle("hidden", e.target.value !== "numeric");
});

// Cliques delegados globais
document.addEventListener("click", async (e) => {
  const hubDoneNote = e.target.closest("[data-hub-done-note]");
  if (hubDoneNote) {
    const id = Number(hubDoneNote.dataset.hubDoneNote);
    try {
      await apiFetch(`/api/notes/${id}`, { method: "PATCH", body: { is_done: true } });
      await refreshAll();
      window.dispatchEvent(new CustomEvent("atlas:notes-refresh"));
      showToast("Pendência concluída!", "success");
    } catch (err) {
      showToast(err.message, "danger");
    }
    return;
  }

  const hubOpenNote = e.target.closest("[data-hub-open-note]");
  if (hubOpenNote) {
    const id = Number(hubOpenNote.dataset.hubOpenNote);
    switchView("notes-view");
    window.dispatchEvent(new CustomEvent("atlas:open-note", { detail: { id } }));
    return;
  }

  const openSkinDate = e.target.closest("[data-open-skin-date]");
  if (openSkinDate) {
    await changeSelectedDate(openSkinDate.dataset.openSkinDate);
    document.getElementById("skin-view")?.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }

  const clearSkinCheckin = e.target.closest("[data-clear-skin-checkin]");
  if (clearSkinCheckin) {
    const dt = clearSkinCheckin.dataset.clearSkinCheckin;
    try {
      await apiFetch("/api/selfcare/context", {
        method: "POST",
        body: {
          context_date: dt,
          skincare_morning: false,
          skincare_night: false,
          skin_oiliness: null,
          skin_sensitivity: null,
          skincare_notes: null,
        },
      });
      await refreshAll();
      showToast(`Check-in da pele de ${formatDateBR(dt)} limpo.`, "success");
    } catch (err) {
      showToast(err.message, "danger");
    }
    return;
  }

  const toggleUse = e.target.closest("[data-toggle-prod-use]");
  if (toggleUse) {
    const pid = toggleUse.dataset.toggleProdUse;
    const slot = toggleUse.dataset.slot;
    try {
      const res = await apiFetch(`/api/selfcare/products/${pid}/toggle-use`, {
        method: "POST",
        body: { usage_date: state.selectedDate, slot },
      });
      await refreshAll();
      showToast(
        res.used ? "Uso registrado e check-in da pele atualizado!" : "Uso desmarcado e check-in atualizado.",
        "success"
      );
    } catch (err) {
      showToast(err.message, "danger");
    }
    return;
  }

  const jump = e.target.closest("[data-jump]");
  if (jump) {
    switchView(jump.dataset.jump);
    return;
  }

  const pickSub = e.target.closest("[data-pick-prod-subcat]");
  if (pickSub) {
    document.getElementById("prod-subcat").value = pickSub.dataset.pickProdSubcat;
    return;
  }

  const editProd = e.target.closest("[data-edit-product]");
  if (editProd) {
    const prod = state.products.find((p) => String(p.id) === editProd.dataset.editProduct);
    if (prod) openProductModal(prod.area, prod);
    return;
  }

  const cell = e.target.closest("[data-cal-date]");
  if (cell) {
    const dt = cell.dataset.calDate;
    if (cell.dataset.calMode === "hub") {
      await changeSelectedDate(dt);
    } else {
      state.cycleSelectedDate = dt;
      renderCycleView();
    }
    return;
  }

  const waterBtn = e.target.closest("[data-add-water]");
  if (waterBtn) {
    const delta = Number(waterBtn.dataset.addWater);
    const existing = state.contexts.find((c) => c.context_date === state.selectedDate);
    const nextVal = Math.max(0, (existing?.water_ml || 0) + delta);
    try {
      await apiFetch("/api/selfcare/context", {
        method: "POST",
        body: { context_date: state.selectedDate, water_ml: nextVal },
      });
      await refreshAll();
    } catch (err) {
      showToast(err.message, "danger");
    }
    return;
  }

  const chip = e.target.closest("[data-chip-target]");
  if (chip) {
    const target = chip.dataset.chipTarget;
    const id = Number(chip.dataset.chipId);
    const set =
      target === "checkin-habit-selector"
        ? state.selectedCheckinHabits
        : target === "skin-habit-selector"
        ? state.selectedSkinHabits
        : state.selectedHairProducts;
    if (set.has(id)) set.delete(id);
    else set.add(id);
    if (target === "hair-product-selector") renderHairView();
    else renderHabitChipSelector(target, set);
    return;
  }

  const qHabit = e.target.closest("[data-quick-habit]");
  if (qHabit) {
    try {
      await apiFetch(`/api/habits/${qHabit.dataset.quickHabit}/log`, {
        method: "POST",
        body: { log_date: state.selectedDate, status: qHabit.dataset.status },
      });
      await refreshAll();
      showToast("Hábito atualizado!", "success");
    } catch (err) {
      showToast(err.message, "danger");
    }
    return;
  }

  const saveNum = e.target.closest("[data-save-num]");
  if (saveNum) {
    const hid = saveNum.dataset.saveNum;
    const val = Number(document.querySelector(`[data-num-input="${hid}"]`)?.value);
    if (Number.isNaN(val)) return;
    try {
      await apiFetch(`/api/habits/${hid}/log`, {
        method: "POST",
        body: { log_date: state.selectedDate, status: "completed", numeric_value: val },
      });
      await refreshAll();
      showToast("Valor registrado!", "success");
    } catch (err) {
      showToast(err.message, "danger");
    }
    return;
  }

  const skinSt = e.target.closest("[data-cycle-skin-status]");
  if (skinSt) {
    const order = ["nova", "inflamada", "cicatrizando", "resolvida"];
    const next = order[(order.indexOf(skinSt.dataset.currentStatus) + 1) % order.length];
    try {
      await apiFetch(`/api/selfcare/skin/${skinSt.dataset.cycleSkinStatus}`, {
        method: "PATCH",
        body: { status: next },
      });
      await refreshAll();
      showToast(`Status: ${next}`, "success");
    } catch (err) {
      showToast(err.message, "danger");
    }
    return;
  }

  const prodSt = e.target.closest("[data-cycle-prod-status]");
  if (prodSt) {
    const order = ["em_teste", "aprovado", "reprovado"];
    const next = order[(order.indexOf(prodSt.dataset.currentStatus) + 1) % order.length];
    try {
      await apiFetch(`/api/selfcare/products/${prodSt.dataset.cycleProdStatus}`, {
        method: "PATCH",
        body: { status: next },
      });
      await refreshAll();
      showToast(`Status do produto: ${next}`, "success");
    } catch (err) {
      showToast(err.message, "danger");
    }
    return;
  }

  const deletes = [
    ["deleteHabit", "/api/habits/", "Excluir hábito?", "Todo o histórico de check-ins desse hábito será removido.", true],
    ["deleteHabitLog", "/api/habits/logs/", "Excluindo check-in...", null, false],
    ["deleteSkin", "/api/selfcare/skin/", "Excluindo registro de pele...", null, false],
    ["deleteHair", "/api/selfcare/hair/", "Excluindo cuidado capilar...", null, false],
    ["deleteProduct", "/api/selfcare/products/", "Excluindo produto...", null, false],
    ["deleteSubject", "/api/subjects/", "Excluir matéria?", "Todas as sessões vinculadas também serão removidas.", true],
    ["deleteSession", "/api/sessions/", "Excluindo sessão de estudo...", null, false],
  ];
  for (const [key, url, titleOrLabel, msg, askConfirm] of deletes) {
    if (e.target.dataset[key]) {
      const id = e.target.dataset[key];
      const cardEl = e.target.closest(".item-card, .product-card");
      if (askConfirm) {
        const ok = await window.atlasUI.confirm({ title: titleOrLabel, message: msg });
        if (!ok) return;
      }
      window.atlasUI.deleteWithUndo({
        label: askConfirm ? "Excluindo registro..." : titleOrLabel,
        cardEl,
        onCommit: async () => {
          await apiFetch(`${url}${id}`, { method: "DELETE" });
          await refreshAll();
        },
      });
      return;
    }
  }
});

// Chips de sintomas do ciclo
document.querySelectorAll("[data-symptom]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = document.getElementById("cycle-day-symptoms");
    const sym = btn.dataset.symptom;
    const arr = input.value.split(",").map((s) => s.trim()).filter(Boolean);
    if (!arr.includes(sym)) {
      arr.push(sym);
      input.value = arr.join(", ");
    }
  });
});

// ==================== SUBMITS DE FORMULÁRIOS ====================

document.getElementById("day-context-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const sleep = document.getElementById("ctx-sleep").value;
  const energy = document.getElementById("ctx-energy").value;
  const mood = document.getElementById("ctx-mood").value;
  try {
    await apiFetch("/api/selfcare/context", {
      method: "POST",
      body: {
        context_date: state.selectedDate,
        sleep_hours: sleep ? Number(sleep) : null,
        energy_level: energy ? Number(energy) : null,
        mood_level: mood ? Number(mood) : null,
        skincare_morning: document.getElementById("ctx-skincare-am").checked,
        skincare_night: document.getElementById("ctx-skincare-pm").checked,
      },
    });
    await refreshAll();
    showToast("Contexto do dia salvo!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("skin-routine-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await saveSkinCheckinAuto(false);
});

document.getElementById("habit-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const mode = document.getElementById("habit-mode").value;
  const dailyVal = document.getElementById("habit-daily-target").value;
  try {
    await apiFetch("/api/habits", {
      method: "POST",
      body: {
        name: document.getElementById("habit-name").value.trim(),
        habit_type: document.getElementById("habit-type").value,
        tracking_mode: mode,
        daily_target: mode === "numeric" && dailyVal ? Number(dailyVal) : null,
        unit: mode === "numeric" ? document.getElementById("habit-unit").value.trim() || null : null,
        category: document.getElementById("habit-category").value.trim() || "Saúde",
        target_days_per_week: Number(document.getElementById("habit-target").value) || 7,
        affects_skin_health: document.getElementById("habit-affects-skin").checked,
      },
    });
    closeModal("hab-new-modal");
    await refreshAll();
    showToast("Hábito cadastrado!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("habit-checkin-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const habit_ids = Array.from(state.selectedCheckinHabits);
  if (!habit_ids.length) { showToast("Selecione ao menos um hábito.", "warning"); return; }
  try {
    await apiFetch("/api/habits/checkin", {
      method: "POST",
      body: {
        log_date: state.selectedDate,
        habit_ids,
        status: document.getElementById("checkin-status").value,
        trigger: document.getElementById("checkin-trigger").value.trim() || null,
        note: document.getElementById("checkin-note").value.trim() || null,
      },
    });
    state.selectedCheckinHabits.clear();
    closeModal("hab-checkin-modal");
    await refreshAll();
    showToast("Check-in salvo!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("skin-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fileInput = document.getElementById("skin-photo");
  let photo_data_url = null;
  if (fileInput.files && fileInput.files[0]) {
    try {
      photo_data_url = await readFileAsDataUrl(fileInput.files[0]);
    } catch (err) {
      showToast(err.message, "danger");
      return;
    }
  }
  try {
    await apiFetch("/api/selfcare/skin", {
      method: "POST",
      body: {
        entry_date: document.getElementById("skin-date").value,
        acne_count: Number(document.getElementById("skin-count").value),
        location: document.getElementById("skin-location").value,
        acne_type: document.getElementById("skin-type").value,
        severity: Number(document.getElementById("skin-severity").value),
        status: document.getElementById("skin-status").value,
        related_habit_ids: Array.from(state.selectedSkinHabits),
        photo_data_url,
        notes: document.getElementById("skin-notes").value.trim() || null,
      },
    });
    state.selectedSkinHabits.clear();
    closeModal("skin-entry-modal");
    await refreshAll();
    showToast("Registro de pele salvo!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("hair-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiFetch("/api/selfcare/hair", {
      method: "POST",
      body: {
        log_date: document.getElementById("hair-date").value,
        treatment_type: document.getElementById("hair-type").value,
        product_ids: Array.from(state.selectedHairProducts),
        products_text: document.getElementById("hair-products-text").value.trim() || null,
        result_rating: Number(document.getElementById("hair-rating").value),
        day_after_notes: document.getElementById("hair-day-after").value.trim() || null,
        notes: document.getElementById("hair-notes").value.trim() || null,
      },
    });
    state.selectedHairProducts.clear();
    closeModal("hair-log-modal");
    await refreshAll();
    showToast("Cuidado capilar salvo!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("product-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const editId = document.getElementById("prod-edit-id").value;
  const freq = document.getElementById("prod-freq").value || "daily";
  const payload = {
    name: document.getElementById("prod-name").value.trim(),
    brand: document.getElementById("prod-brand").value.trim() || null,
    area: document.getElementById("prod-area").value,
    subcategory: document.getElementById("prod-subcat").value.trim(),
    routine_slot: document.getElementById("prod-slot").value || null,
    step_order: Number(document.getElementById("prod-order").value || 1),
    frequency: freq,
    adaptation_days: freq === "adaptation_14d" ? 14 : 0,
    usage_instructions: document.getElementById("prod-usage").value.trim() || null,
    status: document.getElementById("prod-status").value,
    started_date: document.getElementById("prod-started").value || null,
    notes: document.getElementById("prod-notes").value.trim() || null,
  };
  try {
    if (editId) {
      await apiFetch(`/api/selfcare/products/${editId}`, { method: "PATCH", body: payload });
      showToast("Produto atualizado!", "success");
    } else {
      await apiFetch("/api/selfcare/products", { method: "POST", body: payload });
      showToast("Produto adicionado à prateleira!", "success");
    }
    closeModal("sc-product-modal");
    await refreshAll();
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("cycle-day-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiFetch("/api/selfcare/cycle/day", {
      method: "POST",
      body: {
        log_date: state.cycleSelectedDate,
        flow_level: document.getElementById("cycle-day-flow").value,
        cramp_intensity: Number(document.getElementById("cycle-day-cramp").value),
        symptoms: document.getElementById("cycle-day-symptoms").value.trim() || null,
        mood: document.getElementById("cycle-day-mood").value.trim() || null,
        medication: document.getElementById("cycle-day-med").value.trim() || null,
        notes: document.getElementById("cycle-day-notes").value.trim() || null,
      },
    });
    await refreshAll();
    showToast("Dia do ciclo salvo!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("cycle-clear-day-btn").addEventListener("click", () => {
  const targetDate = state.cycleSelectedDate;
  window.atlasUI.deleteWithUndo({
    label: `Removendo registro de ${formatDateBR(targetDate)}...`,
    onCommit: async () => {
      await apiFetch(`/api/selfcare/cycle/day/${targetDate}`, { method: "DELETE" });
      await refreshAll();
    },
  });
});

document.getElementById("cycle-range-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiFetch("/api/selfcare/cycle/period-range", {
      method: "POST",
      body: {
        start_date: document.getElementById("range-start").value,
        end_date: document.getElementById("range-end").value,
        flow_level: document.getElementById("range-flow").value,
      },
    });
    e.target.reset();
    await refreshAll();
    showToast("Período lançado no calendário!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("subject-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await apiFetch("/api/subjects", {
      method: "POST",
      body: {
        name: document.getElementById("subject-name").value.trim(),
        description: document.getElementById("subject-description").value.trim() || null,
        target_minutes_per_week: Number(document.getElementById("subject-target").value) || 0,
      },
    });
    e.target.reset();
    document.getElementById("subject-target").value = 180;
    await refreshAll();
    showToast("Matéria cadastrada!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

document.getElementById("session-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const subject_id = Number(document.getElementById("session-subject").value);
  if (!subject_id) { showToast("Cadastre uma matéria primeiro.", "warning"); return; }
  try {
    await apiFetch("/api/sessions", {
      method: "POST",
      body: {
        subject_id,
        study_date: document.getElementById("session-date").value,
        duration_minutes: Number(document.getElementById("session-duration").value),
        topic_studied: document.getElementById("session-topic").value.trim(),
        notes: document.getElementById("session-notes").value.trim() || null,
      },
    });
    document.getElementById("session-topic").value = "";
    document.getElementById("session-notes").value = "";
    await refreshAll();
    showToast("Sessão registrada!", "success");
  } catch (err) {
    showToast(err.message, "danger");
  }
});

// ==================== INICIALIZAÇÃO ====================

document.getElementById("session-date").value = todayIso;
refreshAll();