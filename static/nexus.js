(() => {
  const todayISO = () => new Date().toISOString().slice(0, 10);

  let apiData = {
    state: {
      safeword: "green", mood_domme: "No comando", mood_sub: "Obediente",
      sub_points: 0, sub_rank: "Iniciante", brat_points: 0,
      orgasm_locked: false, shop_locked: false, correction_required: false,
      last_pulse_from: null, last_pulse_at: null,
      contract_text: "", contract_accepted_at: null,
    },
    infractions: [], rules: [], orders: [], protocols: [], rewards: [],
    permissions: [], practices: [], practice_history: [], body_zones: [],
    suggestions: [], scenes: [], sessions: [], toys: [], glossary: [],
  };

  let selectedZoneKey = "pescoco_nuca";
  const ORIGINAL_TITLE = document.title;

  async function api(url, options = {}) {
    const cfg = { ...options };
    if (cfg.body && typeof cfg.body !== "string") {
      cfg.headers = { "Content-Type": "application/json", ...(cfg.headers || {}) };
      cfg.body = JSON.stringify(cfg.body);
    }
    const res = await fetch(url, cfg);
    if (!res.ok) {
      let msg = `Erro ${res.status}`;
      try { const err = await res.json(); msg = err.detail || msg; } catch {}
      alert(msg);
      throw new Error(msg);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  async function loadFromServer() {
    try {
      apiData = await api("/api/nexus/summary?role=domme");
    } catch (err) {
      console.error(err);
    }
    renderAll();
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  const SEV_META = {
    micro: { label: "Nível 1 · Micro-provocação (+1)", cls: "pill-gold", cardCls: "brat-low" },
    stubborn: { label: "Nível 2 · Teimosia (+2)", cls: "pill-gold", cardCls: "brat-low" },
    disobedience: { label: "Nível 3 · Desobediência (+3)", cls: "pill-amber", cardCls: "brat-med" },
    defiance: { label: "Nível 4 · Desafio Aberto (+5)", cls: "pill-crimson", cardCls: "brat-high" },
    severe: { label: "Nível 5 · Quebra Grave (+8)", cls: "pill-crimson", cardCls: "brat-high" },
    // Compatibilidade com registros antigos
    low: { label: "Provocação leve (+1)", cls: "pill-gold", cardCls: "brat-low" },
    medium: { label: "Desobediência (+2)", cls: "pill-amber", cardCls: "brat-med" },
    high: { label: "Teste de limite (+3)", cls: "pill-crimson", cardCls: "brat-high" },
  };
  const STATUS_META = {
    pending: { label: "Pendente", cls: "pill-crimson", next: "in_progress" },
    in_progress: { label: "Em cumprimento", cls: "pill-amber", next: "corrected" },
    corrected: { label: "Corrigida", cls: "pill-green", next: "pending" },
  };
  const RESP_LABEL = { yes: "Sim", maybe: "Talvez", no: "Não" };
  const DIR_LABEL = { receive: "Receber", give: "Fazer", both: "Ambos" };
  const REPLY_LABEL = { pending: "Aguardando", love: "Quero muito", talk: "Vamos conversar", not_yet: "Ainda não" };
  const ZONE_STATUS_LABEL = { green: "Verde", yellow: "Amarelo", red: "Vermelho", unknown: "Não sei" };
  const PERM_META = {
    pending: { label: "Aguardando", cls: "pill-amber" },
    granted: { label: "Concedido", cls: "pill-green" },
    denied: { label: "Negado", cls: "pill-crimson" },
    conditional: { label: "Com condição", cls: "pill-gold" },
  };
  const SW_LABELS = { green: "Verde", yellow: "Amarelo", red: "Vermelho" };

  function getFetishMap() {
    const map = {};
    (apiData.suggestions || []).forEach((f) => { map[f.id] = f; });
    return map;
  }

  // ==================== MODO DISCRETO & PÂNICO ====================

  function setDiscreet(active) {
    const overlay = document.getElementById("discreet-overlay");
    if (!overlay) return;
    overlay.classList.toggle("hidden", !active);
    document.title = active ? "Notas de Reunião — Planejamento Q4" : ORIGINAL_TITLE;
  }

  document.getElementById("discreet-btn")?.addEventListener("click", () => setDiscreet(true));
  document.getElementById("exit-discreet-btn")?.addEventListener("click", () => setDiscreet(false));

  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "d") {
      e.preventDefault();
      setDiscreet(document.getElementById("discreet-overlay")?.classList.contains("hidden"));
    } else if (e.key === "Escape") {
      setDiscreet(false);
    }
  });

  let panicClicks = 0, panicTimer = null;
  const brandTitle = document.querySelector(".brand-title");
  if (brandTitle) {
    brandTitle.style.cursor = "pointer";
    brandTitle.addEventListener("click", () => {
      panicClicks += 1;
      clearTimeout(panicTimer);
      if (panicClicks >= 3) { panicClicks = 0; setDiscreet(true); return; }
      panicTimer = setTimeout(() => { panicClicks = 0; }, 600);
    });
  }

  // ==================== MAPA CORPORAL ====================

  function renderBodyMap() {
    const zoneMap = {};
    apiData.body_zones.forEach((z) => { zoneMap[z.zone_key] = z; });

    document.querySelectorAll(".bz-shape").forEach((el) => {
      const z = zoneMap[el.dataset.zkey];
      el.classList.remove("bz-green", "bz-yellow", "bz-red", "bz-unknown", "selected");
      el.classList.add(`bz-${z?.status || "unknown"}`);
      if (el.dataset.zkey === selectedZoneKey) el.classList.add("selected");
    });

    const dotColor = (s) => (s === "green" ? "var(--green)" : s === "yellow" ? "var(--amber)" : s === "red" ? "var(--red)" : "#6b7280");

    document.getElementById("body-zone-chips").innerHTML = apiData.body_zones.map((z) => `
      <button type="button" class="zone-chip ${z.zone_key === selectedZoneKey ? "active" : ""}" data-select-zkey="${esc(z.zone_key)}">
        <span style="display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px;background:${dotColor(z.status)};"></span>
        ${esc(z.label)}
      </button>
    `).join("");

    const activeZone = zoneMap[selectedZoneKey] || apiData.body_zones[0];
    if (activeZone) {
      selectedZoneKey = activeZone.zone_key;
      document.getElementById("zone-editor-title").textContent = activeZone.label;
      document.getElementById("ze-id").value = String(activeZone.id);
      document.getElementById("ze-status").value = activeZone.status || "unknown";
      document.getElementById("ze-notes").value = activeZone.notes || "";
      document.getElementById("ze-sub-notes-display").textContent =
        activeZone.sub_notes || "Ela ainda não anotou nada sobre esta região.";
    }
  }

  // ==================== SYNC FETISH SELECTORS ====================

  function syncFetishControls() {
    const fetishes = apiData.suggestions || [];

    const filterSel = document.getElementById("prac-filter-fetish");
    if (filterSel) {
      const cur = filterSel.value;
      filterSel.innerHTML = `<option value="">Todos fetiches</option>` +
        fetishes.map((f) => `<option value="${f.id}">${esc(f.title)}</option>`).join("");
      filterSel.value = cur;
    }

    const pracSel = document.getElementById("prac-fetish");
    if (pracSel) {
      const cur = pracSel.value;
      pracSel.innerHTML = `<option value="">Sem fetiche vinculado</option>` +
        fetishes.map((f) => `<option value="${f.id}">${esc(f.title)}</option>`).join("");
      pracSel.value = cur;
    }

    const picker = document.getElementById("sc-fetishes-picker");
    if (picker) {
      const checkedIds = new Set(
        Array.from(picker.querySelectorAll("input:checked")).map((i) => Number(i.value))
      );
      picker.innerHTML = fetishes.length
        ? fetishes.map((f) => {
            const cls = f.sub_reply === "not_yet" ? "fp-warn" : f.sub_reply === "love" ? "fp-love" : "";
            const tag = f.sub_reply === "not_yet" ? " (Ainda não)" : f.sub_reply === "love" ? " ★" : "";
            return `
              <label class="fp-item ${cls}">
                <input type="checkbox" value="${f.id}" ${checkedIds.has(f.id) ? "checked" : ""} />
                <span>${esc(f.title)}${tag}</span>
              </label>`;
          }).join("")
        : `<span class="muted small">Cadastre ou carregue o catálogo de fetiches primeiro.</span>`;
    }
  }

  // ==================== RENDER ====================

  function renderSafeword() {
    const sw = apiData.state?.safeword || "green";
    const label = SW_LABELS[sw] || "Verde";
    document.getElementById("sw-text").textContent = `Semáforo: ${label}`;
    document.getElementById("kpi-sw").textContent = label;
    document.querySelectorAll(".sw-dot").forEach((btn) => btn.classList.toggle("active", btn.dataset.sw === sw));
  }

  function renderDomme() {
    syncFetishControls();
    const fetishMap = getFetishMap();
    const st = apiData.state || {};
    const activeInfractions = apiData.infractions.filter((i) => i.status !== "corrected");
    const bratPoints = st.brat_points ?? activeInfractions.reduce((acc, i) => acc + (i.points || 0), 0);
    const activeOrders = apiData.orders.filter((o) => o.status === "pending");

    // Banner de Travas Ativas
    const lockBanner = document.getElementById("domme-lock-banner");
    if (st.orgasm_locked || st.correction_required) {
      lockBanner.classList.remove("hidden");
      lockBanner.innerHTML = `
        <div>
          <strong>${st.correction_required ? "Sessão de Correção Obrigatória (10+ pts brat)" : "Orgasmo Bloqueado / Denial Ativo (5+ pts brat)"}</strong>
          <div class="muted small">Saldo brat atual: ${bratPoints} pts · Loja de Recompensas travada até baixar de 5 pts.</div>
        </div>
        <button type="button" class="btn btn-primary" data-jump-tab="tab-brat">Cobrar / Abater</button>
      `;
    } else {
      lockBanner.classList.add("hidden");
    }

    document.getElementById("shop-lock-pill")?.classList.toggle("hidden", !st.shop_locked);

    document.getElementById("kpi-brat-pts").textContent = String(bratPoints);
    document.getElementById("kpi-brat-sub").textContent = st.orgasm_locked
      ? `${activeInfractions.length} pendente(s) · Denial ativo`
      : `${activeInfractions.length} infração(ões) pendente(s)`;
    document.getElementById("kpi-rank").textContent = st.sub_rank || "Iniciante";
    document.getElementById("kpi-sub-pts").textContent = `${st.sub_points || 0} ponto(s) acumulados`;
    document.getElementById("kpi-orders").textContent = String(activeOrders.length);
    document.getElementById("kpi-pulse-info").textContent = st.last_pulse_from
      ? `Último pulso: ${st.last_pulse_from === "sub" ? "Ela" : "Você"} (${st.last_pulse_at || ""})` : "Sem pulso recente";
    document.getElementById("mood-domme-input").value = st.mood_domme || "";
    document.getElementById("kpi-mood-sub").textContent = `Mood dela: ${st.mood_sub || "—"}`;

    document.getElementById("contract-text").value = st.contract_text || "";
    document.getElementById("contract-status-pill").textContent = st.contract_accepted_at
      ? `Aceito por ela em ${st.contract_accepted_at}` : "Aguardando aceite dela";

    document.getElementById("overview-brat-list").innerHTML = activeInfractions.length
      ? activeInfractions.slice(0, 4).map((i) => {
          const sev = SEV_META[i.severity] || SEV_META.disobedience;
          return `<div class="item-card ${sev.cardCls}"><div><strong>${esc(i.title)}</strong><div class="muted small">Correção: ${esc(i.consequence)} · Restam ${i.points} pt(s)</div></div><span class="pill ${sev.cls}">${sev.label}</span></div>`;
        }).join("") : `<p class="muted small">Nenhuma infração pendente.</p>`;

    const pendingPerms = apiData.permissions.filter((p) => p.status === "pending");
    document.getElementById("overview-orders-list").innerHTML =
      pendingPerms.map((p) => `
        <div class="item-card">
          <div><span class="pill pill-gold">Pedido de Permissão</span><div style="margin-top:4px;"><strong>${esc(p.request_text)}</strong></div></div>
          <div class="actions-row">
            <button type="button" class="btn btn-primary" data-perm-resp="${p.id}" data-perm-status="granted">Conceder</button>
            <button type="button" class="btn btn-danger" data-perm-resp="${p.id}" data-perm-status="denied">Negar</button>
          </div>
        </div>`).join("") +
      (activeOrders.length
        ? activeOrders.map((o) => `
            <div class="item-card">
              <div><strong>${esc(o.title)}</strong><div class="muted small">${o.deadline ? `Prazo: ${esc(o.deadline)}` : "Sem prazo"} ${o.sub_done ? "· <span style='color:#86efac'>Ela marcou cumprida</span>" : ""}</div></div>
              <button type="button" class="btn btn-ghost" data-order-done="${o.id}">Validar</button>
            </div>`).join("")
        : (!pendingPerms.length ? `<p class="muted small">Nenhuma ordem ou pedido pendente.</p>` : ""));

    const filter = document.getElementById("brat-filter").value;
    const filteredBrat = apiData.infractions.filter((i) => filter === "pending" ? i.status !== "corrected" : filter === "corrected" ? i.status === "corrected" : true);
    document.getElementById("brat-list").innerHTML = filteredBrat.length
      ? filteredBrat.map((i) => {
          const sev = SEV_META[i.severity] || SEV_META.disobedience;
          const stM = STATUS_META[i.status] || STATUS_META.pending;
          return `
            <div class="item-card ${sev.cardCls}">
              <div style="flex:1;">
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                  <span class="pill ${sev.cls}">${sev.label}</span>
                  <span class="pill ${stM.cls}">${stM.label}</span>
                  <span class="pill pill-neutral">Saldo: ${i.points} pt(s)</span>
                  <span class="pill pill-neutral">${i.visible_to_sub ? "Visível p/ ela" : "Oculta"}</span>
                </div>
                <strong>${esc(i.title)}</strong>
                <div class="small" style="margin-top:4px;"><strong>Correção:</strong> ${esc(i.consequence)}</div>
                ${i.private_notes ? `<div class="muted small">Nota privada: ${esc(i.private_notes)}</div>` : ""}
              </div>
              <div class="actions-col">
                <button type="button" class="btn btn-ghost" data-brat-cycle="${i.id}">Status</button>
                <button type="button" class="btn btn-ghost" data-brat-vis="${i.id}">${i.visible_to_sub ? "Ocultar" : "Mostrar"}</button>
                <button type="button" class="btn btn-danger" data-brat-del="${i.id}">Excluir</button>
              </div>
            </div>`;
        }).join("") : `<p class="muted small">Nenhum registro.</p>`;

    document.getElementById("rules-list").innerHTML = apiData.rules.length
      ? apiData.rules.map((r) => `
          <div class="item-card">
            <div style="flex:1;">
              <span class="pill pill-gold">${esc(r.category)}</span>
              ${!r.visible_to_sub ? `<span class="pill pill-neutral">Oculta</span>` : ""}
              <div style="margin-top:4px;"><strong>${esc(r.title)}</strong></div>
            </div>
            <div class="actions-row">
              <button type="button" class="btn btn-ghost" data-rule-edit="${r.id}">Editar</button>
              <button type="button" class="btn btn-ghost" data-rule-vis="${r.id}">${r.visible_to_sub ? "Ocultar" : "Mostrar"}</button>
              <button type="button" class="btn btn-danger" data-rule-del="${r.id}">&times;</button>
            </div>
          </div>`).join("") : `<p class="muted small">Nenhuma regra.</p>`;

    document.getElementById("orders-list").innerHTML = apiData.orders.length
      ? apiData.orders.map((o) => `
          <div class="item-card">
            <div>
              <span class="pill ${o.status === "done" ? "pill-green" : "pill-amber"}">${o.status === "done" ? "Validada" : "Ativa"}</span>
              <span class="pill pill-gold">+${o.points_reward} pts</span>
              <div style="margin-top:4px;"><strong>${esc(o.title)}</strong></div>
              ${o.deadline ? `<div class="muted small">Prazo: ${esc(o.deadline)}</div>` : ""}
            </div>
            <div class="actions-row">
              ${o.status !== "done" ? `<button type="button" class="btn btn-ghost" data-order-done="${o.id}">Validar</button>` : ""}
              ${o.status !== "done" ? `<button type="button" class="btn btn-danger" data-order-fail="${o.id}">Descumpriu</button>` : ""}
              <button type="button" class="btn btn-ghost" data-order-del="${o.id}">&times;</button>
            </div>
          </div>`).join("") : `<p class="muted small">Nenhuma ordem.</p>`;

    document.getElementById("protocols-list").innerHTML = apiData.protocols.length
      ? apiData.protocols.map((pr) => {
          const pct = Math.min(100, Math.round((pr.current_day / Math.max(1, pr.duration_days)) * 100));
          return `
            <div class="item-card">
              <div style="flex:1;">
                <span class="pill ${pr.status === "completed" ? "pill-green" : "pill-crimson"}">${pr.status === "completed" ? "Concluído" : `Dia ${pr.current_day}/${pr.duration_days}`}</span>
                <div style="margin-top:4px;"><strong>${esc(pr.title)}</strong></div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
              </div>
              <div class="actions-row">
                ${pr.status === "active" ? `<button type="button" class="btn btn-ghost" data-proto-step="${pr.id}" data-next-day="${pr.current_day + 1}">+1 Dia</button>` : ""}
                <button type="button" class="btn btn-danger" data-proto-del="${pr.id}">&times;</button>
              </div>
            </div>`;
        }).join("") : `<p class="muted small">Nenhum protocolo.</p>`;

    document.getElementById("rewards-list").innerHTML = apiData.rewards.length
      ? apiData.rewards.map((rw) => `<div class="item-card"><div><strong>${esc(rw.title)}</strong><div class="muted small">${rw.cost_points} pts · Resgatada ${rw.redeemed_count}x</div></div><button type="button" class="btn btn-danger" data-reward-del="${rw.id}">&times;</button></div>`).join("")
      : `<p class="muted small">Nenhuma recompensa.</p>`;

    document.getElementById("permissions-list").innerHTML = apiData.permissions.length
      ? apiData.permissions.map((p) => {
          const pm = PERM_META[p.status] || PERM_META.pending;
          return `
            <div class="item-card">
              <div><span class="pill ${pm.cls}">${pm.label}</span> <span class="muted small">${esc(p.created_at)}</span><div style="margin-top:4px;"><strong>${esc(p.request_text)}</strong></div>${p.condition_text ? `<div class="muted small">Condição: ${esc(p.condition_text)}</div>` : ""}</div>
              ${p.status === "pending" ? `<div class="actions-row"><button type="button" class="btn btn-primary" data-perm-resp="${p.id}" data-perm-status="granted">Conceder</button><button type="button" class="btn btn-ghost" data-perm-resp="${p.id}" data-perm-status="conditional">Condição</button><button type="button" class="btn btn-danger" data-perm-resp="${p.id}" data-perm-status="denied">Negar</button></div>` : ""}
            </div>`;
        }).join("") : `<p class="muted small">Nenhum pedido.</p>`;

    renderBodyMap();

    const pracCat = document.getElementById("prac-filter-cat")?.value || "";
    const pracResp = document.getElementById("prac-filter-resp")?.value || "";
    const pracFetish = document.getElementById("prac-filter-fetish")?.value || "";
    const pracQuery = (document.getElementById("prac-search")?.value || "").trim().toLowerCase();
    const filteredPracs = apiData.practices.filter((p) =>
      (!pracCat || p.category === pracCat) &&
      (!pracResp || p.response === pracResp) &&
      (!pracFetish || String(p.fetish_id || "") === pracFetish) &&
      (!pracQuery || p.name.toLowerCase().includes(pracQuery) || (p.description || "").toLowerCase().includes(pracQuery))
    );
    document.getElementById("practices-list").innerHTML = filteredPracs.length
      ? filteredPracs.map((prc) => {
          const linkedFetish = prc.fetish_id ? fetishMap[prc.fetish_id] : null;
          return `
            <div class="item-card">
              <div>
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                  <span class="pill pill-neutral">${esc(prc.category)}</span>
                  ${linkedFetish ? `<span class="pill pill-purple">${esc(linkedFetish.title)}</span>` : ""}
                  <span class="pill ${prc.response === "yes" ? "pill-green" : prc.response === "maybe" ? "pill-gold" : "pill-crimson"}">${RESP_LABEL[prc.response]}</span>
                  <span class="pill pill-neutral">${DIR_LABEL[prc.direction]} · Nv ${prc.intensity}/5</span>
                  ${!prc.visible_to_sub ? `<span class="pill pill-neutral">Oculta</span>` : ""}
                </div>
                <strong>${esc(prc.name)}</strong>
                ${prc.description ? `<div class="muted small">${esc(prc.description)}</div>` : ""}
              </div>
              <div class="actions-row">
                <button type="button" class="btn btn-ghost" data-prac-edit="${prc.id}">Editar</button>
                <button type="button" class="btn btn-danger" data-prac-del="${prc.id}">&times;</button>
              </div>
            </div>`;
        }).join("") : `<p class="muted small">Nenhuma prática encontrada.</p>`;

    document.getElementById("practice-history-list").innerHTML = apiData.practice_history.length
      ? apiData.practice_history.map((h) => `<div class="item-card"><div><strong>${esc(h.practice_name)}</strong> <span class="muted small">(${h.changed_by === "sub" ? "Ela" : "Você"} · ${esc(h.created_at)})</span><div class="small">${esc(h.change_summary)}</div></div></div>`).join("")
      : `<p class="muted small">Nenhuma alteração registrada.</p>`;

    const suggCat = document.getElementById("sugg-filter-cat")?.value || "";
    const filteredSuggs = apiData.suggestions.filter((s) => !suggCat || s.category === suggCat);
    document.getElementById("suggestions-list").innerHTML = filteredSuggs.length
      ? filteredSuggs.map((s) => {
          const replyCls = s.sub_reply === "love" ? "pill-green" : s.sub_reply === "not_yet" ? "pill-crimson" : "pill-amber";
          return `
            <div class="item-card">
              <div style="flex:1;">
                <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                  <span class="pill pill-gold">${esc(s.category)}</span>
                  <span class="pill ${replyCls}">Ela: ${REPLY_LABEL[s.sub_reply] || s.sub_reply}</span>
                  <span class="pill pill-neutral">${s.visible_to_sub ? "Visível p/ ela" : "Privado"}</span>
                </div>
                <strong>${esc(s.title)}</strong>
                ${s.details ? `<div class="muted small">${esc(s.details)}</div>` : ""}
                ${s.private_notes ? `<div class="muted small">Nota privada: ${esc(s.private_notes)}</div>` : ""}
              </div>
              <div class="actions-col">
                <button type="button" class="btn btn-ghost" data-sugg-edit="${s.id}">Editar</button>
                <button type="button" class="btn btn-ghost" data-sugg-vis="${s.id}">${s.visible_to_sub ? "Ocultar" : "Liberar"}</button>
                <button type="button" class="btn btn-danger" data-sugg-del="${s.id}">&times;</button>
              </div>
            </div>`;
        }).join("") : `<p class="muted small">Nenhum fetiche encontrado.</p>`;

    document.getElementById("scenes-list").innerHTML = apiData.scenes.length
      ? apiData.scenes.map((sc) => {
          const linked = (sc.fetish_ids || []).map((id) => fetishMap[id]).filter(Boolean);
          const blocked = linked.filter((f) => f.sub_reply === "not_yet");
          return `
            <div class="item-card ${blocked.length ? "warn-card" : ""}">
              <div style="flex:1;">
                <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-bottom:4px;">
                  <strong>${esc(sc.title)}</strong>
                  <span class="pill pill-neutral">${sc.visible_to_sub ? "Visível p/ ela" : "Privado"}</span>
                  ${blocked.length ? `<span class="pill pill-crimson">⚠ Contém fetiche "Ainda não"</span>` : ""}
                </div>
                ${linked.length ? `<div style="display:flex; gap:5px; flex-wrap:wrap; margin-bottom:6px;">${linked.map((f) => `<span class="pill ${f.sub_reply === "not_yet" ? "pill-crimson" : "pill-purple"}">${esc(f.title)}</span>`).join("")}</div>` : ""}
                ${sc.prep_notes ? `<div class="muted small">Preparo: ${esc(sc.prep_notes)}</div>` : ""}
                ${sc.warmup_notes ? `<div class="muted small">Aquecimento: ${esc(sc.warmup_notes)}</div>` : ""}
                ${sc.main_notes ? `<div class="muted small">Práticas: ${esc(sc.main_notes)}</div>` : ""}
                ${sc.aftercare_notes ? `<div class="muted small">Aftercare: ${esc(sc.aftercare_notes)}</div>` : ""}
              </div>
              <div class="actions-col">
                <button type="button" class="btn btn-ghost" data-scene-edit="${sc.id}">Editar</button>
                <button type="button" class="btn btn-ghost" data-scene-vis="${sc.id}">${sc.visible_to_sub ? "Ocultar" : "Liberar"}</button>
                <button type="button" class="btn btn-danger" data-scene-del="${sc.id}">&times;</button>
              </div>
            </div>`;
        }).join("") : `<p class="muted small">Nenhum roteiro salvo.</p>`;

    document.getElementById("sessions-list").innerHTML = apiData.sessions.length
      ? apiData.sessions.map((ss) => `
          <div class="item-card ${ss.is_hall_of_fame ? "hof" : ""}">
            <div style="flex:1;">
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                <span class="pill pill-neutral">${esc(ss.session_date)}</span>
                <span class="pill pill-gold">${esc(ss.aftercare_kit)}</span>
                ${ss.is_hall_of_fame ? `<span class="pill pill-crimson">★ Hall da Fama</span>` : ""}
              </div>
              <strong>${esc(ss.title)}</strong>
              <div class="muted small">Pré: Energia ${ss.pre_energy}/5 ${ss.pre_mood ? `· ${esc(ss.pre_mood)}` : ""} ${ss.pre_need ? `· ${esc(ss.pre_need)}` : ""}</div>
              ${ss.post_worked ? `<div class="small" style="margin-top:3px;"><strong>Funcionou:</strong> ${esc(ss.post_worked)}</div>` : ""}
              ${ss.post_adjust ? `<div class="muted small"><strong>Ajustar:</strong> ${esc(ss.post_adjust)}</div>` : ""}
              ${ss.subdrop_24h ? `<div class="small" style="color:#fcd34d;"><strong>Subdrop 24h:</strong> ${esc(ss.subdrop_24h)}</div>` : ""}
              ${ss.subdrop_48h ? `<div class="small" style="color:#fcd34d;"><strong>Subdrop 48h:</strong> ${esc(ss.subdrop_48h)}</div>` : ""}
            </div>
            <div class="actions-col">
              <button type="button" class="btn btn-ghost" data-ss-subdrop="${ss.id}" data-sd-type="24h">Subdrop 24h</button>
              <button type="button" class="btn btn-ghost" data-ss-subdrop="${ss.id}" data-sd-type="48h">Subdrop 48h</button>
              <button type="button" class="btn btn-danger" data-ss-del="${ss.id}">&times;</button>
            </div>
          </div>`).join("") : `<p class="muted small">Nenhuma sessão registrada.</p>`;

    document.getElementById("toys-list").innerHTML = apiData.toys.length
      ? apiData.toys.map((t) => `
          <div class="item-card">
            <div>
              <span class="pill ${t.status === "owned" ? "pill-green" : "pill-gold"}">${t.status === "owned" ? "No Toy Box" : "Wishlist"}</span>
              <span class="pill pill-neutral">${esc(t.category)}</span>
              <strong style="margin-left:6px;">${esc(t.name)}</strong>
              ${t.link ? `<a href="${esc(t.link)}" target="_blank" rel="noopener" class="btn-ghost" style="margin-left:6px;text-decoration:none;">Link ↗</a>` : ""}
              <div class="muted small" style="margin-top:3px;">${[t.material, t.care_notes].filter(Boolean).map(esc).join(" · ")}</div>
            </div>
            <div class="actions-row">
              <button type="button" class="btn btn-ghost" data-toy-toggle="${t.id}" data-next="${t.status === "owned" ? "wishlist" : "owned"}">${t.status === "owned" ? "Mover p/ Wishlist" : "Comprado ✓"}</button>
              <button type="button" class="btn btn-danger" data-toy-del="${t.id}">&times;</button>
            </div>
          </div>`).join("") : `<p class="muted small">Nenhum acessório cadastrado.</p>`;

    const glCat = document.getElementById("gl-filter-cat")?.value || "";
    const glQuery = (document.getElementById("gl-search")?.value || "").trim().toLowerCase();
    const filteredGloss = (apiData.glossary || []).filter((g) =>
      (!glCat || g.category === glCat) &&
      (!glQuery || g.term.toLowerCase().includes(glQuery) || g.definition.toLowerCase().includes(glQuery))
    );
    document.getElementById("glossary-list").innerHTML = filteredGloss.length
      ? filteredGloss.map((g) => `
          <div class="item-card">
            <div style="flex:1;">
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:4px;">
                <span class="pill pill-gold">${esc(g.category)}</span>
                <span class="pill pill-neutral">${g.visible_to_sub ? "Visível p/ ela" : "Oculto"}</span>
              </div>
              <strong>${esc(g.term)}</strong>
              <div class="small" style="margin-top:4px;">${esc(g.definition)}</div>
              ${g.example ? `<div class="muted small" style="margin-top:3px;"><em>${esc(g.example)}</em></div>` : ""}
            </div>
            <div class="actions-col">
              <button type="button" class="btn btn-ghost" data-gl-edit="${g.id}">Editar</button>
              <button type="button" class="btn btn-ghost" data-gl-vis="${g.id}">${g.visible_to_sub ? "Ocultar" : "Mostrar"}</button>
              <button type="button" class="btn btn-danger" data-gl-del="${g.id}">&times;</button>
            </div>
          </div>`).join("")
      : `<p class="muted small">Nenhum termo encontrado.</p>`;
  }

  function renderSubPreview() {
    const fetishMap = getFetishMap();
    const st = apiData.state || {};
    const activeOrders = apiData.orders.filter((o) => o.visible_to_sub && o.status === "pending");
    const visibleBrat = apiData.infractions.filter((i) => i.visible_to_sub && i.status !== "corrected");
    const visibleSuggs = apiData.suggestions.filter((s) => s.visible_to_sub);
    const visiblePracs = apiData.practices.filter((p) => p.visible_to_sub);
    const visibleGloss = (apiData.glossary || []).filter((g) => g.visible_to_sub);
    const bratPts = st.brat_points || 0;

    const subLock = document.getElementById("sub-lock-banner");
    if (st.orgasm_locked || st.correction_required) {
      subLock.classList.remove("hidden");
      subLock.innerHTML = `
        <div>
          <strong>${st.correction_required ? "Sessão de Correção Pendente" : "Orgasmo Bloqueado (Denial Ativo)"}</strong>
          <div class="muted small">Você está com ${bratPts} pts brat em aberto. Cumpra suas correções para liberar a loja e o orgasmo.</div>
        </div>
      `;
    } else {
      subLock.classList.add("hidden");
    }

    document.getElementById("mood-sub-input").value = st.mood_sub || "";
    document.getElementById("sub-kpi-pts").textContent = `${st.sub_points || 0} pts`;
    document.getElementById("sub-kpi-rank").textContent = st.sub_rank || "Iniciante";
    document.getElementById("sub-kpi-brat").textContent = `${bratPts} pts`;
    document.getElementById("sub-kpi-brat-status").textContent = st.correction_required
      ? "Correção obrigatória"
      : st.orgasm_locked ? "Orgasmo bloqueado" : "Sem restrições";

    document.getElementById("sub-contract-body").textContent = st.contract_text || "Nenhum contrato definido ainda.";
    document.getElementById("sub-contract-status").textContent = st.contract_accepted_at ? `Aceito em ${st.contract_accepted_at}` : "Pendente de aceite";

    document.getElementById("sub-perms-list").innerHTML = apiData.permissions.length
      ? apiData.permissions.slice(0, 5).map((p) => {
          const pm = PERM_META[p.status] || PERM_META.pending;
          return `<div class="item-card"><div><strong>${esc(p.request_text)}</strong>${p.condition_text ? `<div class="muted small">Condição: ${esc(p.condition_text)}</div>` : ""}</div><span class="pill ${pm.cls}">${pm.label}</span></div>`;
        }).join("") : `<p class="muted small">Nenhum pedido.</p>`;

    document.getElementById("sub-orders-list").innerHTML = activeOrders.length
      ? activeOrders.map((o) => `<div class="item-card"><div><strong>${esc(o.title)}</strong><div class="muted small">+${o.points_reward} pts</div></div><button type="button" class="btn ${o.sub_done ? "btn-ghost" : "btn-primary"}" data-sub-toggle-order="${o.id}">${o.sub_done ? "Aguardando ✓" : "Marcar cumprida"}</button></div>`).join("")
      : `<p class="muted small">Nenhuma ordem.</p>`;

    document.getElementById("sub-brat-list").innerHTML = visibleBrat.length
      ? visibleBrat.map((i) => `<div class="item-card ${(SEV_META[i.severity] || SEV_META.disobedience).cardCls}"><div><strong>${esc(i.title)}</strong><div class="small">Correção: ${esc(i.consequence)} · ${i.points} pt(s)</div></div><span class="pill pill-amber">${i.status === "in_progress" ? "Em cumprimento" : "Pendente"}</span></div>`).join("")
      : `<p class="muted small">Nenhuma correção pendente.</p>`;

    const zonePillCls = (s) => (s === "green" ? "pill-green" : s === "yellow" ? "pill-amber" : s === "red" ? "pill-crimson" : "pill-neutral");
    document.getElementById("sub-zones-list").innerHTML = apiData.body_zones.map((z) => `
      <div class="item-card">
        <div style="flex:1;">
          <span class="pill ${zonePillCls(z.status)}">${ZONE_STATUS_LABEL[z.status] || "Não sei"}</span>
          <strong style="margin-left:6px;">${esc(z.label)}</strong>
          ${z.notes ? `<div class="muted small" style="margin-top:3px;">Dominante: ${esc(z.notes)}</div>` : ""}
          <div style="display:flex; gap:6px; margin-top:6px;">
            <input type="text" data-sub-znotes="${z.id}" value="${esc(z.sub_notes || "")}" placeholder="Sua anotação sobre esta região..." />
            <button type="button" class="btn btn-ghost" data-sub-zsave="${z.id}">Salvar</button>
          </div>
        </div>
      </div>`).join("");

    document.getElementById("sub-suggestions-list").innerHTML = visibleSuggs.length
      ? visibleSuggs.map((s) => `
          <div class="item-card">
            <div>
              <strong>${esc(s.title)}</strong> <span class="pill pill-gold">${esc(s.category)}</span>
              ${s.details ? `<div class="muted small">${esc(s.details)}</div>` : ""}
              <div class="muted small">Sua resposta: <strong>${REPLY_LABEL[s.sub_reply] || s.sub_reply}</strong></div>
            </div>
            <div class="actions-row">
              <button type="button" class="btn btn-primary" data-sub-sugg="${s.id}" data-reply="love">Quero muito</button>
              <button type="button" class="btn btn-ghost" data-sub-sugg="${s.id}" data-reply="talk">Conversar</button>
              <button type="button" class="btn btn-danger" data-sub-sugg="${s.id}" data-reply="not_yet">Ainda não</button>
            </div>
          </div>`).join("") : `<p class="muted small">Nenhum item liberado.</p>`;

    document.getElementById("sub-practices-list").innerHTML = visiblePracs.length
      ? visiblePracs.map((prc) => {
          const lf = prc.fetish_id ? fetishMap[prc.fetish_id] : null;
          return `
            <div class="item-card">
              <div>
                <strong>${esc(prc.name)}</strong>
                <span class="pill pill-neutral">${esc(prc.category)}</span>
                ${lf ? `<span class="pill pill-purple">${esc(lf.title)}</span>` : ""}
                ${prc.description ? `<div class="muted small">${esc(prc.description)}</div>` : ""}
                <div class="muted small">Atual: <strong>${RESP_LABEL[prc.response]}</strong> · ${DIR_LABEL[prc.direction]} · Nv ${prc.intensity}/5</div>
              </div>
              <div class="actions-row">
                <button type="button" class="btn btn-ghost" data-sub-prac="${prc.id}" data-resp="yes">Sim</button>
                <button type="button" class="btn btn-ghost" data-sub-prac="${prc.id}" data-resp="maybe">Talvez</button>
                <button type="button" class="btn btn-danger" data-sub-prac="${prc.id}" data-resp="no">Não</button>
              </div>
            </div>`;
        }).join("") : `<p class="muted small">Nenhuma prática liberada.</p>`;

    document.getElementById("sub-glossary-list").innerHTML = visibleGloss.length
      ? visibleGloss.map((g) => `
          <div class="item-card">
            <div>
              <span class="pill pill-gold">${esc(g.category)}</span>
              <strong style="margin-left:6px;">${esc(g.term)}</strong>
              <div class="small" style="margin-top:4px;">${esc(g.definition)}</div>
              ${g.example ? `<div class="muted small" style="margin-top:3px;"><em>${esc(g.example)}</em></div>` : ""}
            </div>
          </div>`).join("")
      : `<p class="muted small">Nenhum termo liberado ainda.</p>`;
  }

  function renderAll() {
    renderSafeword();
    renderDomme();
    renderSubPreview();
  }

  // ==================== RESETS & EVENTOS ====================

  function resetRuleForm() {
    document.getElementById("rule-form")?.reset();
    document.getElementById("rule-edit-id").value = "";
    document.getElementById("rule-form-title").textContent = "Regras Permanentes";
    document.getElementById("rule-submit-btn").textContent = "Adicionar Regra";
    document.getElementById("rule-cancel-edit").classList.add("hidden");
  }

  function resetPracticeForm() {
    document.getElementById("check-form")?.reset();
    document.getElementById("prac-edit-id").value = "";
    document.getElementById("prac-fetish").value = "";
    document.getElementById("prac-form-title").textContent = "Checklist de Práticas";
    document.getElementById("prac-submit-btn").textContent = "Adicionar Prática";
    document.getElementById("prac-cancel-edit").classList.add("hidden");
    document.getElementById("prac-visible").checked = true;
  }

  function resetSuggForm() {
    document.getElementById("sugg-form")?.reset();
    document.getElementById("sugg-edit-id").value = "";
    document.getElementById("sugg-form-title").textContent = "Fetiches";
    document.getElementById("sugg-submit-btn").textContent = "Salvar Fetiche";
    document.getElementById("sugg-cancel-edit").classList.add("hidden");
    document.getElementById("sugg-visible").checked = true;
  }

  function resetSceneForm() {
    document.getElementById("scene-form")?.reset();
    document.getElementById("sc-edit-id").value = "";
    document.getElementById("scene-form-title").textContent = "Roteiros de Cena & Surpresa";
    document.getElementById("sc-submit-btn").textContent = "Salvar Roteiro";
    document.getElementById("sc-cancel-edit").classList.add("hidden");
    document.querySelectorAll("#sc-fetishes-picker input").forEach((cb) => { cb.checked = false; });
  }

  function resetGlossaryForm() {
    document.getElementById("glossary-form")?.reset();
    document.getElementById("gl-edit-id").value = "";
    document.getElementById("gloss-form-title").textContent = "Novo Termo";
    document.getElementById("gl-submit-btn").textContent = "Salvar Termo";
    document.getElementById("gl-cancel-edit").classList.add("hidden");
    document.getElementById("gl-visible").checked = true;
  }

  document.getElementById("rule-cancel-edit")?.addEventListener("click", resetRuleForm);
  document.getElementById("prac-cancel-edit")?.addEventListener("click", resetPracticeForm);
  document.getElementById("sugg-cancel-edit")?.addEventListener("click", resetSuggForm);
  document.getElementById("sc-cancel-edit")?.addEventListener("click", resetSceneForm);
  document.getElementById("gl-cancel-edit")?.addEventListener("click", resetGlossaryForm);

  document.getElementById("prac-filter-cat")?.addEventListener("change", renderDomme);
  document.getElementById("prac-filter-resp")?.addEventListener("change", renderDomme);
  document.getElementById("prac-filter-fetish")?.addEventListener("change", renderDomme);
  document.getElementById("prac-search")?.addEventListener("input", renderDomme);
  document.getElementById("sugg-filter-cat")?.addEventListener("change", renderDomme);
  document.getElementById("gl-filter-cat")?.addEventListener("change", renderDomme);
  document.getElementById("gl-search")?.addEventListener("input", renderDomme);

  function setMode(mode) {
    document.getElementById("domme-view").classList.toggle("hidden", mode !== "domme");
    document.getElementById("sub-view").classList.toggle("hidden", mode !== "sub");
    document.getElementById("mode-domme-btn").className = `mode-btn ${mode === "domme" ? "active" : ""}`;
    document.getElementById("mode-sub-btn").className = `mode-btn ${mode === "sub" ? "active-sub" : ""}`;
  }
  document.getElementById("mode-domme-btn").addEventListener("click", () => setMode("domme"));
  document.getElementById("mode-sub-btn").addEventListener("click", () => setMode("sub"));

  function openTab(tabId) {
    document.querySelectorAll("#domme-tabs .nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tabId));
    document.querySelectorAll("#domme-view .tab-panel").forEach((p) => p.classList.toggle("hidden", p.id !== tabId));
  }
  document.getElementById("domme-tabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");
    if (btn) openTab(btn.dataset.tab);
  });

  document.querySelectorAll(".sw-dot").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await api("/api/nexus/state", { method: "PATCH", body: { safeword: btn.dataset.sw } });
      await loadFromServer();
    });
  });

  document.getElementById("save-mood-domme-btn")?.addEventListener("click", async () => {
    await api("/api/nexus/state", { method: "PATCH", body: { mood_domme: document.getElementById("mood-domme-input").value.trim() || "No comando" } });
    await loadFromServer();
  });

  document.getElementById("save-mood-sub-btn")?.addEventListener("click", async () => {
    await api("/api/nexus/state", { method: "PATCH", body: { mood_sub: document.getElementById("mood-sub-input").value.trim() || "Obediente" } });
    await loadFromServer();
  });

  document.getElementById("pulse-domme-btn")?.addEventListener("click", async () => {
    await api("/api/nexus/state", { method: "PATCH", body: { pulse_from: "domme" } });
    await loadFromServer();
  });

  document.getElementById("seed-catalog-btn")?.addEventListener("click", async () => {
    const res = await api("/api/nexus/seed", { method: "POST" });
    const total = Object.values(res.added || {}).reduce((a, b) => a + b, 0);
    await loadFromServer();
    alert(total > 0 ? `Catálogo carregado! ${total} novos itens adicionados.` : "Todos os itens do catálogo base já estão carregados.");
  });

  document.getElementById("clear-data-btn")?.addEventListener("click", async () => {
    const choice = prompt(
      "O que você quer limpar?\n\n" +
      "- body_zones (resetar mapa corporal para 'Não sei')\n" +
      "- practices (limpar práticas)\n" +
      "- rules (limpar regras)\n" +
      "- suggestions (limpar fetiches)\n" +
      "- scenes (limpar roteiros de cena)\n" +
      "- toys (limpar toy box)\n" +
      "- dynamics (limpar protocolos e loja)\n" +
      "- glossary (limpar dicionário)\n" +
      "- all (limpar tudo acima)"
    );
    if (!choice) return;
    const scope = choice.trim().toLowerCase();
    const valid = ["all", "practices", "rules", "suggestions", "scenes", "toys", "dynamics", "body_zones", "glossary"];
    if (!valid.includes(scope)) return alert("Opção inválida.");
    if (!confirm(`Confirmar limpeza de: ${scope}?`)) return;
    await api("/api/nexus/clear", { method: "POST", body: { scope } });
    await loadFromServer();
  });

  document.getElementById("pulse-sub-btn")?.addEventListener("click", async () => {
    await api("/api/nexus/state", { method: "PATCH", body: { pulse_from: "sub" } });
    await loadFromServer();
  });

  document.getElementById("contract-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/nexus/state", { method: "PATCH", body: { contract_text: document.getElementById("contract-text").value } });
    await loadFromServer();
  });

  document.getElementById("sub-accept-contract-btn").addEventListener("click", async () => {
    await api("/api/nexus/state", { method: "PATCH", body: { accept_contract: true } });
    await loadFromServer();
  });

  document.getElementById("brat-date").value = todayISO();
  document.getElementById("ss-date").value = todayISO();

  document.getElementById("zone-editor-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const zId = document.getElementById("ze-id").value;
    if (!zId) return;
    await api(`/api/nexus/body-zones/${zId}`, {
      method: "PATCH",
      body: { status: document.getElementById("ze-status").value, notes: document.getElementById("ze-notes").value.trim() || null },
    });
    await loadFromServer();
  });

  document.getElementById("ze-clear-btn")?.addEventListener("click", async () => {
    const zId = document.getElementById("ze-id").value;
    if (!zId) return;
    await api(`/api/nexus/body-zones/${zId}`, { method: "PATCH", body: { status: "unknown", notes: null } });
    await loadFromServer();
  });

  document.getElementById("brat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/nexus/infractions", {
      method: "POST",
      body: {
        title: document.getElementById("brat-title").value.trim(),
        severity: document.getElementById("brat-severity").value,
        infraction_date: document.getElementById("brat-date").value || todayISO(),
        consequence: document.getElementById("brat-consequence").value.trim(),
        private_notes: document.getElementById("brat-notes").value.trim() || null,
        visible_to_sub: document.getElementById("brat-visible").checked,
      },
    });
    e.target.reset();
    document.getElementById("brat-date").value = todayISO();
    document.getElementById("brat-visible").checked = true;
    await loadFromServer();
  });

  document.getElementById("brat-filter").addEventListener("change", renderDomme);

  document.getElementById("rule-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("rule-edit-id").value;
    const payload = {
      title: document.getElementById("rule-title").value.trim(),
      category: document.getElementById("rule-category").value,
    };
    if (editId) {
      await api(`/api/nexus/rules/${editId}`, { method: "PATCH", body: payload });
    } else {
      await api("/api/nexus/rules", { method: "POST", body: { ...payload, visible_to_sub: true } });
    }
    resetRuleForm();
    await loadFromServer();
  });

  document.getElementById("order-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/nexus/orders", { method: "POST", body: { title: document.getElementById("order-title").value.trim(), deadline: document.getElementById("order-deadline").value.trim() || null, points_reward: Number(document.getElementById("order-points").value || 10), visible_to_sub: true } });
    e.target.reset();
    document.getElementById("order-points").value = "10";
    await loadFromServer();
  });

  document.getElementById("proto-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/nexus/protocols", { method: "POST", body: { title: document.getElementById("proto-title").value.trim(), duration_days: Number(document.getElementById("proto-days").value), visible_to_sub: true } });
    e.target.reset();
    await loadFromServer();
  });

  document.getElementById("reward-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/nexus/rewards", { method: "POST", body: { title: document.getElementById("reward-title").value.trim(), cost_points: Number(document.getElementById("reward-cost").value), visible_to_sub: true } });
    e.target.reset();
    document.getElementById("reward-cost").value = "30";
    await loadFromServer();
  });

  document.getElementById("perm-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/nexus/permissions", { method: "POST", body: { request_text: document.getElementById("perm-input").value.trim() } });
    e.target.reset();
    await loadFromServer();
  });

  document.getElementById("check-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("prac-edit-id").value;
    const fVal = document.getElementById("prac-fetish").value;
    const payload = {
      name: document.getElementById("prac-name").value.trim(),
      category: document.getElementById("prac-category").value,
      description: document.getElementById("prac-desc").value.trim() || null,
      response: document.getElementById("prac-response").value,
      direction: document.getElementById("prac-direction").value,
      intensity: Number(document.getElementById("prac-intensity").value),
      fetish_id: fVal ? Number(fVal) : null,
      visible_to_sub: document.getElementById("prac-visible").checked,
    };
    if (editId) {
      await api(`/api/nexus/practices/${editId}`, { method: "PATCH", body: { ...payload, changed_by: "domme" } });
    } else {
      await api("/api/nexus/practices", { method: "POST", body: payload });
    }
    resetPracticeForm();
    await loadFromServer();
  });

  document.getElementById("sugg-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("sugg-edit-id").value;
    const payload = {
      title: document.getElementById("sugg-title").value.trim(),
      category: document.getElementById("sugg-cat").value,
      details: document.getElementById("sugg-details").value.trim() || null,
      private_notes: document.getElementById("sugg-private").value.trim() || null,
      visible_to_sub: document.getElementById("sugg-visible").checked,
    };
    if (editId) {
      await api(`/api/nexus/suggestions/${editId}`, { method: "PATCH", body: payload });
    } else {
      await api("/api/nexus/suggestions", { method: "POST", body: payload });
    }
    resetSuggForm();
    await loadFromServer();
  });

  document.getElementById("scene-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("sc-edit-id").value;
    const selectedFetishes = Array.from(document.querySelectorAll("#sc-fetishes-picker input:checked")).map((cb) => Number(cb.value));
    const payload = {
      title: document.getElementById("sc-title").value.trim(),
      prep_notes: document.getElementById("sc-prep").value.trim() || null,
      warmup_notes: document.getElementById("sc-warmup").value.trim() || null,
      main_notes: document.getElementById("sc-main").value.trim() || null,
      aftercare_notes: document.getElementById("sc-after").value.trim() || null,
      fetish_ids: selectedFetishes,
    };
    if (editId) {
      await api(`/api/nexus/scenes/${editId}`, { method: "PATCH", body: payload });
    } else {
      await api("/api/nexus/scenes", { method: "POST", body: { ...payload, visible_to_sub: false } });
    }
    resetSceneForm();
    await loadFromServer();
  });

  document.getElementById("surprise-scene-btn").addEventListener("click", async () => {
    const res = await api("/api/nexus/scenes/surprise", { method: "POST" });
    const box = document.getElementById("surprise-scene-box");
    box.classList.remove("hidden");
    box.innerHTML = `<div style="margin-bottom:6px;"><span class="pill pill-gold">${esc(res.title)}</span></div>` +
      res.items.map((it) => `<div class="small">• <strong>${esc(it.name)}</strong> (${esc(it.category)} · ${RESP_LABEL[it.response]} · Nv ${it.intensity}/5)</div>`).join("");
  });

  document.getElementById("session-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/nexus/sessions", {
      method: "POST",
      body: {
        session_date: document.getElementById("ss-date").value || todayISO(),
        title: document.getElementById("ss-title").value.trim(),
        pre_energy: Number(document.getElementById("ss-energy").value || 4),
        pre_mood: document.getElementById("ss-mood").value.trim() || null,
        pre_sensitivity: document.getElementById("ss-sens").value.trim() || null,
        pre_need: document.getElementById("ss-need").value.trim() || null,
        aftercare_kit: document.getElementById("ss-kit").value,
        post_worked: document.getElementById("ss-worked").value.trim() || null,
        post_adjust: document.getElementById("ss-adjust").value.trim() || null,
        private_notes: document.getElementById("ss-private").value.trim() || null,
        is_hall_of_fame: document.getElementById("ss-hof").checked,
        visible_to_sub: document.getElementById("ss-visible").checked,
      },
    });
    e.target.reset();
    document.getElementById("ss-date").value = todayISO();
    document.getElementById("ss-energy").value = "4";
    document.getElementById("ss-visible").checked = true;
    await loadFromServer();
  });

  document.getElementById("toy-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/api/nexus/toys", {
      method: "POST",
      body: {
        name: document.getElementById("toy-name").value.trim(),
        category: document.getElementById("toy-cat").value.trim() || "Acessório",
        status: document.getElementById("toy-status").value,
        material: document.getElementById("toy-mat").value.trim() || null,
        care_notes: document.getElementById("toy-care").value.trim() || null,
        link: document.getElementById("toy-link").value.trim() || null,
        visible_to_sub: true,
      },
    });
    e.target.reset();
    document.getElementById("toy-cat").value = "Acessório";
    await loadFromServer();
  });

  document.getElementById("glossary-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("gl-edit-id").value;
    const payload = {
      term: document.getElementById("gl-term").value.trim(),
      category: document.getElementById("gl-cat").value,
      definition: document.getElementById("gl-def").value.trim(),
      example: document.getElementById("gl-ex").value.trim() || null,
      visible_to_sub: document.getElementById("gl-visible").checked,
    };
    if (editId) {
      await api(`/api/nexus/glossary/${editId}`, { method: "PATCH", body: payload });
    } else {
      await api("/api/nexus/glossary", { method: "POST", body: payload });
    }
    resetGlossaryForm();
    await loadFromServer();
  });

  document.addEventListener("click", async (e) => {
    const bratPay = e.target.closest("[data-brat-pay]");
    if (bratPay) {
      await api("/api/nexus/brat/pay", { method: "POST", body: { points: Number(bratPay.dataset.bratPay) } });
      return loadFromServer();
    }

    const ptsBtn = e.target.closest("[data-pts-delta]");
    if (ptsBtn) {
      await api("/api/nexus/state", { method: "PATCH", body: { points_delta: Number(ptsBtn.dataset.ptsDelta) } });
      return loadFromServer();
    }

    const bz = e.target.closest(".bz-shape");
    if (bz) { selectedZoneKey = bz.dataset.zkey; return renderBodyMap(); }

    const zchip = e.target.closest("[data-select-zkey]");
    if (zchip) { selectedZoneKey = zchip.dataset.selectZkey; return renderBodyMap(); }

    const subZSave = e.target.closest("[data-sub-zsave]");
    if (subZSave) {
      const zId = subZSave.dataset.subZsave;
      const val = document.querySelector(`[data-sub-znotes="${zId}"]`)?.value.trim() || null;
      await api(`/api/nexus/body-zones/${zId}`, { method: "PATCH", body: { sub_notes: val } });
      return loadFromServer();
    }

    const jump = e.target.closest("[data-jump-tab]");
    if (jump) return openTab(jump.dataset.jumpTab);

    const ruleEdit = e.target.closest("[data-rule-edit]");
    if (ruleEdit) {
      const r = apiData.rules.find((x) => String(x.id) === ruleEdit.dataset.ruleEdit);
      if (r) {
        document.getElementById("rule-edit-id").value = String(r.id);
        document.getElementById("rule-title").value = r.title;
        document.getElementById("rule-category").value = r.category;
        document.getElementById("rule-form-title").textContent = "Editando Regra";
        document.getElementById("rule-submit-btn").textContent = "Salvar Alterações";
        document.getElementById("rule-cancel-edit").classList.remove("hidden");
        document.getElementById("rule-title").focus();
      }
      return;
    }

    const editPrac = e.target.closest("[data-prac-edit]");
    if (editPrac) {
      const prc = apiData.practices.find((x) => String(x.id) === editPrac.dataset.pracEdit);
      if (prc) {
        document.getElementById("prac-edit-id").value = String(prc.id);
        document.getElementById("prac-name").value = prc.name;
        document.getElementById("prac-category").value = prc.category;
        document.getElementById("prac-fetish").value = prc.fetish_id ? String(prc.fetish_id) : "";
        document.getElementById("prac-desc").value = prc.description || "";
        document.getElementById("prac-response").value = prc.response;
        document.getElementById("prac-direction").value = prc.direction;
        document.getElementById("prac-intensity").value = String(prc.intensity);
        document.getElementById("prac-visible").checked = Boolean(prc.visible_to_sub);
        document.getElementById("prac-form-title").textContent = `Editando: ${prc.name}`;
        document.getElementById("prac-submit-btn").textContent = "Salvar Alterações";
        document.getElementById("prac-cancel-edit").classList.remove("hidden");
        document.getElementById("prac-name").focus();
      }
      return;
    }

    const suggEdit = e.target.closest("[data-sugg-edit]");
    if (suggEdit) {
      const s = apiData.suggestions.find((x) => String(x.id) === suggEdit.dataset.suggEdit);
      if (s) {
        document.getElementById("sugg-edit-id").value = String(s.id);
        document.getElementById("sugg-title").value = s.title;
        document.getElementById("sugg-cat").value = s.category;
        document.getElementById("sugg-details").value = s.details || "";
        document.getElementById("sugg-private").value = s.private_notes || "";
        document.getElementById("sugg-visible").checked = Boolean(s.visible_to_sub);
        document.getElementById("sugg-form-title").textContent = `Editando: ${s.title}`;
        document.getElementById("sugg-submit-btn").textContent = "Salvar Alterações";
        document.getElementById("sugg-cancel-edit").classList.remove("hidden");
        document.getElementById("sugg-title").focus();
      }
      return;
    }

    const sceneEdit = e.target.closest("[data-scene-edit]");
    if (sceneEdit) {
      const sc = apiData.scenes.find((x) => String(x.id) === sceneEdit.dataset.sceneEdit);
      if (sc) {
        document.getElementById("sc-edit-id").value = String(sc.id);
        document.getElementById("sc-title").value = sc.title;
        document.getElementById("sc-prep").value = sc.prep_notes || "";
        document.getElementById("sc-warmup").value = sc.warmup_notes || "";
        document.getElementById("sc-main").value = sc.main_notes || "";
        document.getElementById("sc-after").value = sc.aftercare_notes || "";
        const fSet = new Set(sc.fetish_ids || []);
        document.querySelectorAll("#sc-fetishes-picker input").forEach((cb) => {
          cb.checked = fSet.has(Number(cb.value));
        });
        document.getElementById("scene-form-title").textContent = `Editando: ${sc.title}`;
        document.getElementById("sc-submit-btn").textContent = "Salvar Alterações";
        document.getElementById("sc-cancel-edit").classList.remove("hidden");
        document.getElementById("sc-title").focus();
      }
      return;
    }

    const glEdit = e.target.closest("[data-gl-edit]");
    if (glEdit) {
      const g = (apiData.glossary || []).find((x) => String(x.id) === glEdit.dataset.glEdit);
      if (g) {
        document.getElementById("gl-edit-id").value = String(g.id);
        document.getElementById("gl-term").value = g.term;
        document.getElementById("gl-cat").value = g.category;
        document.getElementById("gl-def").value = g.definition;
        document.getElementById("gl-ex").value = g.example || "";
        document.getElementById("gl-visible").checked = Boolean(g.visible_to_sub);
        document.getElementById("gloss-form-title").textContent = `Editando: ${g.term}`;
        document.getElementById("gl-submit-btn").textContent = "Salvar Alterações";
        document.getElementById("gl-cancel-edit").classList.remove("hidden");
        document.getElementById("gl-term").focus();
      }
      return;
    }

    const glVis = e.target.closest("[data-gl-vis]");
    if (glVis) {
      const g = (apiData.glossary || []).find((x) => String(x.id) === glVis.dataset.glVis);
      if (g) { await api(`/api/nexus/glossary/${g.id}`, { method: "PATCH", body: { visible_to_sub: !g.visible_to_sub } }); await loadFromServer(); }
      return;
    }

    const glDel = e.target.closest("[data-gl-del]");
    if (glDel) { await api(`/api/nexus/glossary/${glDel.dataset.glDel}`, { method: "DELETE" }); return loadFromServer(); }

    const cycleBrat = e.target.closest("[data-brat-cycle]");
    if (cycleBrat) {
      const item = apiData.infractions.find((i) => String(i.id) === cycleBrat.dataset.bratCycle);
      if (item) { await api(`/api/nexus/infractions/${item.id}`, { method: "PATCH", body: { status: STATUS_META[item.status]?.next || "pending" } }); await loadFromServer(); }
      return;
    }

    const visBrat = e.target.closest("[data-brat-vis]");
    if (visBrat) {
      const item = apiData.infractions.find((i) => String(i.id) === visBrat.dataset.bratVis);
      if (item) { await api(`/api/nexus/infractions/${item.id}`, { method: "PATCH", body: { visible_to_sub: !item.visible_to_sub } }); await loadFromServer(); }
      return;
    }

    const delBrat = e.target.closest("[data-brat-del]");
    if (delBrat) { await api(`/api/nexus/infractions/${delBrat.dataset.bratDel}`, { method: "DELETE" }); return loadFromServer(); }

    const ruleVis = e.target.closest("[data-rule-vis]");
    if (ruleVis) {
      const r = apiData.rules.find((x) => String(x.id) === ruleVis.dataset.ruleVis);
      if (r) { await api(`/api/nexus/rules/${r.id}`, { method: "PATCH", body: { visible_to_sub: !r.visible_to_sub } }); await loadFromServer(); }
      return;
    }

    const delRule = e.target.closest("[data-rule-del]");
    if (delRule) { await api(`/api/nexus/rules/${delRule.dataset.ruleDel}`, { method: "DELETE" }); return loadFromServer(); }

    const doneOrder = e.target.closest("[data-order-done]");
    if (doneOrder) { await api(`/api/nexus/orders/${doneOrder.dataset.orderDone}`, { method: "PATCH", body: { status: "done" } }); return loadFromServer(); }

    const failOrder = e.target.closest("[data-order-fail]");
    if (failOrder) { await api(`/api/nexus/orders/${failOrder.dataset.orderFail}/fail`, { method: "POST" }); await loadFromServer(); openTab("tab-brat"); return; }

    const delOrder = e.target.closest("[data-order-del]");
    if (delOrder) { await api(`/api/nexus/orders/${delOrder.dataset.orderDel}`, { method: "DELETE" }); return loadFromServer(); }

    const subToggleOrder = e.target.closest("[data-sub-toggle-order]");
    if (subToggleOrder) {
      const o = apiData.orders.find((x) => String(x.id) === subToggleOrder.dataset.subToggleOrder);
      if (o) { await api(`/api/nexus/orders/${o.id}`, { method: "PATCH", body: { sub_done: !o.sub_done } }); await loadFromServer(); }
      return;
    }

    const protoStep = e.target.closest("[data-proto-step]");
    if (protoStep) { await api(`/api/nexus/protocols/${protoStep.dataset.protoStep}`, { method: "PATCH", body: { current_day: Number(protoStep.dataset.nextDay) } }); return loadFromServer(); }

    const protoDel = e.target.closest("[data-proto-del]");
    if (protoDel) { await api(`/api/nexus/protocols/${protoDel.dataset.protoDel}`, { method: "DELETE" }); return loadFromServer(); }

    const rewardDel = e.target.closest("[data-reward-del]");
    if (rewardDel) { await api(`/api/nexus/rewards/${rewardDel.dataset.rewardDel}`, { method: "DELETE" }); return loadFromServer(); }

    const permResp = e.target.closest("[data-perm-resp]");
    if (permResp) {
      const pStatus = permResp.dataset.permStatus;
      const conditionText = pStatus === "conditional" ? (prompt("Qual é a condição?") || "Sob condição") : null;
      await api(`/api/nexus/permissions/${permResp.dataset.permResp}`, { method: "PATCH", body: { status: pStatus, condition_text: conditionText } });
      return loadFromServer();
    }

    const delPrac = e.target.closest("[data-prac-del]");
    if (delPrac) { await api(`/api/nexus/practices/${delPrac.dataset.pracDel}`, { method: "DELETE" }); return loadFromServer(); }

    const subPrac = e.target.closest("[data-sub-prac]");
    if (subPrac) { await api(`/api/nexus/practices/${subPrac.dataset.subPrac}`, { method: "PATCH", body: { response: subPrac.dataset.resp, changed_by: "sub" } }); return loadFromServer(); }

    const suggVis = e.target.closest("[data-sugg-vis]");
    if (suggVis) {
      const s = apiData.suggestions.find((x) => String(x.id) === suggVis.dataset.suggVis);
      if (s) { await api(`/api/nexus/suggestions/${s.id}`, { method: "PATCH", body: { visible_to_sub: !s.visible_to_sub } }); await loadFromServer(); }
      return;
    }

    const subSugg = e.target.closest("[data-sub-sugg]");
    if (subSugg) { await api(`/api/nexus/suggestions/${subSugg.dataset.subSugg}/reply`, { method: "PATCH", body: { sub_reply: subSugg.dataset.reply } }); return loadFromServer(); }

    const delSugg = e.target.closest("[data-sugg-del]");
    if (delSugg) { await api(`/api/nexus/suggestions/${delSugg.dataset.suggDel}`, { method: "DELETE" }); return loadFromServer(); }

    const sceneVis = e.target.closest("[data-scene-vis]");
    if (sceneVis) {
      const sc = apiData.scenes.find((x) => String(x.id) === sceneVis.dataset.sceneVis);
      if (sc) { await api(`/api/nexus/scenes/${sc.id}`, { method: "PATCH", body: { visible_to_sub: !sc.visible_to_sub } }); await loadFromServer(); }
      return;
    }

    const delScene = e.target.closest("[data-scene-del]");
    if (delScene) { await api(`/api/nexus/scenes/${delScene.dataset.sceneDel}`, { method: "DELETE" }); return loadFromServer(); }

    const ssSubdrop = e.target.closest("[data-ss-subdrop]");
    if (ssSubdrop) {
      const kind = ssSubdrop.dataset.sdType;
      const note = prompt(`Acompanhamento de Subdrop (${kind}): como ela está?`);
      if (note !== null) {
        const body = kind === "24h" ? { subdrop_24h: note } : { subdrop_48h: note };
        await api(`/api/nexus/sessions/${ssSubdrop.dataset.ssSubdrop}`, { method: "PATCH", body });
        await loadFromServer();
      }
      return;
    }

    const ssDel = e.target.closest("[data-ss-del]");
    if (ssDel) { await api(`/api/nexus/sessions/${ssDel.dataset.ssDel}`, { method: "DELETE" }); return loadFromServer(); }

    const toyToggle = e.target.closest("[data-toy-toggle]");
    if (toyToggle) { await api(`/api/nexus/toys/${toyToggle.dataset.toyToggle}`, { method: "PATCH", body: { status: toyToggle.dataset.next } }); return loadFromServer(); }

    const toyDel = e.target.closest("[data-toy-del]");
    if (toyDel) { await api(`/api/nexus/toys/${toyDel.dataset.toyDel}`, { method: "DELETE" }); return loadFromServer(); }
  });

  loadFromServer();
})();