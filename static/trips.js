(() => {
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

  const trpState = {
    trips: [],
    selectedId: null,
    activeTab: "itinerary",
    dayFilter: "",
    placeFilter: "",
    templateCache: null,
  };

  const TRIP_STATUS_META = {
    planejando: ["Planejando", "pill-violet"],
    confirmada: ["Confirmada", "pill-sage"],
    em_andamento: ["Em andamento", "pill-sky"],
    concluida: ["Concluída", "pill-neutral"],
    cancelada: ["Cancelada", "pill-danger"],
  };

  const BOOKING_TYPE_META = {
    voo: ["Voo", "pill-sky"],
    hospedagem: ["Hospedagem", "pill-violet"],
    transporte: ["Transporte", "pill-amber"],
    ingresso: ["Ingresso / Passeio", "pill-rose"],
    seguro: ["Seguro", "pill-sage"],
    outro: ["Outro", "pill-neutral"],
  };

  const BOOKING_STATUS_META = {
    pendente: ["Pendente", "pill-amber"],
    pago: ["Pago", "pill-sage"],
    cancelado: ["Cancelado", "pill-danger"],
  };

  const PLACE_STATUS_META = {
    quero_ir: ["Quero ir", "pill-violet"],
    no_roteiro: ["No roteiro", "pill-sky"],
    fui: ["Fui ✓", "pill-sage"],
    descartado: ["Descartado", "pill-neutral"],
  };

  const PERIOD_ORDER = { "Manhã": 1, "Tarde": 2, "Noite": 3, "Livre": 4 };

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }

  function todayStr() {
    const dt = new Date();
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function addDays(iso, delta) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d + delta);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function toast(msg, type = "info") {
    if (window.atlasUI?.toast) window.atlasUI.toast(msg, { type });
  }

  function openM(id) {
    document.getElementById(id)?.classList.remove("hidden");
  }

  function closeM(id) {
    document.getElementById(id)?.classList.add("hidden");
  }

  async function req(url, options = {}) {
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
        detail = Array.isArray(err.detail)
          ? err.detail.map((x) => x.msg || JSON.stringify(x)).join(" · ")
          : err.detail || detail;
      } catch (_) {}
      throw new Error(detail);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  function getSelectedTrip() {
    return trpState.trips.find((t) => t.id === trpState.selectedId) || null;
  }

  // ==================== INJEÇÃO DE BOTÕES & MODAIS DE IMPORTAÇÃO/EXPORTAÇÃO ====================

  function mountImportExportUI() {
    const headerActions = document.querySelector("#trips-view .page-header .date-switcher");
    if (headerActions && !document.getElementById("trp-open-import-btn")) {
      const tplBtn = document.createElement("button");
      tplBtn.type = "button";
      tplBtn.className = "btn-secondary";
      tplBtn.id = "trp-open-template-btn";
      tplBtn.textContent = "Ver estrutura esperada";

      const impBtn = document.createElement("button");
      impBtn.type = "button";
      impBtn.className = "btn-secondary";
      impBtn.id = "trp-open-import-btn";
      impBtn.textContent = "Importar JSON";

      const newBtn = document.getElementById("trp-open-new-modal");
      headerActions.insertBefore(tplBtn, newBtn);
      headerActions.insertBefore(impBtn, newBtn);
    }

    document.getElementById("trp-io-modals-root")?.remove();
    const root = document.createElement("div");
    root.id = "trp-io-modals-root";
    root.innerHTML = `
      <!-- Modal: Ver Estrutura Esperada -->
      <div id="trp-template-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:680px;">
          <div class="fin-modal-header">
            <h2>Estrutura JSON Esperada (Viagens)</h2>
            <button type="button" class="modal-close-x" data-close-modal="trp-template-modal">&times;</button>
          </div>
          <div class="form-grid">
            <p class="small muted">
              Use este formato para importar uma viagem completa (roteiro, reservas, gastos, checklist e lugares) ou adicionar itens novos em uma viagem existente sem duplicar.
            </p>
            <div id="trp-template-fields" class="insight-box" style="font-size:0.8rem;"></div>
            <div>
              <div class="item-top" style="margin-bottom:6px;">
                <label style="margin:0;">Exemplo pronto para copiar ou adaptar</label>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <button type="button" class="btn-chip" id="trp-copy-template-btn">Copiar JSON</button>
                  <button type="button" class="btn-chip" id="trp-download-template-btn">Baixar modelo .json</button>
                </div>
              </div>
              <pre id="trp-template-json" style="background:#0b0d14; border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:12px; font-size:0.78rem; line-height:1.45; overflow:auto; max-height:300px; color:#e2e8f0; white-space:pre;"></pre>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="trp-template-modal">Fechar</button>
              <button type="button" class="btn-primary" id="trp-go-import-from-tpl">Ir para Importar JSON</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Modal: Importar Viagem JSON -->
      <div id="trp-import-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:620px;">
          <div class="fin-modal-header">
            <h2>Importar Viagem / Roteiro (JSON)</h2>
            <button type="button" class="modal-close-x" data-close-modal="trp-import-modal">&times;</button>
          </div>
          <form id="trp-import-form" class="form-grid">
            <div class="row-2">
              <div>
                <label for="trp-import-file">Escolher arquivo .json (opcional)</label>
                <input type="file" id="trp-import-file" accept=".json,application/json" />
              </div>
              <div>
                <label for="trp-import-target">Destino da importação</label>
                <select id="trp-import-target">
                  <option value="">Criar nova / Mesclar pelo título no JSON</option>
                </select>
              </div>
            </div>
            <div>
              <div class="item-top" style="margin-bottom:6px;">
                <label for="trp-import-text" style="margin:0;">Ou cole o JSON aqui</label>
                <button type="button" class="btn-chip" id="trp-import-show-tpl">Ver estrutura esperada</button>
              </div>
              <textarea id="trp-import-text" rows="11" style="font-family:monospace; font-size:0.8rem;" placeholder='{ "title": "Minha Viagem", "destination": "...", "itinerary_items": [ ... ] }' required></textarea>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="trp-import-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Importar Agora</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    document.getElementById("trp-open-template-btn")?.addEventListener("click", openTemplateModal);
    document.getElementById("trp-open-import-btn")?.addEventListener("click", () => openImportModal(null));

    document.getElementById("trp-copy-template-btn")?.addEventListener("click", async () => {
      const text = document.getElementById("trp-template-json")?.textContent || "";
      try {
        await navigator.clipboard.writeText(text);
        toast("Modelo JSON copiado!", "success");
      } catch (_) {
        toast("Não foi possível copiar automaticamente — selecione o texto acima.", "warning");
      }
    });

    document.getElementById("trp-download-template-btn")?.addEventListener("click", () => {
      const text = document.getElementById("trp-template-json")?.textContent || "{}";
      const blob = new Blob([text], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "modelo_viagem_atlas.json";
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById("trp-go-import-from-tpl")?.addEventListener("click", () => {
      closeM("trp-template-modal");
      openImportModal(trpState.selectedId);
    });

    document.getElementById("trp-import-show-tpl")?.addEventListener("click", () => {
      closeM("trp-import-modal");
      openTemplateModal();
    });

    document.getElementById("trp-import-file")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const ta = document.getElementById("trp-import-text");
        if (ta) ta.value = String(reader.result || "");
      };
      reader.readAsText(file, "utf-8");
    });

    document.getElementById("trp-import-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const rawText = (document.getElementById("trp-import-text")?.value || "").trim();
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (err) {
        toast(`JSON inválido: ${err.message}`, "danger");
        return;
      }

      const targetVal = document.getElementById("trp-import-target")?.value || "";
      try {
        const res = await req("/api/trips/import", {
          method: "POST",
          body: {
            data: parsed,
            target_trip_id: targetVal ? Number(targetVal) : null,
            merge_by_title: true,
          },
        });
        closeM("trp-import-modal");
        await loadTrips(res.trip_id);
        const parts = [
          res.added_itinerary ? `+${res.added_itinerary} roteiro` : "",
          res.added_bookings ? `+${res.added_bookings} reserva(s)` : "",
          res.added_expenses ? `+${res.added_expenses} gasto(s)` : "",
          res.added_checklist ? `+${res.added_checklist} mala` : "",
          res.added_places ? `+${res.added_places} lugar(es)` : "",
        ].filter(Boolean);
        toast(
          `${res.created_trip ? "Viagem criada" : "Viagem atualizada"}: ${parts.length ? parts.join(", ") : "nenhum item novo (já existiam)"}.`,
          "success"
        );
      } catch (err) {
        toast(err.message, "danger");
      }
    });
  }

  async function openTemplateModal() {
    try {
      if (!trpState.templateCache) {
        trpState.templateCache = await req("/api/trips/template");
      }
      const { fields, example } = trpState.templateCache;
      const fieldsEl = document.getElementById("trp-template-fields");
      if (fieldsEl) {
        fieldsEl.innerHTML = Object.entries(fields)
          .map(([k, v]) => {
            const valStr = Array.isArray(v) ? v.map((x) => `<code>${esc(x)}</code>`).join(" · ") : esc(v);
            return `<div style="margin-bottom:4px;"><strong>${esc(k)}:</strong> ${valStr}</div>`;
          })
          .join("");
      }
      const preEl = document.getElementById("trp-template-json");
      if (preEl) preEl.textContent = JSON.stringify(example, null, 2);
      openM("trp-template-modal");
    } catch (err) {
      toast(err.message, "danger");
    }
  }

  function openImportModal(preselectTripId = null) {
    document.getElementById("trp-import-form")?.reset();
    const sel = document.getElementById("trp-import-target");
    if (sel) {
      sel.innerHTML =
        `<option value="">Criar nova / Mesclar pelo título no JSON</option>` +
        trpState.trips
          .map((t) => `<option value="${t.id}">Mesclar em: ${esc(t.title)}</option>`)
          .join("");
      sel.value = preselectTripId ? String(preselectTripId) : "";
    }
    openM("trp-import-modal");
    setTimeout(() => document.getElementById("trp-import-text")?.focus(), 40);
  }

  // ==================== CARREGAMENTO ====================

  async function loadTrips(preferredId = null) {
    try {
      trpState.trips = await req("/api/trips");
      if (preferredId) {
        trpState.selectedId = preferredId;
      } else if (trpState.selectedId && !trpState.trips.some((t) => t.id === trpState.selectedId)) {
        trpState.selectedId = trpState.trips[0]?.id ?? null;
      } else if (!trpState.selectedId && trpState.trips.length) {
        trpState.selectedId = trpState.trips[0].id;
      }
      renderAll();
    } catch (err) {
      console.error("Erro ao carregar viagens:", err);
      toast(`Viagens: ${err.message}`, "danger");
    }
  }

  // ==================== RENDER PRINCIPAL ====================

  function renderAll() {
    renderKpis();
    renderTripList();
    renderTripDetail();
  }

  function renderKpis() {
    const trips = trpState.trips;
    const activeTrips = trips.filter((t) => !["concluida", "cancelada"].includes(t.status));
    const upcoming = trips
      .filter((t) => t.start_date && t.days_until !== null && t.days_until >= 0 && t.status !== "cancelada")
      .sort((a, b) => a.days_until - b.days_until)[0];
    const sel = getSelectedTrip();

    const totalEl = document.getElementById("trp-kpi-total");
    if (totalEl) {
      totalEl.textContent = String(trips.length);
      document.getElementById("trp-kpi-total-sub").textContent = `${activeTrips.length} ativa(s) / em planejamento`;
    }

    const nextEl = document.getElementById("trp-kpi-next");
    if (nextEl) {
      if (upcoming) {
        nextEl.textContent = upcoming.days_until === 0 ? "É hoje!" : `Em ${upcoming.days_until}d`;
        document.getElementById("trp-kpi-next-sub").textContent = `${upcoming.title} (${fmtDate(upcoming.start_date)})`;
      } else {
        nextEl.textContent = "—";
        document.getElementById("trp-kpi-next-sub").textContent = "Sem data futura marcada";
      }
    }

    const costEl = document.getElementById("trp-kpi-cost");
    if (costEl) {
      if (sel) {
        costEl.textContent = brl.format(sel.my_total_cost || 0);
        const subParts = [];
        if (sel.budget > 0) subParts.push(`Orçamento: ${brl.format(sel.budget)}`);
        if (sel.total_cost !== sel.my_total_cost) subParts.push(`Total grupo: ${brl.format(sel.total_cost)}`);
        else subParts.push(`Pago: ${brl.format(sel.my_total_paid || 0)}`);
        document.getElementById("trp-kpi-cost-sub").textContent = subParts.join(" · ");
      } else {
        costEl.textContent = "R$ 0,00";
        document.getElementById("trp-kpi-cost-sub").textContent = "Selecione uma viagem";
      }
    }

    const packEl = document.getElementById("trp-kpi-pack");
    if (packEl) {
      if (sel && sel.checklist_total > 0) {
        const pct = Math.round((sel.checklist_done / sel.checklist_total) * 100);
        packEl.textContent = `${sel.checklist_done}/${sel.checklist_total}`;
        document.getElementById("trp-kpi-pack-sub").textContent = `${pct}% da mala pronta`;
      } else {
        packEl.textContent = sel ? "0/0" : "—";
        document.getElementById("trp-kpi-pack-sub").textContent = sel ? "Checklist ainda vazio" : "Selecione uma viagem";
      }
    }
  }

  function renderTripList() {
    const listEl = document.getElementById("trp-list");
    if (!listEl) return;

    const q = (document.getElementById("trp-search")?.value || "").trim().toLowerCase();
    const stFilter = document.getElementById("trp-filter-status")?.value || "";

    const filtered = trpState.trips.filter((t) => {
      if (stFilter && t.status !== stFilter) return false;
      if (q) {
        const hay = `${t.title} ${t.destination} ${t.origin || ""} ${t.companions || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<p class="muted small">Nenhuma viagem encontrada. Clique em <strong>+ Nova Viagem</strong> ou <strong>Importar JSON</strong>.</p>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((t) => {
        const [stLbl, stCls] = TRIP_STATUS_META[t.status] || [t.status, "pill-neutral"];
        const isSel = t.id === trpState.selectedId;
        const dateStr = t.start_date
          ? `${fmtDate(t.start_date)}${t.end_date ? ` → ${fmtDate(t.end_date)}` : ""}`
          : "Datas a definir";
        const countdown =
          t.days_until !== null && t.days_until >= 0 && t.status !== "cancelada"
            ? t.days_until === 0
              ? "Hoje"
              : `${t.days_until}d`
            : "";

        return `
          <div class="item-card column" data-trp-select="${t.id}" style="cursor:pointer; ${isSel ? "border-left:3px solid var(--violet, #7c3aed); background:rgba(124,58,237,0.08);" : ""}">
            <div class="item-top">
              <strong>${esc(t.title)}</strong>
              <span class="pill ${stCls}">${stLbl}</span>
            </div>
            <div class="small muted">${t.origin ? `${esc(t.origin)} → ` : ""}${esc(t.destination)}</div>
            <div class="item-top" style="margin-top:2px;">
              <span class="muted small">${dateStr}${t.days_count ? ` · ${t.days_count}d` : ""}</span>
              ${countdown ? `<span class="pill pill-amber">${countdown}</span>` : ""}
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderTripDetail() {
    const panel = document.getElementById("trp-detail-panel");
    if (!panel) return;
    const t = getSelectedTrip();

    if (!t) {
      panel.innerHTML = `<p class="muted small" style="padding:16px 4px;">Selecione uma viagem à esquerda, clique em <strong>+ Nova Viagem</strong> ou use <strong>Importar JSON</strong> para começar seu roteiro.</p>`;
      return;
    }

    const [stLbl, stCls] = TRIP_STATUS_META[t.status] || [t.status, "pill-neutral"];
    const dateRange = t.start_date
      ? `${fmtDate(t.start_date)}${t.end_date ? ` → ${fmtDate(t.end_date)}` : ""}${t.days_count ? ` (${t.days_count} dias)` : ""}`
      : "Datas a definir";

    const budgetPct = t.budget > 0 ? Math.min(100, Math.round((t.my_total_cost / t.budget) * 100)) : 0;
    const overBudget = t.budget > 0 && t.my_total_cost > t.budget;

    const tabs = [
      ["itinerary", `Roteiro (${t.itinerary_items.length})`],
      ["bookings", `Hospedagem & Transporte (${t.bookings.length})`],
      ["expenses", `Orçamento & Gastos`],
      ["checklist", `Mala & Checklist (${t.checklist_done}/${t.checklist_total})`],
      ["places", `Lugares & Links (${t.places.length})`],
    ];

    let tabBody = "";
    if (trpState.activeTab === "itinerary") tabBody = renderItineraryTab(t);
    else if (trpState.activeTab === "bookings") tabBody = renderBookingsTab(t);
    else if (trpState.activeTab === "expenses") tabBody = renderExpensesTab(t);
    else if (trpState.activeTab === "checklist") tabBody = renderChecklistTab(t);
    else if (trpState.activeTab === "places") tabBody = renderPlacesTab(t);

    panel.innerHTML = `
      <div class="item-top" style="margin-bottom:10px; gap:10px; flex-wrap:wrap;">
        <div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <h2 style="margin:0;">${esc(t.title)}</h2>
            <span class="pill ${stCls}">${stLbl}</span>
            ${t.days_until !== null && t.days_until >= 0 && t.status !== "cancelada" ? `<span class="pill pill-amber">${t.days_until === 0 ? "É hoje!" : `Faltam ${t.days_until} dia(s)`}</span>` : ""}
          </div>
          <div class="muted small" style="margin-top:4px;">
            ${t.origin ? `${esc(t.origin)} → ` : ""}<strong>${esc(t.destination)}</strong> · ${dateRange}
            ${t.companions ? ` · Com: ${esc(t.companions)}` : ""}
          </div>
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn-chip" data-trp-export="json" title="Baixar backup estruturado em JSON">Exportar JSON</button>
          <button type="button" class="btn-chip" data-trp-export="md" title="Baixar roteiro em Markdown">Exportar MD</button>
          <button type="button" class="btn-chip" data-trp-import-into="${t.id}" title="Importar mais itens nesta viagem">+ Importar aqui</button>
          <button type="button" class="btn-secondary" data-trp-edit="${t.id}">Editar Viagem</button>
          <button type="button" class="btn-delete" data-trp-del="${t.id}">Excluir</button>
        </div>
      </div>

      ${t.budget > 0 ? `
        <div class="water-box" style="margin-bottom:12px;">
          <div class="item-top small">
            <span><strong>Sua parte:</strong> ${brl.format(t.my_total_cost)} de ${brl.format(t.budget)} (${budgetPct}%)</span>
            <span class="${overBudget ? "val-neg" : "muted"}">${overBudget ? `Acima em ${brl.format(t.my_total_cost - t.budget)}` : `Restam ${brl.format(Math.max(0, t.budget - t.my_total_cost))}`}</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${budgetPct}%; ${overBudget ? "background:#dc2626;" : ""}"></div></div>
        </div>
      ` : ""}

      ${t.notes ? `<div class="insight-box" style="margin-bottom:12px;"><p class="small muted" style="white-space:pre-line;">${esc(t.notes)}</p></div>` : ""}

      <div class="subtabs" style="margin-bottom:14px;">
        ${tabs
          .map(
            ([key, label]) =>
              `<button type="button" class="subtab-btn ${trpState.activeTab === key ? "active" : ""}" data-trp-subtab="${key}">${label}</button>`
          )
          .join("")}
      </div>

      <div>${tabBody}</div>
    `;
  }

  // ==================== SUB-ABA 1: ROTEIRO DIA A DIA ====================

  function renderItineraryTab(t) {
    const items = [...(t.itinerary_items || [])];
    const maxDayFromItems = items.reduce((m, it) => Math.max(m, it.day_number || 1), 0);
    const totalDays = Math.max(t.days_count || 0, maxDayFromItems);
    const dayNumbers = Array.from(new Set(items.map((i) => i.day_number))).sort((a, b) => a - b);

    const filtered = trpState.dayFilter
      ? items.filter((i) => String(i.day_number) === trpState.dayFilter)
      : items;

    const grouped = {};
    filtered.forEach((it) => {
      if (!grouped[it.day_number]) grouped[it.day_number] = [];
      grouped[it.day_number].push(it);
    });

    const sortedDays = Object.keys(grouped).map(Number).sort((a, b) => a - b);

    const body = sortedDays.length
      ? sortedDays
          .map((dayNum) => {
            const dayItems = grouped[dayNum].sort((a, b) => {
              const pDiff = (PERIOD_ORDER[a.period] || 9) - (PERIOD_ORDER[b.period] || 9);
              if (pDiff !== 0) return pDiff;
              return (a.start_time || "99:99").localeCompare(b.start_time || "99:99");
            });
            const dayDate = dayItems[0]?.item_date || (t.start_date ? addDays(t.start_date, dayNum - 1) : null);

            return `
              <div style="margin-bottom:16px;">
                <div class="item-top" style="margin-bottom:8px;">
                  <div>
                    <strong>Dia ${dayNum}</strong>
                    ${dayDate ? `<span class="muted small" style="margin-left:6px;">${fmtDate(dayDate)}</span>` : ""}
                  </div>
                  <button type="button" class="btn-chip" data-trp-add-itinerary-day="${dayNum}">+ Adicionar no Dia ${dayNum}</button>
                </div>
                <div class="stack">
                  ${dayItems
                    .map(
                      (it) => `
                    <div class="item-card column" style="${it.is_done ? "opacity:0.65; border-left:3px solid #16a34a;" : ""}">
                      <div class="item-top">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                          <button type="button" class="pill clickable-status ${it.is_done ? "pill-sage" : "pill-neutral"}" data-trp-it-toggle="${it.id}" data-done="${it.is_done ? "1" : "0"}">
                            ${it.is_done ? "✓ Feito" : "Pendente"}
                          </button>
                          <span class="pill pill-violet">${esc(it.period)}${it.start_time ? ` · ${esc(it.start_time)}` : ""}</span>
                          <span class="pill pill-neutral">${esc(it.category)}</span>
                          <strong style="${it.is_done ? "text-decoration:line-through;" : ""}">${esc(it.title)}</strong>
                        </div>
                        <div style="display:flex; gap:6px; align-items:center;">
                          ${it.estimated_cost > 0 ? `<span class="pill pill-amber">${brl.format(it.estimated_cost)}</span>` : ""}
                          ${it.link ? `<a href="${esc(it.link)}" target="_blank" rel="noopener" class="btn-chip" style="text-decoration:none;">Link ↗</a>` : ""}
                          <button type="button" class="btn-chip" data-trp-it-edit="${it.id}">Editar</button>
                          <button type="button" class="btn-delete" data-trp-it-del="${it.id}">&times;</button>
                        </div>
                      </div>
                      ${it.location ? `<div class="small muted"><strong>Local:</strong> ${esc(it.location)}</div>` : ""}
                      ${it.notes ? `<div class="small muted">${esc(it.notes)}</div>` : ""}
                    </div>
                  `
                    )
                    .join("")}
                </div>
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhuma atividade no roteiro ainda. Clique em <strong>+ Nova Atividade</strong> para começar.</p>`;

    return `
      <div class="panel-header" style="margin-bottom:12px;">
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <select id="trp-day-filter" style="width:165px;">
            <option value="">Todos os dias (${totalDays || dayNumbers.length})</option>
            ${dayNumbers.map((d) => `<option value="${d}" ${String(d) === trpState.dayFilter ? "selected" : ""}>Dia ${d}</option>`).join("")}
          </select>
        </div>
        <button type="button" class="btn-primary" data-trp-add-itinerary-day="1">+ Nova Atividade</button>
      </div>
      ${body}
    `;
  }

  // ==================== SUB-ABA 2: HOSPEDAGEM & TRANSPORTE ====================

  function renderBookingsTab(t) {
    const list = t.bookings || [];
    const cards = list.length
      ? list
          .map((b) => {
            const [tLbl, tCls] = BOOKING_TYPE_META[b.booking_type] || [b.booking_type, "pill-neutral"];
            const [sLbl, sCls] = BOOKING_STATUS_META[b.status] || [b.status, "pill-neutral"];
            const dates = b.start_date
              ? `${fmtDate(b.start_date)}${b.start_time ? ` ${b.start_time}` : ""}${b.end_date ? ` → ${fmtDate(b.end_date)}${b.end_time ? ` ${b.end_time}` : ""}` : ""}`
              : "";

            return `
              <div class="item-card column" style="${b.status === "cancelado" ? "opacity:0.55;" : ""}">
                <div class="item-top">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="pill ${tCls}">${tLbl}</span>
                    <strong>${esc(b.title)}</strong>
                    ${b.provider ? `<span class="muted small">· ${esc(b.provider)}</span>` : ""}
                    ${b.booking_code ? `<span class="pill pill-neutral">Cód: ${esc(b.booking_code)}</span>` : ""}
                  </div>
                  <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                    <button type="button" class="pill clickable-status ${sCls}" data-trp-bk-status="${b.id}" data-cur="${b.status}" title="Clique para alternar status">${sLbl}</button>
                    ${b.link ? `<a href="${esc(b.link)}" target="_blank" rel="noopener" class="btn-chip" style="text-decoration:none;">Link ↗</a>` : ""}
                    <button type="button" class="btn-chip" data-trp-bk-edit="${b.id}">Editar</button>
                    <button type="button" class="btn-delete" data-trp-bk-del="${b.id}">&times;</button>
                  </div>
                </div>
                <div class="item-top small muted">
                  <span>${[dates, b.location].filter(Boolean).map(esc).join(" · ") || "Sem data/local informado"}</span>
                  ${b.cost > 0 ? `<strong style="color:var(--text);">${brl.format(b.cost)}${b.split_people > 1 ? ` (sua parte: ${brl.format(b.my_share)} ÷ ${b.split_people})` : ""}</strong>` : ""}
                </div>
                ${b.notes ? `<div class="small muted">${esc(b.notes)}</div>` : ""}
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhuma reserva cadastrada. Adicione voos, pousada/Airbnb, aluguel de carro ou ingressos.</p>`;

    return `
      <div class="panel-header" style="margin-bottom:12px;">
        <span class="muted small">Voos, pousadas/Airbnb, deslocamentos e ingressos (soma automático no orçamento).</span>
        <button type="button" class="btn-primary" id="trp-open-booking-btn">+ Nova Reserva</button>
      </div>
      <div class="stack">${cards}</div>
    `;
  }

  // ==================== SUB-ABA 3: ORÇAMENTO & GASTOS ====================

  function renderExpensesTab(t) {
    const activeBookings = (t.bookings || []).filter((b) => b.status !== "cancelado");
    const bookingsMy = activeBookings.reduce((a, b) => a + (b.my_share || 0), 0);
    const expensesMy = (t.expenses || []).reduce((a, e) => a + (e.my_share || 0), 0);
    const pendingMy = Math.max(0, (t.my_total_cost || 0) - (t.my_total_paid || 0));

    const byCat = {};
    activeBookings.forEach((b) => {
      const lbl = (BOOKING_TYPE_META[b.booking_type] || [b.booking_type])[0];
      byCat[lbl] = (byCat[lbl] || 0) + (b.my_share || 0);
    });
    (t.expenses || []).forEach((e) => {
      byCat[e.category] = (byCat[e.category] || 0) + (e.my_share || 0);
    });

    const catEntries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const catHtml = catEntries.length
      ? catEntries
          .map(
            ([cat, val]) => `
            <div class="item-top small">
              <span>${esc(cat)}</span>
              <strong>${brl.format(val)}</strong>
            </div>
          `
          )
          .join("")
      : `<p class="muted small">Sem valores lançados ainda.</p>`;

    const expCards = (t.expenses || []).length
      ? t.expenses
          .map(
            (e) => `
          <div class="item-card">
            <div>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong>${esc(e.title)}</strong>
                <span class="pill pill-neutral">${esc(e.category)}</span>
                <span class="muted small">${fmtDate(e.expense_date)}</span>
              </div>
              ${e.notes ? `<div class="muted small" style="margin-top:2px;">${esc(e.notes)}</div>` : ""}
            </div>
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
              <div style="text-align:right;">
                <strong>${brl.format(e.amount)}</strong>
                ${e.split_people > 1 ? `<div class="muted small">Sua parte: ${brl.format(e.my_share)} (÷${e.split_people})</div>` : ""}
              </div>
              <button type="button" class="pill clickable-status ${e.status === "pago" ? "pill-sage" : "pill-amber"}" data-trp-exp-status="${e.id}" data-cur="${e.status}">
                ${e.status === "pago" ? "Pago" : "Previsto"}
              </button>
              <button type="button" class="btn-chip" data-trp-exp-edit="${e.id}">Editar</button>
              <button type="button" class="btn-delete" data-trp-exp-del="${e.id}">&times;</button>
            </div>
          </div>
        `
          )
          .join("")
      : `<p class="muted small">Nenhum gasto avulso (alimentação, passeios, Uber, compras) lançado ainda.</p>`;

    return `
      <div class="kpi-grid kpi-3" style="margin-bottom:14px;">
        <div class="kpi-card">
          <span class="kpi-label">Sua Parte Total</span>
          <strong class="kpi-value">${brl.format(t.my_total_cost || 0)}</strong>
          <span class="kpi-sub">Reservas: ${brl.format(bookingsMy)} · Extras: ${brl.format(expensesMy)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Já Pago (Sua Parte)</span>
          <strong class="kpi-value val-pos">${brl.format(t.my_total_paid || 0)}</strong>
          <span class="kpi-sub">Falta pagar: ${brl.format(pendingMy)}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Total do Grupo</span>
          <strong class="kpi-value">${brl.format(t.total_cost || 0)}</strong>
          <span class="kpi-sub">Pago no grupo: ${brl.format(t.total_paid || 0)}</span>
        </div>
      </div>

      <div class="insight-box" style="margin-bottom:14px;">
        <h3>Sua Parte por Categoria</h3>
        <div class="stack" style="gap:5px; margin-top:6px;">${catHtml}</div>
      </div>

      <div class="panel-header" style="margin-bottom:10px;">
        <h3>Gastos Avulsos &amp; Estimativas</h3>
        <button type="button" class="btn-primary" id="trp-open-expense-btn">+ Novo Gasto</button>
      </div>
      <div class="stack">${expCards}</div>
    `;
  }

  // ==================== SUB-ABA 4: MALA & CHECKLIST ====================

  function renderChecklistTab(t) {
    const items = t.checklist_items || [];
    const pct = t.checklist_total > 0 ? Math.round((t.checklist_done / t.checklist_total) * 100) : 0;

    const grouped = {};
    items.forEach((c) => {
      if (!grouped[c.category]) grouped[c.category] = [];
      grouped[c.category].push(c);
    });

    const body = Object.keys(grouped).length
      ? Object.entries(grouped)
          .map(
            ([cat, catItems]) => `
          <div style="margin-bottom:14px;">
            <h3 style="margin-bottom:6px;">${esc(cat)}</h3>
            <div class="stack">
              ${catItems
                .map(
                  (c) => `
                <div class="item-card" style="${c.is_checked ? "opacity:0.65;" : ""}">
                  <label class="toggle-box" style="flex:1; background:transparent; border:none; padding:0;">
                    <input type="checkbox" ${c.is_checked ? "checked" : ""} data-trp-chk-toggle="${c.id}" />
                    <span style="${c.is_checked ? "text-decoration:line-through;" : ""}">
                      <strong>${esc(c.title)}</strong>${c.quantity > 1 ? ` <span class="pill pill-neutral">x${c.quantity}</span>` : ""}
                      ${c.notes ? `<span class="muted small"> · ${esc(c.notes)}</span>` : ""}
                    </span>
                  </label>
                  <button type="button" class="btn-delete" data-trp-chk-del="${c.id}">&times;</button>
                </div>
              `
                )
                .join("")}
            </div>
          </div>
        `
          )
          .join("")
      : `<p class="muted small">Checklist vazio. Clique em <strong>Carregar Checklist Base</strong> para preencher os itens essenciais ou adicione manualmente.</p>`;

    return `
      <div class="panel-header" style="margin-bottom:10px;">
        <span class="muted small">Progresso da mala: <strong>${t.checklist_done}/${t.checklist_total} (${pct}%)</strong></span>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="btn-secondary" data-trp-seed-chk="${t.id}">Carregar Checklist Base</button>
          <button type="button" class="btn-primary" id="trp-open-chk-btn">+ Novo Item</button>
        </div>
      </div>
      <div class="progress-track" style="margin-bottom:14px;"><div class="progress-fill" style="width:${pct}%"></div></div>
      ${body}
    `;
  }

  // ==================== SUB-ABA 5: LUGARES & LINKS ====================

  function renderPlacesTab(t) {
    const list = (t.places || []).filter((p) => !trpState.placeFilter || p.status === trpState.placeFilter);

    const cards = list.length
      ? list
          .map((p) => {
            const [sLbl, sCls] = PLACE_STATUS_META[p.status] || [p.status, "pill-neutral"];
            return `
              <div class="item-card column">
                <div class="item-top">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <strong>${esc(p.name)}</strong>
                    <span class="pill pill-neutral">${esc(p.category)}</span>
                    <button type="button" class="pill clickable-status ${sCls}" data-trp-pl-status="${p.id}" data-cur="${p.status}" title="Clique para alternar status">${sLbl}</button>
                    ${p.estimated_cost > 0 ? `<span class="pill pill-amber">${brl.format(p.estimated_cost)}</span>` : ""}
                  </div>
                  <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
                    <button type="button" class="btn-chip" data-trp-place-to-itinerary="${p.id}">+ Pro Roteiro</button>
                    ${p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener" class="btn-chip" style="text-decoration:none;">Link ↗</a>` : ""}
                    <button type="button" class="btn-chip" data-trp-pl-edit="${p.id}">Editar</button>
                    <button type="button" class="btn-delete" data-trp-pl-del="${p.id}">&times;</button>
                  </div>
                </div>
                ${p.address ? `<div class="small muted"><strong>Endereço:</strong> ${esc(p.address)}</div>` : ""}
                ${p.notes ? `<div class="small muted">${esc(p.notes)}</div>` : ""}
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Salve aqui restaurantes, praias, cafés, mirantes ou referências — depois jogue pro roteiro com 1 clique.</p>`;

    return `
      <div class="panel-header" style="margin-bottom:12px;">
        <select id="trp-place-filter" style="width:170px;">
          <option value="">Todos os status</option>
          <option value="quero_ir" ${trpState.placeFilter === "quero_ir" ? "selected" : ""}>Quero ir</option>
          <option value="no_roteiro" ${trpState.placeFilter === "no_roteiro" ? "selected" : ""}>No roteiro</option>
          <option value="fui" ${trpState.placeFilter === "fui" ? "selected" : ""}>Fui ✓</option>
          <option value="descartado" ${trpState.placeFilter === "descartado" ? "selected" : ""}>Descartado</option>
        </select>
        <button type="button" class="btn-primary" id="trp-open-place-btn">+ Novo Lugar / Link</button>
      </div>
      <div class="stack">${cards}</div>
    `;
  }

  // ==================== ABERTURA DE MODAIS ====================

  function openTripModal(trip = null) {
    document.getElementById("trp-trip-form").reset();
    document.getElementById("trp-edit-id").value = trip ? String(trip.id) : "";
    document.getElementById("trp-modal-title").textContent = trip ? "Editar Viagem" : "Nova Viagem";
    if (trip) {
      document.getElementById("trp-title").value = trip.title || "";
      document.getElementById("trp-destination").value = trip.destination || "";
      document.getElementById("trp-origin").value = trip.origin || "";
      document.getElementById("trp-start").value = trip.start_date || "";
      document.getElementById("trp-end").value = trip.end_date || "";
      document.getElementById("trp-status").value = trip.status || "planejando";
      document.getElementById("trp-companions").value = trip.companions || "";
      document.getElementById("trp-budget").value = trip.budget || "";
      document.getElementById("trp-notes").value = trip.notes || "";
    }
    openM("trp-trip-modal");
    setTimeout(() => document.getElementById("trp-title")?.focus(), 40);
  }

  function openItineraryModal(item = null, defaultDay = 1, fromPlace = null) {
    const t = getSelectedTrip();
    if (!t) return;
    document.getElementById("trp-itinerary-form").reset();
    document.getElementById("ti-edit-id").value = item ? String(item.id) : "";
    document.getElementById("ti-source-place-id").value = fromPlace ? String(fromPlace.id) : "";
    document.getElementById("ti-modal-title").textContent = item ? "Editar Atividade" : fromPlace ? `Enviar "${fromPlace.name}" pro Roteiro` : "Nova Atividade no Roteiro";

    if (item) {
      document.getElementById("ti-day").value = item.day_number || 1;
      document.getElementById("ti-date").value = item.item_date || "";
      document.getElementById("ti-period").value = item.period || "Manhã";
      document.getElementById("ti-time").value = item.start_time || "";
      document.getElementById("ti-title").value = item.title || "";
      document.getElementById("ti-category").value = item.category || "Passeio";
      document.getElementById("ti-location").value = item.location || "";
      document.getElementById("ti-cost").value = item.estimated_cost || "";
      document.getElementById("ti-link").value = item.link || "";
      document.getElementById("ti-notes").value = item.notes || "";
    } else {
      document.getElementById("ti-day").value = defaultDay || 1;
      document.getElementById("ti-date").value = t.start_date ? addDays(t.start_date, Math.max(0, (defaultDay || 1) - 1)) : "";
      if (fromPlace) {
        document.getElementById("ti-title").value = fromPlace.name || "";
        document.getElementById("ti-category").value = fromPlace.category || "Passeio";
        document.getElementById("ti-location").value = fromPlace.address || "";
        document.getElementById("ti-cost").value = fromPlace.estimated_cost || "";
        document.getElementById("ti-link").value = fromPlace.link || "";
        document.getElementById("ti-notes").value = fromPlace.notes || "";
      }
    }
    openM("trp-itinerary-modal");
  }

  function openBookingModal(booking = null) {
    const t = getSelectedTrip();
    if (!t) return;
    document.getElementById("trp-booking-form").reset();
    document.getElementById("tb-edit-id").value = booking ? String(booking.id) : "";
    document.getElementById("tb-modal-title").textContent = booking ? "Editar Reserva" : "Nova Reserva / Transporte";
    document.getElementById("tb-split").value = "1";
    if (booking) {
      document.getElementById("tb-type").value = booking.booking_type || "hospedagem";
      document.getElementById("tb-title").value = booking.title || "";
      document.getElementById("tb-provider").value = booking.provider || "";
      document.getElementById("tb-code").value = booking.booking_code || "";
      document.getElementById("tb-start-date").value = booking.start_date || "";
      document.getElementById("tb-start-time").value = booking.start_time || "";
      document.getElementById("tb-end-date").value = booking.end_date || "";
      document.getElementById("tb-end-time").value = booking.end_time || "";
      document.getElementById("tb-location").value = booking.location || "";
      document.getElementById("tb-cost").value = booking.cost || "";
      document.getElementById("tb-split").value = booking.split_people || 1;
      document.getElementById("tb-status").value = booking.status || "pendente";
      document.getElementById("tb-link").value = booking.link || "";
      document.getElementById("tb-notes").value = booking.notes || "";
    } else if (t.start_date) {
      document.getElementById("tb-start-date").value = t.start_date;
      if (t.end_date) document.getElementById("tb-end-date").value = t.end_date;
    }
    openM("trp-booking-modal");
  }

  function openExpenseModal(exp = null) {
    const t = getSelectedTrip();
    if (!t) return;
    document.getElementById("trp-expense-form").reset();
    document.getElementById("te-edit-id").value = exp ? String(exp.id) : "";
    document.getElementById("te-modal-title").textContent = exp ? "Editar Gasto" : "Novo Gasto da Viagem";
    document.getElementById("te-split").value = "1";
    document.getElementById("te-date").value = t.start_date || todayStr();
    if (exp) {
      document.getElementById("te-title").value = exp.title || "";
      document.getElementById("te-category").value = exp.category || "Alimentação";
      document.getElementById("te-amount").value = exp.amount || "";
      document.getElementById("te-split").value = exp.split_people || 1;
      document.getElementById("te-date").value = exp.expense_date || todayStr();
      document.getElementById("te-status").value = exp.status || "previsto";
      document.getElementById("te-notes").value = exp.notes || "";
    }
    openM("trp-expense-modal");
  }

  function openChecklistModal() {
    if (!getSelectedTrip()) return;
    document.getElementById("trp-checklist-form").reset();
    document.getElementById("tc-qty").value = "1";
    openM("trp-checklist-modal");
  }

  function openPlaceModal(place = null) {
    if (!getSelectedTrip()) return;
    document.getElementById("trp-place-form").reset();
    document.getElementById("tp-edit-id").value = place ? String(place.id) : "";
    document.getElementById("tp-modal-title").textContent = place ? "Editar Lugar / Link" : "Novo Lugar / Link";
    if (place) {
      document.getElementById("tp-name").value = place.name || "";
      document.getElementById("tp-category").value = place.category || "Restaurante";
      document.getElementById("tp-status").value = place.status || "quero_ir";
      document.getElementById("tp-address").value = place.address || "";
      document.getElementById("tp-cost").value = place.estimated_cost || "";
      document.getElementById("tp-link").value = place.link || "";
      document.getElementById("tp-notes").value = place.notes || "";
    }
    openM("trp-place-modal");
  }

  // ==================== EVENTOS ====================

  document.getElementById("trp-open-new-modal")?.addEventListener("click", () => openTripModal(null));
  document.getElementById("trp-search")?.addEventListener("input", renderTripList);
  document.getElementById("trp-filter-status")?.addEventListener("change", renderTripList);

  document.getElementById("ti-day")?.addEventListener("input", (e) => {
    const t = getSelectedTrip();
    const dayNum = Number(e.target.value);
    if (t?.start_date && dayNum >= 1) {
      document.getElementById("ti-date").value = addDays(t.start_date, dayNum - 1);
    }
  });

  document.addEventListener("change", async (e) => {
    if (e.target.id === "trp-day-filter") {
      trpState.dayFilter = e.target.value;
      renderTripDetail();
      return;
    }
    if (e.target.id === "trp-place-filter") {
      trpState.placeFilter = e.target.value;
      renderTripDetail();
      return;
    }
    if (e.target.dataset?.trpChkToggle) {
      const id = e.target.dataset.trpChkToggle;
      try {
        await req(`/api/trips/checklist/${id}`, {
          method: "PATCH",
          body: { is_checked: e.target.checked },
        });
        await loadTrips(trpState.selectedId);
      } catch (err) {
        toast(err.message, "danger");
      }
    }
  });

  document.addEventListener("click", async (e) => {
    const expBtn = e.target.closest("[data-trp-export]");
    if (expBtn) {
      const t = getSelectedTrip();
      if (t) {
        window.location.href = `/api/trips/${t.id}/export?fmt=${expBtn.dataset.trpExport}`;
      }
      return;
    }

    const impInto = e.target.closest("[data-trp-import-into]");
    if (impInto) {
      openImportModal(Number(impInto.dataset.trpImportInto));
      return;
    }

    const selCard = e.target.closest("[data-trp-select]");
    if (selCard) {
      trpState.selectedId = Number(selCard.dataset.trpSelect);
      trpState.dayFilter = "";
      trpState.placeFilter = "";
      renderAll();
      return;
    }

    const subtab = e.target.closest("[data-trp-subtab]");
    if (subtab) {
      trpState.activeTab = subtab.dataset.trpSubtab;
      renderTripDetail();
      return;
    }

    const editTrip = e.target.closest("[data-trp-edit]");
    if (editTrip) {
      const t = trpState.trips.find((x) => String(x.id) === editTrip.dataset.trpEdit);
      if (t) openTripModal(t);
      return;
    }

    const delTrip = e.target.closest("[data-trp-del]");
    if (delTrip) {
      const id = delTrip.dataset.trpDel;
      const ok = window.atlasUI?.confirm
        ? await window.atlasUI.confirm({ title: "Excluir viagem?", message: "Roteiro, reservas, gastos, checklist e lugares desta viagem serão removidos." })
        : confirm("Excluir esta viagem?");
      if (!ok) return;
      try {
        await req(`/api/trips/${id}`, { method: "DELETE" });
        if (String(trpState.selectedId) === id) trpState.selectedId = null;
        await loadTrips();
        toast("Viagem excluída.", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const addItDay = e.target.closest("[data-trp-add-itinerary-day]");
    if (addItDay) {
      openItineraryModal(null, Number(addItDay.dataset.trpAddItineraryDay || 1));
      return;
    }

    const itToggle = e.target.closest("[data-trp-it-toggle]");
    if (itToggle) {
      const nextDone = itToggle.dataset.done !== "1";
      try {
        await req(`/api/trips/itinerary/${itToggle.dataset.trpItToggle}`, {
          method: "PATCH",
          body: { is_done: nextDone },
        });
        await loadTrips(trpState.selectedId);
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const itEdit = e.target.closest("[data-trp-it-edit]");
    if (itEdit) {
      const t = getSelectedTrip();
      const it = t?.itinerary_items.find((x) => String(x.id) === itEdit.dataset.trpItEdit);
      if (it) openItineraryModal(it);
      return;
    }

    const itDel = e.target.closest("[data-trp-it-del]");
    if (itDel) {
      const id = itDel.dataset.trpItDel;
      window.atlasUI.deleteWithUndo({
        label: "Removendo atividade...",
        cardEl: itDel.closest(".item-card"),
        onCommit: async () => {
          await req(`/api/trips/itinerary/${id}`, { method: "DELETE" });
          await loadTrips(trpState.selectedId);
        },
      });
      return;
    }

    if (e.target.closest("#trp-open-booking-btn")) {
      openBookingModal(null);
      return;
    }

    const bkSt = e.target.closest("[data-trp-bk-status]");
    if (bkSt) {
      const order = ["pendente", "pago", "cancelado"];
      const next = order[(order.indexOf(bkSt.dataset.cur) + 1) % order.length];
      try {
        await req(`/api/trips/bookings/${bkSt.dataset.trpBkStatus}`, { method: "PATCH", body: { status: next } });
        await loadTrips(trpState.selectedId);
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const bkEdit = e.target.closest("[data-trp-bk-edit]");
    if (bkEdit) {
      const t = getSelectedTrip();
      const b = t?.bookings.find((x) => String(x.id) === bkEdit.dataset.trpBkEdit);
      if (b) openBookingModal(b);
      return;
    }

    const bkDel = e.target.closest("[data-trp-bk-del]");
    if (bkDel) {
      const id = bkDel.dataset.trpBkDel;
      window.atlasUI.deleteWithUndo({
        label: "Removendo reserva...",
        cardEl: bkDel.closest(".item-card"),
        onCommit: async () => {
          await req(`/api/trips/bookings/${id}`, { method: "DELETE" });
          await loadTrips(trpState.selectedId);
        },
      });
      return;
    }

    if (e.target.closest("#trp-open-expense-btn")) {
      openExpenseModal(null);
      return;
    }

    const expSt = e.target.closest("[data-trp-exp-status]");
    if (expSt) {
      const next = expSt.dataset.cur === "pago" ? "previsto" : "pago";
      try {
        await req(`/api/trips/expenses/${expSt.dataset.trpExpStatus}`, { method: "PATCH", body: { status: next } });
        await loadTrips(trpState.selectedId);
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const expEdit = e.target.closest("[data-trp-exp-edit]");
    if (expEdit) {
      const t = getSelectedTrip();
      const ex = t?.expenses.find((x) => String(x.id) === expEdit.dataset.trpExpEdit);
      if (ex) openExpenseModal(ex);
      return;
    }

    const expDel = e.target.closest("[data-trp-exp-del]");
    if (expDel) {
      const id = expDel.dataset.trpExpDel;
      window.atlasUI.deleteWithUndo({
        label: "Removendo gasto...",
        cardEl: expDel.closest(".item-card"),
        onCommit: async () => {
          await req(`/api/trips/expenses/${id}`, { method: "DELETE" });
          await loadTrips(trpState.selectedId);
        },
      });
      return;
    }

    if (e.target.closest("#trp-open-chk-btn")) {
      openChecklistModal();
      return;
    }

    const seedChk = e.target.closest("[data-trp-seed-chk]");
    if (seedChk) {
      try {
        const res = await req(`/api/trips/${seedChk.dataset.trpSeedChk}/checklist/seed`, { method: "POST" });
        await loadTrips(trpState.selectedId);
        toast(res.added > 0 ? `${res.added} itens essenciais adicionados à mala!` : "Checklist base já carregado.", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const chkDel = e.target.closest("[data-trp-chk-del]");
    if (chkDel) {
      const id = chkDel.dataset.trpChkDel;
      try {
        await req(`/api/trips/checklist/${id}`, { method: "DELETE" });
        await loadTrips(trpState.selectedId);
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    if (e.target.closest("#trp-open-place-btn")) {
      openPlaceModal(null);
      return;
    }

    const plSt = e.target.closest("[data-trp-pl-status]");
    if (plSt) {
      const order = ["quero_ir", "no_roteiro", "fui", "descartado"];
      const next = order[(order.indexOf(plSt.dataset.cur) + 1) % order.length];
      try {
        await req(`/api/trips/places/${plSt.dataset.trpPlStatus}`, { method: "PATCH", body: { status: next } });
        await loadTrips(trpState.selectedId);
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const plToIt = e.target.closest("[data-trp-place-to-itinerary]");
    if (plToIt) {
      const t = getSelectedTrip();
      const pl = t?.places.find((x) => String(x.id) === plToIt.dataset.trpPlaceToItinerary);
      if (pl) openItineraryModal(null, 1, pl);
      return;
    }

    const plEdit = e.target.closest("[data-trp-pl-edit]");
    if (plEdit) {
      const t = getSelectedTrip();
      const pl = t?.places.find((x) => String(x.id) === plEdit.dataset.trpPlEdit);
      if (pl) openPlaceModal(pl);
      return;
    }

    const plDel = e.target.closest("[data-trp-pl-del]");
    if (plDel) {
      const id = plDel.dataset.trpPlDel;
      window.atlasUI.deleteWithUndo({
        label: "Removendo lugar...",
        cardEl: plDel.closest(".item-card"),
        onCommit: async () => {
          await req(`/api/trips/places/${id}`, { method: "DELETE" });
          await loadTrips(trpState.selectedId);
        },
      });
    }
  });

  // ==================== SUBMITS DOS FORMULÁRIOS ====================

  document.getElementById("trp-trip-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("trp-edit-id").value;
    const payload = {
      title: document.getElementById("trp-title").value.trim(),
      destination: document.getElementById("trp-destination").value.trim(),
      origin: document.getElementById("trp-origin").value.trim() || null,
      start_date: document.getElementById("trp-start").value || null,
      end_date: document.getElementById("trp-end").value || null,
      status: document.getElementById("trp-status").value,
      companions: document.getElementById("trp-companions").value.trim() || null,
      budget: Number(document.getElementById("trp-budget").value || 0),
      notes: document.getElementById("trp-notes").value.trim() || null,
    };
    try {
      let saved;
      if (editId) {
        saved = await req(`/api/trips/${editId}`, { method: "PATCH", body: payload });
        toast("Viagem atualizada!", "success");
      } else {
        saved = await req("/api/trips", { method: "POST", body: payload });
        toast("Viagem criada!", "success");
      }
      closeM("trp-trip-modal");
      await loadTrips(saved?.id || trpState.selectedId);
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("trp-itinerary-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = getSelectedTrip();
    if (!t) return;
    const editId = document.getElementById("ti-edit-id").value;
    const sourcePlaceId = document.getElementById("ti-source-place-id").value;
    const payload = {
      day_number: Number(document.getElementById("ti-day").value || 1),
      item_date: document.getElementById("ti-date").value || null,
      period: document.getElementById("ti-period").value,
      start_time: document.getElementById("ti-time").value || null,
      title: document.getElementById("ti-title").value.trim(),
      category: document.getElementById("ti-category").value,
      location: document.getElementById("ti-location").value.trim() || null,
      estimated_cost: Number(document.getElementById("ti-cost").value || 0),
      link: document.getElementById("ti-link").value.trim() || null,
      notes: document.getElementById("ti-notes").value.trim() || null,
    };
    try {
      if (editId) {
        await req(`/api/trips/itinerary/${editId}`, { method: "PATCH", body: payload });
        toast("Atividade atualizada!", "success");
      } else {
        await req(`/api/trips/${t.id}/itinerary`, { method: "POST", body: payload });
        if (sourcePlaceId) {
          await req(`/api/trips/places/${sourcePlaceId}`, { method: "PATCH", body: { status: "no_roteiro" } });
        }
        toast("Atividade adicionada ao roteiro!", "success");
      }
      closeM("trp-itinerary-modal");
      trpState.activeTab = "itinerary";
      await loadTrips(t.id);
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("trp-booking-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = getSelectedTrip();
    if (!t) return;
    const editId = document.getElementById("tb-edit-id").value;
    const payload = {
      booking_type: document.getElementById("tb-type").value,
      title: document.getElementById("tb-title").value.trim(),
      provider: document.getElementById("tb-provider").value.trim() || null,
      booking_code: document.getElementById("tb-code").value.trim() || null,
      start_date: document.getElementById("tb-start-date").value || null,
      start_time: document.getElementById("tb-start-time").value || null,
      end_date: document.getElementById("tb-end-date").value || null,
      end_time: document.getElementById("tb-end-time").value || null,
      location: document.getElementById("tb-location").value.trim() || null,
      cost: Number(document.getElementById("tb-cost").value || 0),
      split_people: Math.max(1, Number(document.getElementById("tb-split").value || 1)),
      status: document.getElementById("tb-status").value,
      link: document.getElementById("tb-link").value.trim() || null,
      notes: document.getElementById("tb-notes").value.trim() || null,
    };
    try {
      if (editId) {
        await req(`/api/trips/bookings/${editId}`, { method: "PATCH", body: payload });
        toast("Reserva atualizada!", "success");
      } else {
        await req(`/api/trips/${t.id}/bookings`, { method: "POST", body: payload });
        toast("Reserva salva!", "success");
      }
      closeM("trp-booking-modal");
      await loadTrips(t.id);
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("trp-expense-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = getSelectedTrip();
    if (!t) return;
    const editId = document.getElementById("te-edit-id").value;
    const payload = {
      title: document.getElementById("te-title").value.trim(),
      category: document.getElementById("te-category").value,
      amount: Number(document.getElementById("te-amount").value),
      split_people: Math.max(1, Number(document.getElementById("te-split").value || 1)),
      expense_date: document.getElementById("te-date").value || todayStr(),
      status: document.getElementById("te-status").value,
      notes: document.getElementById("te-notes").value.trim() || null,
    };
    try {
      if (editId) {
        await req(`/api/trips/expenses/${editId}`, { method: "PATCH", body: payload });
        toast("Gasto atualizado!", "success");
      } else {
        await req(`/api/trips/${t.id}/expenses`, { method: "POST", body: payload });
        toast("Gasto registrado!", "success");
      }
      closeM("trp-expense-modal");
      await loadTrips(t.id);
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("trp-checklist-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = getSelectedTrip();
    if (!t) return;
    const payload = {
      category: document.getElementById("tc-category").value,
      title: document.getElementById("tc-title").value.trim(),
      quantity: Math.max(1, Number(document.getElementById("tc-qty").value || 1)),
      notes: document.getElementById("tc-notes").value.trim() || null,
    };
    try {
      await req(`/api/trips/${t.id}/checklist`, { method: "POST", body: payload });
      closeM("trp-checklist-modal");
      await loadTrips(t.id);
      toast("Item adicionado à mala!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("trp-place-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = getSelectedTrip();
    if (!t) return;
    const editId = document.getElementById("tp-edit-id").value;
    const payload = {
      name: document.getElementById("tp-name").value.trim(),
      category: document.getElementById("tp-category").value,
      status: document.getElementById("tp-status").value,
      address: document.getElementById("tp-address").value.trim() || null,
      estimated_cost: Number(document.getElementById("tp-cost").value || 0),
      link: document.getElementById("tp-link").value.trim() || null,
      notes: document.getElementById("tp-notes").value.trim() || null,
    };
    try {
      if (editId) {
        await req(`/api/trips/places/${editId}`, { method: "PATCH", body: payload });
        toast("Lugar atualizado!", "success");
      } else {
        await req(`/api/trips/${t.id}/places`, { method: "POST", body: payload });
        toast("Lugar salvo!", "success");
      }
      closeM("trp-place-modal");
      await loadTrips(t.id);
    } catch (err) {
      toast(err.message, "danger");
    }
  });

    let tripsLoaded = false;
  mountImportExportUI();
  window.addEventListener("atlas:view-changed", (e) => {
    if (e.detail?.viewId === "trips-view" && !tripsLoaded) {
      tripsLoaded = true;
      loadTrips();
    }
  });
})();
