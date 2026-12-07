(() => {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const gymState = {
    summary: null,
  };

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

  const toast = (msg, type = "info") => window.atlasUI.toast(msg, { type });
  const openModal = (id) => document.getElementById(id)?.classList.remove("hidden");
  const closeModal = (id) => document.getElementById(id)?.classList.add("hidden");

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

  // Sub-abas
  document.querySelectorAll("[data-gym-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-gym-tab]").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll("#gym-view .subtab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.gymTab).classList.add("active");
    });
  });

  // ==================== CARREGAMENTO ====================

  async function loadGym() {
    try {
      gymState.summary = await req("/api/gym/summary");
      renderGym();
    } catch (err) {
      toast(`Academia: ${err.message}`, "danger");
    }
  }

  // ==================== RENDERIZAÇÃO ====================

  function renderGym() {
    const s = gymState.summary;
    if (!s) return;

    document.getElementById("gym-kpi-week").textContent = String(s.workouts_this_week);
    document.getElementById("gym-kpi-30d").textContent = String(s.workouts_last_30d);
    document.getElementById("gym-kpi-30d-sub").textContent = s.avg_duration_minutes
      ? `Duração média: ${s.avg_duration_minutes} min`
      : "Sem duração média ainda";
    document.getElementById("gym-kpi-cardio").textContent = `${s.total_cardio_30d} min`;
    document.getElementById("gym-kpi-weight").textContent = s.latest_weight_kg ? `${s.latest_weight_kg} kg` : "—";
    document.getElementById("gym-kpi-weight-sub").textContent = s.metrics.length
      ? `Último registro: ${formatDateShort(s.metrics[0].metric_date)}`
      : "Clique em + Peso / Medidas";

    renderPlans(s.plans);
    renderLogs(s.logs);
    renderPRs(s.prs);
    renderMetrics(s.metrics);
  }

  function formatDateShort(iso) {
    return fmtDateBR(iso);
  }

  function renderPlans(plans) {
    const el = document.getElementById("gym-plans-grid");
    if (!plans.length) {
      el.innerHTML = `<div class="panel"><p class="muted small">Nenhuma ficha de treino cadastrada. Clique em <strong>+ Nova Ficha</strong> para montar seu treino A/B/C.</p></div>`;
      return;
    }

    el.innerHTML = plans
      .map((plan) => {
        const exHtml = plan.exercises?.length
          ? plan.exercises
              .map(
                (ex) => `
                <div class="exercise-row">
                  <div style="min-width:0;">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                      <strong class="small">${escapeHtml(ex.name)}</strong>
                      ${ex.muscle_group ? `<span class="pill pill-neutral">${escapeHtml(ex.muscle_group)}</span>` : ""}
                    </div>
                    <div class="muted small">
                      ${ex.target_sets}x ${escapeHtml(ex.target_reps)}
                      ${ex.current_weight_kg !== null ? ` · <strong class="val-pos">${ex.current_weight_kg} kg</strong>` : ""}
                      ${ex.rest_seconds ? ` · ${ex.rest_seconds}s` : ""}
                      ${ex.notes ? ` · ${escapeHtml(ex.notes)}` : ""}
                    </div>
                  </div>
                  <div style="display:flex; gap:4px; flex-shrink:0;">
                    <button class="btn-chip" data-gym-edit-ex="${ex.id}" data-plan-id="${plan.id}">Editar</button>
                    <button class="btn-delete" data-gym-del-ex="${ex.id}">&times;</button>
                  </div>
                </div>
              `
              )
              .join("")
          : `<p class="muted small">Nenhum exercício nesta ficha ainda.</p>`;

        return `
          <div class="plan-card">
            <div class="item-top">
              <div>
                <strong>${esc(plan.name)}</strong>
                <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:4px;">
                  ${plan.focus ? `<span class="pill pill-violet">${esc(plan.focus)}</span>` : ""}
                  ${plan.day_suggestion ? `<span class="pill pill-sky">${esc(plan.day_suggestion)}</span>` : ""}
                </div>
              </div>
              <div style="display:flex; gap:5px;">
                <button class="btn-chip" data-gym-edit-plan="${plan.id}">Editar</button>
                <button class="btn-delete" data-gym-del-plan="${plan.id}">Excluir</button>
              </div>
            </div>
            ${plan.notes ? `<div class="muted small">${esc(plan.notes)}</div>` : ""}
            <div class="stack">${exHtml}</div>
            <div style="display:flex; justify-content:space-between; gap:8px; margin-top:auto; padding-top:6px;">
              <button class="btn-secondary" data-gym-add-ex="${plan.id}" style="font-size:0.8rem;">+ Exercício</button>
              <button class="btn-primary" data-gym-start-log="${plan.id}" style="font-size:0.8rem;">Registrar este Treino</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderLogs(logs) {
    const el = document.getElementById("gym-logs-list");
    if (!logs.length) {
      el.innerHTML = `<p class="muted small">Nenhum treino registrado ainda.</p>`;
      return;
    }

    el.innerHTML = logs
      .map((l) => {
        const setsHtml = l.set_logs?.length
          ? `<div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:4px;">
              ${l.set_logs
                .map(
                  (s) =>
                    `<span class="pill pill-neutral">${esc(s.exercise_name)}: ${s.sets_done}x${esc(s.reps_done)}${s.weight_kg !== null ? ` (${s.weight_kg}kg)` : ""}</span>`
                )
                .join("")}
            </div>`
          : "";

        return `
          <div class="item-card column">
            <div class="item-top">
              <div>
                <strong>${esc(l.plan_name)}</strong>
                <span class="pill pill-sage" style="margin-left:5px;">${fmtDateBR(l.workout_date)}</span>
                ${l.duration_minutes ? `<span class="pill pill-neutral">${l.duration_minutes} min</span>` : ""}
                ${l.cardio_minutes ? `<span class="pill pill-sky">Cardio ${l.cardio_minutes}m</span>` : ""}
                <span class="pill pill-violet">Nota ${l.effort_rating}/5</span>
              </div>
              <button class="btn-delete" data-gym-del-log="${l.id}">Excluir</button>
            </div>
            ${setsHtml}
            ${l.notes ? `<div class="muted small">${esc(l.notes)}</div>` : ""}
          </div>
        `;
      })
      .join("");
  }

  function renderPRs(prs) {
    const el = document.getElementById("gym-prs-list");
    if (!prs.length) {
      el.innerHTML = `<p class="muted small">Registre treinos com cargas para gerar seus recordes pessoais automaticamente.</p>`;
      return;
    }
    el.innerHTML = prs
      .map(
        (pr) => `
        <div class="item-card">
          <div>
            <strong>${esc(pr.exercise_name)}</strong>
            <div class="muted small">${fmtDateBR(pr.achieved_date)}</div>
          </div>
          <span class="pill pill-sage" style="font-size:0.82rem;">${pr.max_weight_kg} kg</span>
        </div>
      `
      )
      .join("");
  }

  function renderMetrics(metrics) {
    const el = document.getElementById("gym-metrics-list");
    if (!metrics.length) {
      el.innerHTML = `<p class="muted small">Nenhuma medição registrada ainda.</p>`;
      return;
    }
    el.innerHTML = metrics
      .map((m) => {
        const badges = [
          m.weight_kg ? `<span class="pill pill-violet">Peso: ${m.weight_kg} kg</span>` : "",
          m.waist_cm ? `<span class="pill pill-neutral">Cintura: ${m.waist_cm} cm</span>` : "",
          m.hip_cm ? `<span class="pill pill-neutral">Quadril: ${m.hip_cm} cm</span>` : "",
          m.thigh_cm ? `<span class="pill pill-neutral">Coxa: ${m.thigh_cm} cm</span>` : "",
          m.arm_cm ? `<span class="pill pill-neutral">Braço: ${m.arm_cm} cm</span>` : "",
        ]
          .filter(Boolean)
          .join(" ");

        return `
          <div class="item-card">
            <div>
              <strong>${fmtDateBR(m.metric_date)}</strong>
              <div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:4px;">${badges}</div>
              ${m.notes ? `<div class="muted small" style="margin-top:3px;">${esc(m.notes)}</div>` : ""}
            </div>
            <button class="btn-delete" data-gym-del-metric="${m.id}">Excluir</button>
          </div>
        `;
      })
      .join("");
  }

  // ==================== MODAL DE REGISTRO DE TREINO ====================

  function createLogExerciseRow(ex = {}) {
    const row = document.createElement("div");
    row.className = "log-set-row";
    row.innerHTML = `
      <input type="text" class="gl-ex-name" placeholder="Exercício" value="${esc(ex.name || "")}" required />
      <input type="number" class="gl-ex-sets" min="1" max="20" placeholder="Sér." value="${ex.target_sets ?? 3}" />
      <input type="text" class="gl-ex-reps" placeholder="Reps" value="${esc(ex.target_reps || "10-12")}" />
      <input type="number" step="0.5" min="0" class="gl-ex-weight" placeholder="kg" value="${ex.current_weight_kg ?? ""}" />
      <button type="button" class="btn-delete gl-remove-row" title="Remover">&times;</button>
    `;
    return row;
  }

  function populateLogExercisesFromPlan(planId) {
    const container = document.getElementById("gl-exercises-rows");
    container.innerHTML = "";
    const plan = gymState.summary?.plans?.find((p) => String(p.id) === String(planId));
    document.getElementById("gl-custom-name-wrap").classList.toggle("hidden", Boolean(plan));

    if (plan && plan.exercises?.length) {
      plan.exercises.forEach((ex) => container.appendChild(createLogExerciseRow(ex)));
    } else {
      container.appendChild(createLogExerciseRow());
    }
  }

  function openLogModal(preselectPlanId = null) {
    const plans = gymState.summary?.plans || [];
    const sel = document.getElementById("gl-plan");
    sel.innerHTML =
      `<option value="">Treino livre / Avulso</option>` +
      plans.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join("");

    document.getElementById("gym-log-form").reset();
    document.getElementById("gl-date").value = todayStr;
    document.getElementById("gl-duration").value = 60;
    document.getElementById("gl-cardio").value = 0;

    if (preselectPlanId) {
      sel.value = String(preselectPlanId);
    } else if (plans.length) {
      sel.value = String(plans[0].id);
    }

    populateLogExercisesFromPlan(sel.value);
    openModal("gym-log-modal");
  }

  // ==================== EVENTOS ====================

  document.getElementById("gym-open-plan-modal").addEventListener("click", () => {
    document.getElementById("gym-plan-form").reset();
    document.getElementById("gp-edit-id").value = "";
    document.getElementById("gp-modal-title").textContent = "Nova Ficha de Treino";
    openModal("gym-plan-modal");
  });

  document.getElementById("gym-open-log-modal").addEventListener("click", () => openLogModal());

  document.getElementById("gym-open-metric-modal").addEventListener("click", () => {
    document.getElementById("gym-metric-form").reset();
    document.getElementById("gm-date").value = todayStr;
    openModal("gym-metric-modal");
  });

  document.getElementById("gl-plan").addEventListener("change", (e) => {
    populateLogExercisesFromPlan(e.target.value);
  });

  document.getElementById("gl-add-row-btn").addEventListener("click", () => {
    document.getElementById("gl-exercises-rows").appendChild(createLogExerciseRow());
  });

  document.getElementById("gl-exercises-rows").addEventListener("click", (e) => {
    if (e.target.classList.contains("gl-remove-row")) {
      e.target.closest(".log-set-row")?.remove();
    }
  });

  // Submits
  document.getElementById("gym-plan-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("gp-edit-id").value;
    const payload = {
      name: document.getElementById("gp-name").value.trim(),
      focus: document.getElementById("gp-focus").value.trim() || null,
      day_suggestion: document.getElementById("gp-days").value.trim() || null,
      notes: document.getElementById("gp-notes").value.trim() || null,
    };
    try {
      if (editId) {
        await req(`/api/gym/plans/${editId}`, { method: "PATCH", body: payload });
        toast("Ficha atualizada!", "success");
      } else {
        await req("/api/gym/plans", { method: "POST", body: payload });
        toast("Ficha criada!", "success");
      }
      closeModal("gym-plan-modal");
      await loadGym();
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("gym-exercise-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const planId = document.getElementById("ge-plan-id").value;
    const editId = document.getElementById("ge-edit-id").value;
    const w = document.getElementById("ge-weight").value;
    const rest = document.getElementById("ge-rest").value;
    const payload = {
      name: document.getElementById("ge-name").value.trim(),
      muscle_group: document.getElementById("ge-muscle").value.trim() || null,
      target_sets: Number(document.getElementById("ge-sets").value) || 3,
      target_reps: document.getElementById("ge-reps").value.trim() || "10-12",
      current_weight_kg: w !== "" ? Number(w) : null,
      rest_seconds: rest !== "" ? Number(rest) : null,
      notes: document.getElementById("ge-notes").value.trim() || null,
    };
    try {
      if (editId) {
        await req(`/api/gym/exercises/${editId}`, { method: "PATCH", body: payload });
        toast("Exercício atualizado!", "success");
      } else {
        await req(`/api/gym/plans/${planId}/exercises`, { method: "POST", body: payload });
        toast("Exercício adicionado!", "success");
      }
      closeModal("gym-exercise-modal");
      await loadGym();
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("gym-log-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const planVal = document.getElementById("gl-plan").value;
    const durVal = document.getElementById("gl-duration").value;
    const rows = Array.from(document.querySelectorAll("#gl-exercises-rows .log-set-row"));
    const set_logs = rows
      .map((r) => {
        const name = r.querySelector(".gl-ex-name").value.trim();
        const w = r.querySelector(".gl-ex-weight").value;
        if (!name) return null;
        return {
          exercise_name: name,
          sets_done: Number(r.querySelector(".gl-ex-sets").value) || 3,
          reps_done: r.querySelector(".gl-ex-reps").value.trim() || "10-12",
          weight_kg: w !== "" ? Number(w) : null,
        };
      })
      .filter(Boolean);

    try {
      await req("/api/gym/logs", {
        method: "POST",
        body: {
          plan_id: planVal ? Number(planVal) : null,
          plan_name: planVal ? null : document.getElementById("gl-plan-name").value.trim() || "Treino livre",
          workout_date: document.getElementById("gl-date").value,
          duration_minutes: durVal ? Number(durVal) : null,
          cardio_minutes: Number(document.getElementById("gl-cardio").value) || 0,
          effort_rating: Number(document.getElementById("gl-effort").value) || 4,
          notes: document.getElementById("gl-notes").value.trim() || null,
          set_logs,
        },
      });
      closeModal("gym-log-modal");
      await loadGym();
      toast("Treino registrado e cargas atualizadas!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("gym-metric-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const numOrNull = (id) => {
      const v = document.getElementById(id).value;
      return v !== "" ? Number(v) : null;
    };
    try {
      await req("/api/gym/metrics", {
        method: "POST",
        body: {
          metric_date: document.getElementById("gm-date").value,
          weight_kg: numOrNull("gm-weight"),
          waist_cm: numOrNull("gm-waist"),
          hip_cm: numOrNull("gm-hip"),
          thigh_cm: numOrNull("gm-thigh"),
          arm_cm: numOrNull("gm-arm"),
          notes: document.getElementById("gm-notes").value.trim() || null,
        },
      });
      closeModal("gym-metric-modal");
      await loadGym();
      toast("Medição salva!", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  // Cliques delegados dentro de #gym-view
  document.getElementById("gym-view").addEventListener("click", async (e) => {
    const startLog = e.target.closest("[data-gym-start-log]");
    if (startLog) {
      openLogModal(startLog.dataset.gymStartLog);
      return;
    }

    const addEx = e.target.closest("[data-gym-add-ex]");
    if (addEx) {
      document.getElementById("gym-exercise-form").reset();
      document.getElementById("ge-plan-id").value = addEx.dataset.gymAddEx;
      document.getElementById("ge-edit-id").value = "";
      document.getElementById("ge-sets").value = 3;
      document.getElementById("ge-reps").value = "10-12";
      document.getElementById("ge-rest").value = 60;
      document.getElementById("ge-modal-title").textContent = "Adicionar Exercício";
      openModal("gym-exercise-modal");
      return;
    }

    const editEx = e.target.closest("[data-gym-edit-ex]");
    if (editEx) {
      const plan = gymState.summary?.plans?.find((p) => String(p.id) === editEx.dataset.planId);
      const ex = plan?.exercises?.find((x) => String(x.id) === editEx.dataset.gymEditEx);
      if (!ex) return;
      document.getElementById("ge-plan-id").value = String(plan.id);
      document.getElementById("ge-edit-id").value = String(ex.id);
      document.getElementById("ge-modal-title").textContent = `Editar · ${ex.name}`;
      document.getElementById("ge-name").value = ex.name;
      document.getElementById("ge-muscle").value = ex.muscle_group || "";
      document.getElementById("ge-sets").value = ex.target_sets;
      document.getElementById("ge-reps").value = ex.target_reps;
      document.getElementById("ge-weight").value = ex.current_weight_kg ?? "";
      document.getElementById("ge-rest").value = ex.rest_seconds ?? "";
      document.getElementById("ge-notes").value = ex.notes || "";
      openModal("gym-exercise-modal");
      return;
    }

    const editPlan = e.target.closest("[data-gym-edit-plan]");
    if (editPlan) {
      const plan = gymState.summary?.plans?.find((p) => String(p.id) === editPlan.dataset.gymEditPlan);
      if (!plan) return;
      document.getElementById("gp-edit-id").value = String(plan.id);
      document.getElementById("gp-modal-title").textContent = `Editar · ${plan.name}`;
      document.getElementById("gp-name").value = plan.name;
      document.getElementById("gp-focus").value = plan.focus || "";
      document.getElementById("gp-days").value = plan.day_suggestion || "";
      document.getElementById("gp-notes").value = plan.notes || "";
      openModal("gym-plan-modal");
      return;
    }

    const delPlan = e.target.closest("[data-gym-del-plan]");
    if (delPlan) {
      const id = delPlan.dataset.gymDelPlan;
      const cardEl = delPlan.closest(".plan-card");
      const ok = await window.atlasUI.confirm({
        title: "Excluir ficha de treino?",
        message: "Os exercícios dessa ficha serão removidos (seu histórico de treinos já feitos permanece salvo).",
      });
      if (!ok) return;
      window.atlasUI.deleteWithUndo({
        label: "Excluindo ficha...",
        cardEl,
        onCommit: async () => {
          await req(`/api/gym/plans/${id}`, { method: "DELETE" });
          await loadGym();
        },
      });
      return;
    }

    const simpleDeletes = [
      ["gymDelEx", "/api/gym/exercises/", "Excluindo exercício...", ".exercise-row"],
      ["gymDelLog", "/api/gym/logs/", "Excluindo treino...", ".item-card"],
      ["gymDelMetric", "/api/gym/metrics/", "Excluindo medição...", ".item-card"],
    ];
    for (const [key, url, label, selector] of simpleDeletes) {
      if (e.target.dataset[key]) {
        const id = e.target.dataset[key];
        const cardEl = e.target.closest(selector);
        window.atlasUI.deleteWithUndo({
          label,
          cardEl,
          onCommit: async () => {
            await req(`${url}${id}`, { method: "DELETE" });
            await loadGym();
          },
        });
        return;
      }
    }
  });

  loadGym();
})();