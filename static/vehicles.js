(() => {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const vehState = {
    summary: null,
    maintenances: [],
    fuelLogs: [],
    documents: [],
    financeAccounts: [],
  };

  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const fmtMoney = (v) => brl.format(Number(v || 0));
  const fmtKm = (v) => `${Number(v || 0).toLocaleString("pt-BR")} km`;

  function fmtDateBR(iso) {
    if (!iso) return "—";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg, type = "info") {
    window.atlasUI?.toast?.(msg, { type });
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function setHtml(id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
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
        detail = err.detail || detail;
      } catch (_) {}
      throw new Error(detail);
    }
    if (res.status === 204) return null;
    return res.json();
  }

  const openModal = (id) => document.getElementById(id)?.classList.remove("hidden");
  const closeModal = (id) => document.getElementById(id)?.classList.add("hidden");

  function notifyGlobalChange() {
    window.dispatchEvent(new CustomEvent("atlas:data-changed"));
  }

  // ==================== SUB-ABAS ====================

  document.querySelectorAll("[data-veh-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-veh-tab]").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll("#vehicles-view .subtab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.vehTab)?.classList.add("active");
    });
  });

  // ==================== CARREGAMENTO ====================

  async function loadVehicles() {
    const filterId = document.getElementById("veh-filter-vehicle")?.value || "";
    const qs = filterId ? `?vehicle_id=${filterId}` : "";

    try {
      const [summary, maintenances, fuelLogs, documents, accounts] = await Promise.all([
        req("/api/vehicles/summary"),
        req(`/api/vehicles/maintenances${qs}`),
        req(`/api/vehicles/fuel${qs}`),
        req(`/api/vehicles/documents${qs}`),
        req("/api/finance/accounts").catch(() => []),
      ]);

      vehState.summary = summary;
      vehState.maintenances = maintenances;
      vehState.fuelLogs = fuelLogs;
      vehState.documents = documents;
      vehState.financeAccounts = accounts;

      renderVehicles();
    } catch (err) {
      toast(`Veículos: ${err.message}`, "danger");
    }
  }

  // ==================== RENDERIZAÇÃO ====================

  function renderVehicles() {
    const s = vehState.summary;
    if (!s) return;

    setText("veh-kpi-total", fmtMoney(s.total_spent_30d));
    setText("veh-kpi-fuel", fmtMoney(s.total_fuel_30d));
    setText("veh-kpi-maint", fmtMoney(s.total_maintenance_30d));
    setText("veh-kpi-docs", fmtMoney(s.total_docs_pending));

    const kmls = s.vehicles.map((v) => v.avg_km_per_liter).filter((x) => x !== null);
    const avgKml = kmls.length ? (kmls.reduce((a, b) => a + b, 0) / kmls.length).toFixed(1) : null;
    setText("veh-kpi-kml", avgKml ? `Média geral: ${avgKml} km/L` : "Cadastre 2 tanques cheios");

    const overdueCount = s.alerts.filter((a) => a.severity === "overdue").length;
    setText(
      "veh-kpi-alerts",
      overdueCount
        ? `${overdueCount} atrasado(s) · ${s.alerts.length} total`
        : `${s.alerts.length} alerta(s) ativos`
    );

    const pendingDocsCount = vehState.documents.filter((d) => d.status === "pending").length;
    setText(
      "veh-kpi-docs-sub",
      pendingDocsCount ? `${pendingDocsCount} documento(s) a vencer` : "Tudo em dia"
    );

    renderSelects(s.vehicles);
    renderGarage(s.vehicles);
    renderAlerts(s.alerts);
    renderMaintenances();
    renderFuel();
    renderDocuments();
  }

  function renderSelects(vehicles) {
    const opts = vehicles.length
      ? vehicles.map((v) => `<option value="${v.id}">${esc(v.name)} (${fmtKm(v.current_km)})</option>`).join("")
      : `<option value="">Cadastre um veículo primeiro</option>`;

    const filterSel = document.getElementById("veh-filter-vehicle");
    if (filterSel) {
      const prev = filterSel.value;
      filterSel.innerHTML =
        `<option value="">Todos os veículos</option>` +
        vehicles.map((v) => `<option value="${v.id}">${esc(v.name)}</option>`).join("");
      filterSel.value = prev;
    }

    ["vm-vehicle", "vf-vehicle", "vd-vehicle"].forEach((id) => {
      setHtml(id, opts);
    });

    const accOpts = vehState.financeAccounts
      .map((a) => `<option value="${a.id}">${esc(a.name)}</option>`)
      .join("");
    ["vm-fin-acc", "vf-fin-acc", "vd-fin-acc"].forEach((id) => {
      setHtml(id, accOpts || `<option value="">Sem conta</option>`);
    });
  }

  function renderGarage(vehicles) {
    const el = document.getElementById("veh-list");
    if (!el) return;

    if (!vehicles.length) {
      el.innerHTML = `<p class="muted small">Nenhum veículo cadastrado. Clique em <strong>+ Novo Veículo</strong> acima.</p>`;
      return;
    }

    const typeLbl = { moto: "Moto", carro: "Carro", outro: "Outro" };
    el.innerHTML = vehicles
      .map((v) => {
        const sub = [v.brand, v.model, v.year, v.plate].filter(Boolean).join(" · ");
        return `
          <div class="item-card column">
            <div class="item-top">
              <div>
                <strong>${esc(v.name)}</strong>
                <span class="pill pill-sky" style="margin-left:5px;">${typeLbl[v.vehicle_type] || v.vehicle_type}</span>
                ${v.pending_alerts_count ? `<span class="pill pill-amber" style="margin-left:4px;">${v.pending_alerts_count} alerta(s)</span>` : ""}
                ${sub ? `<div class="muted small">${esc(sub)}</div>` : ""}
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <button class="btn-chip" data-veh-update-km="${v.id}" data-current-km="${v.current_km}">Atualizar KM</button>
                <button class="btn-chip" data-veh-edit="${v.id}">Editar</button>
                <button class="btn-delete" data-veh-del="${v.id}">Excluir</button>
              </div>
            </div>
            <div class="item-top small">
              <span><strong>${fmtKm(v.current_km)}</strong> · ${esc(v.fuel_type)}</span>
              <span class="muted">
                ${v.avg_km_per_liter ? `<strong class="val-pos">${v.avg_km_per_liter} km/L</strong> · ` : ""}
                30d: ${fmtMoney(v.total_spent_30d)}
              </span>
            </div>
            ${v.notes ? `<div class="muted small">${esc(v.notes)}</div>` : ""}
          </div>
        `;
      })
      .join("");
  }

  function renderAlerts(alerts) {
    const el = document.getElementById("veh-alerts-list");
    if (!el) return;

    if (!alerts.length) {
      el.innerHTML = `<p class="muted small">Nenhum alerta pendente. Suas revisões e documentos estão em dia.</p>`;
      return;
    }

    const sevBadge = {
      overdue: ["Vencido / Atrasado", "pill-danger"],
      soon: ["Em breve", "pill-amber"],
      upcoming: ["Programado", "pill-sky"],
    };

    el.innerHTML = alerts
      .map((a) => {
        const [lbl, cls] = sevBadge[a.severity] || ["Aviso", "pill-neutral"];
        return `
          <div class="item-card column alert-card sev-${esc(a.severity)}">
            <div class="item-top">
              <div>
                <strong>${esc(a.title)}</strong>
                <span class="pill pill-neutral" style="margin-left:5px;">${esc(a.vehicle_name)}</span>
              </div>
              <span class="pill ${cls}">${lbl}</span>
            </div>
            <div class="item-top small muted">
              <span>${esc(a.detail)}${a.due_date ? ` · ${fmtDateBR(a.due_date)}` : ""}</span>
              ${a.amount ? `<strong class="val-neg">${fmtMoney(a.amount)}</strong>` : ""}
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderMaintenances() {
    const el = document.getElementById("veh-maint-list");
    if (!el) return;

    if (!vehState.maintenances.length) {
      el.innerHTML = `<p class="muted small">Nenhuma manutenção registrada ainda.</p>`;
      return;
    }

    el.innerHTML = vehState.maintenances
      .map((m) => {
        const isDone = m.status === "done";
        const nextStatus = isDone ? "scheduled" : "done";
        const nextParts = [];
        if (m.next_due_km) nextParts.push(`Próx: ${fmtKm(m.next_due_km)}`);
        if (m.next_due_date) nextParts.push(`ou ${fmtDateBR(m.next_due_date)}`);

        return `
          <div class="item-card">
            <div>
              <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
                <strong>${esc(m.category)} — ${esc(m.description)}</strong>
                <span class="pill pill-sky">${esc(m.vehicle_name)}</span>
                ${m.finance_tx_id ? `<span class="pill pill-neutral">No Financeiro</span>` : ""}
              </div>
              <div class="muted small" style="margin-top:2px;">
                ${fmtDateBR(m.service_date)}
                ${m.odometer_km ? ` · ${fmtKm(m.odometer_km)}` : ""}
                ${m.shop_name ? ` · ${esc(m.shop_name)}` : ""}
                ${nextParts.length ? ` · <strong>${nextParts.join(" ")}</strong>` : ""}
              </div>
              ${m.notes ? `<div class="muted small">${esc(m.notes)}</div>` : ""}
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              ${m.cost > 0 ? `<strong class="val-neg">${fmtMoney(m.cost)}</strong>` : ""}
              <button class="pill clickable-status ${isDone ? "pill-sage" : "pill-amber"}" data-vm-toggle="${m.id}" data-next="${nextStatus}">
                ${isDone ? "Concluída" : "Agendada"}
              </button>
              <button class="btn-delete" data-vm-del="${m.id}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderFuel() {
    const el = document.getElementById("veh-fuel-list");
    if (!el) return;

    if (!vehState.fuelLogs.length) {
      el.innerHTML = `<p class="muted small">Nenhum abastecimento registrado ainda.</p>`;
      return;
    }

    el.innerHTML = vehState.fuelLogs
      .map(
        (f) => `
        <div class="item-card">
          <div>
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
              <strong>${fmtDateBR(f.fuel_date)} · ${esc(f.vehicle_name)}</strong>
              <span class="pill pill-neutral">${f.liters.toFixed(2)} L · ${fmtMoney(f.price_per_liter)}/L</span>
              ${f.km_per_liter ? `<span class="pill pill-sage">${f.km_per_liter} km/L</span>` : ""}
              ${f.full_tank ? `<span class="pill pill-sky">Tanque cheio</span>` : ""}
            </div>
            <div class="muted small" style="margin-top:2px;">
              ${fmtKm(f.odometer_km)} · ${esc(f.fuel_type)}${f.station_name ? ` · ${esc(f.station_name)}` : ""}
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <strong class="val-neg">${fmtMoney(f.total_cost)}</strong>
            <button class="btn-delete" data-vf-del="${f.id}">Excluir</button>
          </div>
        </div>
      `
      )
      .join("");
  }

  function renderDocuments() {
    const el = document.getElementById("veh-docs-list");
    if (!el) return;

    if (!vehState.documents.length) {
      el.innerHTML = `<p class="muted small">Nenhum documento/IPVA cadastrado ainda.</p>`;
      return;
    }

    el.innerHTML = vehState.documents
      .map((d) => {
        const isPaid = d.status === "paid";
        const isOverdue = !isPaid && d.due_date < todayStr;
        return `
          <div class="item-card">
            <div>
              <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px;">
                <strong>${esc(d.doc_type)} — ${esc(d.title)}</strong>
                <span class="pill pill-sky">${esc(d.vehicle_name)}</span>
                ${isOverdue ? `<span class="pill pill-danger">Vencido</span>` : ""}
              </div>
              <div class="muted small" style="margin-top:2px;">
                Vencimento: <strong>${fmtDateBR(d.due_date)}</strong>
                ${d.notes ? ` · ${esc(d.notes)}` : ""}
              </div>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              ${d.amount > 0 ? `<strong class="val-neg">${fmtMoney(d.amount)}</strong>` : ""}
              <button class="pill clickable-status ${isPaid ? "pill-sage" : "pill-amber"}" data-vd-toggle="${d.id}" data-next="${isPaid ? "pending" : "paid"}">
                ${isPaid ? "Pago" : "Pendente"}
              </button>
              <button class="btn-delete" data-vd-del="${d.id}">Excluir</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  // ==================== EVENTOS DE ABERTURA DE MODAIS ====================

  document.getElementById("veh-open-vehicle-modal")?.addEventListener("click", () => {
    document.getElementById("veh-vehicle-form")?.reset();
    const editEl = document.getElementById("veh-edit-id");
    if (editEl) editEl.value = "";
    setText("veh-modal-title", "Novo Veículo");
    const fuelDef = document.getElementById("veh-fuel-default");
    if (fuelDef) fuelDef.value = "Gasolina";
    openModal("veh-vehicle-modal");
  });

  function requireVehicle() {
    if (!vehState.summary?.vehicles?.length) {
      toast("Cadastre um veículo primeiro.", "warning");
      return false;
    }
    return true;
  }

  document.getElementById("veh-open-maint-modal")?.addEventListener("click", () => {
    if (!requireVehicle()) return;
    document.getElementById("veh-maint-form")?.reset();
    const vmDate = document.getElementById("vm-date");
    if (vmDate) vmDate.value = todayStr;
    const vmCost = document.getElementById("vm-cost");
    if (vmCost) vmCost.value = "0";
    document.getElementById("vm-fin-acc-wrap")?.classList.add("hidden");
    const first = vehState.summary.vehicles[0];
    const vmKm = document.getElementById("vm-km");
    if (first && vmKm) vmKm.value = first.current_km;
    openModal("veh-maint-modal");
  });

  document.getElementById("veh-open-fuel-modal")?.addEventListener("click", () => {
    if (!requireVehicle()) return;
    document.getElementById("veh-fuel-form")?.reset();
    const vfDate = document.getElementById("vf-date");
    if (vfDate) vfDate.value = todayStr;
    const vfFull = document.getElementById("vf-full");
    if (vfFull) vfFull.checked = true;
    const vfToFin = document.getElementById("vf-to-fin");
    if (vfToFin) vfToFin.checked = true;
    document.getElementById("vf-fin-acc-wrap")?.classList.remove("hidden");
    const first = vehState.summary.vehicles[0];
    const vfKm = document.getElementById("vf-km");
    if (first && vfKm) vfKm.value = first.current_km;
    openModal("veh-fuel-modal");
  });

  document.getElementById("veh-open-doc-modal")?.addEventListener("click", () => {
    if (!requireVehicle()) return;
    document.getElementById("veh-doc-form")?.reset();
    const vdDue = document.getElementById("vd-due");
    if (vdDue) vdDue.value = todayStr;
    const vdAmt = document.getElementById("vd-amount");
    if (vdAmt) vdAmt.value = "0";
    const vdToFin = document.getElementById("vd-to-fin");
    if (vdToFin) vdToFin.checked = true;
    document.getElementById("vd-fin-acc-wrap")?.classList.remove("hidden");
    openModal("veh-doc-modal");
  });

  // Toggles "Lançar no Financeiro"
  [
    ["vm-to-fin", "vm-fin-acc-wrap"],
    ["vf-to-fin", "vf-fin-acc-wrap"],
    ["vd-to-fin", "vd-fin-acc-wrap"],
  ].forEach(([chkId, wrapId]) => {
    document.getElementById(chkId)?.addEventListener("change", (e) => {
      document.getElementById(wrapId)?.classList.toggle("hidden", !e.target.checked);
    });
  });

  // Cálculo automático do total no abastecimento
  function recalcFuelTotal() {
    const l = Number(document.getElementById("vf-liters")?.value);
    const p = Number(document.getElementById("vf-price")?.value);
    const totalEl = document.getElementById("vf-total");
    if (l > 0 && p > 0 && totalEl) {
      totalEl.value = (l * p).toFixed(2);
    }
  }
  document.getElementById("vf-liters")?.addEventListener("input", recalcFuelTotal);
  document.getElementById("vf-price")?.addEventListener("input", recalcFuelTotal);

  document.getElementById("veh-filter-vehicle")?.addEventListener("change", loadVehicles);

  // ==================== SUBMITS ====================

  document.getElementById("veh-vehicle-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("veh-edit-id")?.value;
    const yr = document.getElementById("veh-year")?.value;
    const payload = {
      name: document.getElementById("veh-name")?.value.trim() || "",
      vehicle_type: document.getElementById("veh-type")?.value || "carro",
      brand: document.getElementById("veh-brand")?.value.trim() || null,
      model: document.getElementById("veh-model")?.value.trim() || null,
      year: yr ? Number(yr) : null,
      plate: document.getElementById("veh-plate")?.value.trim().toUpperCase() || null,
      current_km: Number(document.getElementById("veh-km")?.value) || 0,
      fuel_type: document.getElementById("veh-fuel-default")?.value.trim() || "Gasolina",
      notes: document.getElementById("veh-notes")?.value.trim() || null,
    };

    try {
      if (editId) {
        await req(`/api/vehicles/${editId}`, { method: "PATCH", body: payload });
        toast("Veículo atualizado!", "success");
      } else {
        await req("/api/vehicles", { method: "POST", body: payload });
        toast("Veículo cadastrado!", "success");
      }
      closeModal("veh-vehicle-modal");
      await loadVehicles();
      notifyGlobalChange();
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("veh-maint-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const toFin = Boolean(document.getElementById("vm-to-fin")?.checked);
    const kmVal = document.getElementById("vm-km")?.value;
    const nextKm = document.getElementById("vm-next-km")?.value;
    try {
      await req("/api/vehicles/maintenances", {
        method: "POST",
        body: {
          vehicle_id: Number(document.getElementById("vm-vehicle")?.value),
          category: document.getElementById("vm-category")?.value,
          description: document.getElementById("vm-desc")?.value.trim(),
          service_date: document.getElementById("vm-date")?.value,
          odometer_km: kmVal ? Number(kmVal) : null,
          cost: Number(document.getElementById("vm-cost")?.value) || 0,
          shop_name: document.getElementById("vm-shop")?.value.trim() || null,
          status: document.getElementById("vm-status")?.value,
          next_due_km: nextKm ? Number(nextKm) : null,
          next_due_date: document.getElementById("vm-next-date")?.value || null,
          notes: document.getElementById("vm-notes")?.value.trim() || null,
          add_to_finance: toFin,
          finance_account_id: toFin ? Number(document.getElementById("vm-fin-acc")?.value) || null : null,
        },
      });
      closeModal("veh-maint-modal");
      await loadVehicles();
      notifyGlobalChange();
      toast("Manutenção registrada!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("veh-fuel-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const toFin = Boolean(document.getElementById("vf-to-fin")?.checked);
    const totalVal = document.getElementById("vf-total")?.value;
    try {
      await req("/api/vehicles/fuel", {
        method: "POST",
        body: {
          vehicle_id: Number(document.getElementById("vf-vehicle")?.value),
          fuel_date: document.getElementById("vf-date")?.value,
          odometer_km: Number(document.getElementById("vf-km")?.value),
          liters: Number(document.getElementById("vf-liters")?.value),
          price_per_liter: Number(document.getElementById("vf-price")?.value),
          total_cost: totalVal ? Number(totalVal) : null,
          fuel_type: document.getElementById("vf-type")?.value,
          full_tank: Boolean(document.getElementById("vf-full")?.checked),
          station_name: document.getElementById("vf-station")?.value.trim() || null,
          add_to_finance: toFin,
          finance_account_id: toFin ? Number(document.getElementById("vf-fin-acc")?.value) || null : null,
        },
      });
      closeModal("veh-fuel-modal");
      await loadVehicles();
      notifyGlobalChange();
      toast("Abastecimento registrado!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("veh-doc-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const toFin = Boolean(document.getElementById("vd-to-fin")?.checked);
    try {
      await req("/api/vehicles/documents", {
        method: "POST",
        body: {
          vehicle_id: Number(document.getElementById("vd-vehicle")?.value),
          doc_type: document.getElementById("vd-type")?.value,
          title: document.getElementById("vd-title")?.value.trim(),
          due_date: document.getElementById("vd-due")?.value,
          amount: Number(document.getElementById("vd-amount")?.value) || 0,
          status: document.getElementById("vd-status")?.value,
          notes: document.getElementById("vd-notes")?.value.trim() || null,
          add_to_finance: toFin,
          finance_account_id: toFin ? Number(document.getElementById("vd-fin-acc")?.value) || null : null,
        },
      });
      closeModal("veh-doc-modal");
      await loadVehicles();
      notifyGlobalChange();
      toast("Documento salvo!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  // ==================== CLIQUES DELEGADOS ====================

  document.getElementById("vehicles-view")?.addEventListener("click", async (e) => {
    // Atualizar KM rápido
    const kmBtn = e.target.closest("[data-veh-update-km]");
    if (kmBtn) {
      const val = await window.atlasUI.prompt({
        title: "Atualizar quilometragem",
        message: "Informe o KM atual no painel do veículo:",
        inputType: "number",
        defaultValue: kmBtn.dataset.currentKm || "0",
        confirmLabel: "Atualizar KM",
      });
      if (val === null || val.trim() === "") return;
      const km = Number(val);
      if (Number.isNaN(km) || km < 0) {
        toast("KM inválido.", "warning");
        return;
      }
      try {
        await req(`/api/vehicles/${kmBtn.dataset.vehUpdateKm}`, {
          method: "PATCH",
          body: { current_km: km },
        });
        await loadVehicles();
        notifyGlobalChange();
        toast("Quilometragem atualizada!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    // Editar veículo
    const editBtn = e.target.closest("[data-veh-edit]");
    if (editBtn) {
      const v = vehState.summary?.vehicles?.find((x) => String(x.id) === editBtn.dataset.vehEdit);
      if (!v) return;
      const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
      };
      setVal("veh-edit-id", String(v.id));
      setText("veh-modal-title", `Editar · ${v.name}`);
      setVal("veh-name", v.name);
      setVal("veh-type", v.vehicle_type);
      setVal("veh-brand", v.brand || "");
      setVal("veh-model", v.model || "");
      setVal("veh-year", v.year || "");
      setVal("veh-plate", v.plate || "");
      setVal("veh-km", v.current_km);
      setVal("veh-fuel-default", v.fuel_type || "Gasolina");
      setVal("veh-notes", v.notes || "");
      openModal("veh-vehicle-modal");
      return;
    }

    // Alternar status manutenção
    const vmToggle = e.target.closest("[data-vm-toggle]");
    if (vmToggle) {
      try {
        await req(`/api/vehicles/maintenances/${vmToggle.dataset.vmToggle}`, {
          method: "PATCH",
          body: { status: vmToggle.dataset.next },
        });
        await loadVehicles();
        notifyGlobalChange();
        toast("Status da manutenção atualizado!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    // Alternar status documento
    const vdToggle = e.target.closest("[data-vd-toggle]");
    if (vdToggle) {
      try {
        await req(`/api/vehicles/documents/${vdToggle.dataset.vdToggle}`, {
          method: "PATCH",
          body: { status: vdToggle.dataset.next },
        });
        await loadVehicles();
        notifyGlobalChange();
        toast("Status do documento atualizado!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    // Exclusões com desfazer
    const delVeh = e.target.closest("[data-veh-del]");
    if (delVeh) {
      const id = delVeh.dataset.vehDel;
      const cardEl = delVeh.closest(".item-card");
      const ok = await window.atlasUI.confirm({
        title: "Excluir veículo?",
        message: "Todas as manutenções, abastecimentos e documentos vinculados a ele serão removidos.",
      });
      if (!ok) return;
      window.atlasUI.deleteWithUndo({
        label: "Excluindo veículo...",
        cardEl,
        onCommit: async () => {
          await req(`/api/vehicles/${id}`, { method: "DELETE" });
          await loadVehicles();
          notifyGlobalChange();
        },
      });
      return;
    }

    const simpleDeletes = [
      ["vmDel", "/api/vehicles/maintenances/", "Excluindo manutenção..."],
      ["vfDel", "/api/vehicles/fuel/", "Excluindo abastecimento..."],
      ["vdDel", "/api/vehicles/documents/", "Excluindo documento..."],
    ];
    for (const [key, url, label] of simpleDeletes) {
      if (e.target.dataset[key]) {
        const id = e.target.dataset[key];
        const cardEl = e.target.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label,
          cardEl,
          onCommit: async () => {
            await req(`${url}${id}`, { method: "DELETE" });
            await loadVehicles();
            notifyGlobalChange();
          },
        });
        return;
      }
    }
  });

  // Recarrega quando abre a aba de Veículos (garante lista atualizada de contas financeiras)
  document.querySelector('[data-view="vehicles-view"]')?.addEventListener("click", loadVehicles);

  loadVehicles();
})();