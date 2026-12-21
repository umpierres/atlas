(() => {
  const prjState = {
    projects: [],
    selectedId: null,
    activeTab: "items", // items, notes, links
    itemStatusFilter: "",
    itemTypeFilter: "",
    templateCache: null,
  };

  const $ = (id) => document.getElementById(id);
  const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);
  const setText = (id, txt) => { const el = $(id); if (el) el.textContent = txt; };
  const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
  const getVal = (id) => $(id)?.value ?? "";
  const setChecked = (id, b) => { const el = $(id); if (el) el.checked = Boolean(b); };
  const getChecked = (id) => Boolean($(id)?.checked);

  const PROJ_STATUS = {
    ideia:        { label: "Ideia",        cls: "pill-neutral" },
    planejando:   { label: "Planejando",   cls: "pill-sky" },
    em_andamento: { label: "Em andamento", cls: "pill-violet" },
    pausado:      { label: "Pausado",      cls: "pill-amber" },
    concluido:    { label: "Concluído",    cls: "pill-sage" },
    arquivado:    { label: "Arquivado",    cls: "pill-neutral" },
  };

  const ITEM_STATUS = {
    ideia:      { label: "Ideia",      cls: "pill-neutral" },
    planejado:  { label: "Planejado",  cls: "pill-sky" },
    fazendo:    { label: "Fazendo",    cls: "pill-amber" },
    feito:      { label: "Feito ✓",    cls: "pill-sage" },
    descartado: { label: "Descartado", cls: "pill-danger" },
  };

  const ITEM_STATUS_CYCLE = ["ideia", "planejado", "fazendo", "feito"];

  const ITEM_TYPE = {
    ideia:    { label: "Ideia",    cls: "pill-violet" },
    feature:  { label: "Feature",  cls: "pill-sky" },
    melhoria: { label: "Melhoria", cls: "pill-sage" },
    bug:      { label: "Bug",      cls: "pill-danger" },
    tarefa:   { label: "Tarefa",   cls: "pill-neutral" },
  };

  const ITEM_PRIORITY = {
    alta:  { label: "Alta",  cls: "pill-coral" },
    media: { label: "Média", cls: "pill-amber" },
    baixa: { label: "Baixa", cls: "pill-neutral" },
  };

  const NOTE_TYPE = {
    decisao:     { label: "Decisão",     cls: "pill-violet" },
    arquitetura: { label: "Arquitetura", cls: "pill-sky" },
    anotacao:    { label: "Anotação",    cls: "pill-neutral" },
    reuniao:     { label: "Reunião",     cls: "pill-amber" },
  };

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtDateBR(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }

  function toast(msg, type = "info") {
    if (window.atlasUI?.toast) {
      window.atlasUI.toast(msg, { type });
    } else if (type === "danger" || type === "warning") {
      alert(msg);
    }
  }

  function openModal(id) {
    $(id)?.classList.remove("hidden");
  }

  function closeModal(id) {
    $(id)?.classList.add("hidden");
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

  // ==================== MODAIS MONTADOS NO BODY ====================

  function mountProjectModals() {
    $("prj-modals-root")?.remove();
    const root = document.createElement("div");
    root.id = "prj-modals-root";
    root.innerHTML = `
      <!-- Modal: Novo / Editar Projeto -->
      <div id="prj-project-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:560px;">
          <div class="fin-modal-header">
            <h2 id="prj-modal-title">Novo Projeto</h2>
            <button type="button" class="modal-close-x" data-close-modal="prj-project-modal">&times;</button>
          </div>
          <form id="prj-project-form" class="form-grid">
            <input type="hidden" id="prj-edit-id" value="" />
            <div class="row-2">
              <div><label for="prj-name">Nome do Projeto</label><input type="text" id="prj-name" placeholder="Ex: Atlas, PyHub, Sistema Clínico..." required /></div>
              <div>
                <label for="prj-status">Status</label>
                <select id="prj-status">
                  <option value="ideia">Ideia</option>
                  <option value="planejando">Planejando</option>
                  <option value="em_andamento" selected>Em andamento</option>
                  <option value="pausado">Pausado</option>
                  <option value="concluido">Concluído</option>
                  <option value="arquivado">Arquivado</option>
                </select>
              </div>
            </div>
            <div class="row-2">
              <div><label for="prj-category">Categoria</label><input type="text" id="prj-category" value="Software" placeholder="Ex: Software, Estudo, Pessoal..." required /></div>
              <div><label for="prj-stack">Stack / Tecnologias (opcional)</label><input type="text" id="prj-stack" placeholder="Ex: FastAPI, Supabase, React..." /></div>
            </div>
            <div class="row-2">
              <div><label for="prj-repo">Repositório (opcional)</label><input type="url" id="prj-repo" placeholder="https://github.com/..." /></div>
              <div><label for="prj-live">Link online / Produção (opcional)</label><input type="url" id="prj-live" placeholder="https://..." /></div>
            </div>
            <div>
              <label for="prj-desc">Descrição / Objetivo</label>
              <textarea id="prj-desc" rows="3" placeholder="Qual problema esse projeto resolve? O que é importante lembrar?"></textarea>
            </div>
            <label class="toggle-box">
              <input type="checkbox" id="prj-pinned" />
              <span>Fixar projeto no topo ★</span>
            </label>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="prj-project-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Projeto</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Novo / Editar Item (Ideia / Feature / Bug) -->
      <div id="prj-item-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:540px;">
          <div class="fin-modal-header">
            <h2 id="prj-item-modal-title">Nova Ideia / Item</h2>
            <button type="button" class="modal-close-x" data-close-modal="prj-item-modal">&times;</button>
          </div>
          <form id="prj-item-form" class="form-grid">
            <input type="hidden" id="pi-edit-id" value="" />
            <div><label for="pi-title">Título</label><input type="text" id="pi-title" placeholder="Ex: Menu mobile recolhível + modo PWA" required /></div>
            <div class="row-3">
              <div>
                <label for="pi-type">Tipo</label>
                <select id="pi-type">
                  <option value="ideia">Ideia</option>
                  <option value="feature">Feature</option>
                  <option value="melhoria">Melhoria</option>
                  <option value="bug">Bug</option>
                  <option value="tarefa">Tarefa</option>
                </select>
              </div>
              <div>
                <label for="pi-priority">Prioridade</label>
                <select id="pi-priority">
                  <option value="alta">Alta</option>
                  <option value="media" selected>Média</option>
                  <option value="baixa">Baixa</option>
                </select>
              </div>
              <div>
                <label for="pi-status">Status</label>
                <select id="pi-status">
                  <option value="ideia">Ideia</option>
                  <option value="planejado">Planejado</option>
                  <option value="fazendo">Fazendo</option>
                  <option value="feito">Feito</option>
                  <option value="descartado">Descartado</option>
                </select>
              </div>
            </div>
            <div class="row-2">
              <div><label for="pi-area">Módulo / Área (opcional)</label><input type="text" id="pi-area" placeholder="Ex: Financeiro, Mobile, Pessoas..." /></div>
              <div><label for="pi-due">Prazo (opcional)</label><input type="date" id="pi-due" /></div>
            </div>
            <div>
              <label for="pi-details">Detalhes / Especificação</label>
              <textarea id="pi-details" rows="4" placeholder="Anote regras, telas afetadas, ideias extras..."></textarea>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="prj-item-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Item</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Nova / Editar Nota do Projeto -->
      <div id="prj-note-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:560px;">
          <div class="fin-modal-header">
            <h2 id="prj-note-modal-title">Nova Nota / Decisão</h2>
            <button type="button" class="modal-close-x" data-close-modal="prj-note-modal">&times;</button>
          </div>
          <form id="prj-note-form" class="form-grid">
            <input type="hidden" id="pn-edit-id" value="" />
            <div class="row-2">
              <div><label for="pn-title">Título</label><input type="text" id="pn-title" placeholder="Ex: Banco na Vercel + Supabase" required /></div>
              <div>
                <label for="pn-type">Tipo</label>
                <select id="pn-type">
                  <option value="decisao">Decisão</option>
                  <option value="arquitetura">Arquitetura</option>
                  <option value="anotacao">Anotação</option>
                  <option value="reuniao">Reunião</option>
                </select>
              </div>
            </div>
            <div>
              <label for="pn-content">Conteúdo</label>
              <textarea id="pn-content" rows="7" placeholder="Registre a decisão, regras de negócio, comandos importantes..."></textarea>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="prj-note-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Nota</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Novo Link do Projeto -->
      <div id="prj-link-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:460px;">
          <div class="fin-modal-header">
            <h2>Adicionar Link ao Projeto</h2>
            <button type="button" class="modal-close-x" data-close-modal="prj-link-modal">&times;</button>
          </div>
          <form id="prj-link-form" class="form-grid">
            <div class="row-2">
              <div><label for="plk-title">Título</label><input type="text" id="plk-title" placeholder="Ex: Painel Vercel, Docs FastAPI..." required /></div>
              <div>
                <label for="plk-category">Categoria</label>
                <select id="plk-category">
                  <option value="Referência">Referência</option>
                  <option value="Infra">Infra / Deploy</option>
                  <option value="Código">Código / Repo</option>
                  <option value="Design">Design / UI</option>
                  <option value="Docs">Documentação</option>
                  <option value="Outro">Outro</option>
                </select>
              </div>
            </div>
            <div><label for="plk-url">URL</label><input type="url" id="plk-url" placeholder="https://..." required /></div>
            <div><label for="plk-notes">Observação (opcional)</label><input type="text" id="plk-notes" placeholder="Detalhes úteis..." /></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="prj-link-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Link</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Ver Estrutura Esperada (JSON Schema / Modelo) -->
      <div id="prj-template-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:680px;">
          <div class="fin-modal-header">
            <h2>Estrutura JSON Esperada (Importar / Exportar)</h2>
            <button type="button" class="modal-close-x" data-close-modal="prj-template-modal">&times;</button>
          </div>
          <div class="form-grid">
            <p class="small muted">
              Use este formato para importar um projeto completo ou adicionar novas ideias/notas em um projeto já existente (itens com o mesmo título não são duplicados).
            </p>
            <div id="prj-template-fields" class="insight-box" style="font-size:0.8rem;"></div>
            <div>
              <div class="item-top" style="margin-bottom:6px;">
                <label style="margin:0;">Exemplo pronto para copiar ou adaptar</label>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="btn-chip" id="prj-copy-template-btn">Copiar JSON</button>
                  <button type="button" class="btn-chip" id="prj-download-template-btn">Baixar modelo .json</button>
                </div>
              </div>
              <pre id="prj-template-json" style="background:#0b0d14; border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:12px; font-size:0.78rem; line-height:1.45; overflow:auto; max-height:300px; color:#e2e8f0; white-space:pre;"></pre>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="prj-template-modal">Fechar</button>
              <button type="button" class="btn-primary" id="prj-go-import-from-tpl">Ir para Importar JSON</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Modal: Importar JSON -->
      <div id="prj-import-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:620px;">
          <div class="fin-modal-header">
            <h2>Importar Projeto / Ideias (JSON)</h2>
            <button type="button" class="modal-close-x" data-close-modal="prj-import-modal">&times;</button>
          </div>
          <form id="prj-import-form" class="form-grid">
            <div class="row-2">
              <div>
                <label for="prj-import-file">Escolher arquivo .json (opcional)</label>
                <input type="file" id="prj-import-file" accept=".json,application/json" />
              </div>
              <div>
                <label for="prj-import-target">Destino da importação</label>
                <select id="prj-import-target">
                  <option value="">Criar novo / Mesclar pelo nome no JSON</option>
                </select>
              </div>
            </div>
            <div>
              <div class="item-top" style="margin-bottom:6px;">
                <label for="prj-import-text" style="margin:0;">Ou cole o JSON aqui</label>
                <button type="button" class="btn-chip" id="prj-import-show-tpl">Ver estrutura esperada</button>
              </div>
              <textarea id="prj-import-text" rows="11" style="font-family:monospace; font-size:0.8rem;" placeholder='{ "name": "Meu Projeto", "items": [ ... ] }' required></textarea>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="prj-import-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Importar Agora</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(root);
  }

  // ==================== CARREGAMENTO ====================

  async function loadProjects(selectId = null) {
    try {
      prjState.projects = await req("/api/projects");
      if (selectId !== null) {
        prjState.selectedId = selectId;
      } else if (prjState.selectedId && !prjState.projects.some((p) => p.id === prjState.selectedId)) {
        prjState.selectedId = prjState.projects[0]?.id || null;
      } else if (!prjState.selectedId && prjState.projects.length) {
        prjState.selectedId = prjState.projects[0].id;
      }
      renderProjects();
    } catch (err) {
      toast(`Projetos: ${err.message}`, "danger");
    }
  }

  function getSelectedProject() {
    return prjState.projects.find((p) => p.id === prjState.selectedId) || null;
  }

  // ==================== RENDERIZAÇÃO ====================

  function renderProjects() {
    const all = prjState.projects;
    const activeCount = all.filter((p) => p.status === "em_andamento").length;
    const allItems = all.flatMap((p) => p.items || []);
    const openItems = allItems.filter((i) => !["feito", "descartado"].includes(i.status));
    const highOpen = openItems.filter((i) => i.priority === "alta").length;
    const doneItems = allItems.filter((i) => i.status === "feito").length;

    setText("prj-kpi-total", String(all.length));
    setText("prj-kpi-total-sub", `${activeCount} em andamento`);
    setText("prj-kpi-open", String(openItems.length));
    setText("prj-kpi-open-sub", `${allItems.length} item(ns) no total`);
    setText("prj-kpi-high", String(highOpen));
    setText("prj-kpi-high-sub", highOpen ? "Foco prioritário" : "Nenhuma urgência aberta");
    setText("prj-kpi-done", String(doneItems));
    setText("prj-kpi-done-sub", allItems.length ? `${Math.round((doneItems / allItems.length) * 100)}% concluído` : "Sem itens ainda");

    renderProjectList();
    renderProjectDetail();
  }

  function renderProjectList() {
    const listEl = $("prj-list");
    if (!listEl) return;

    const q = getVal("prj-search").trim().toLowerCase();
    const st = getVal("prj-filter-status");

    const filtered = prjState.projects.filter((p) => {
      if (st && p.status !== st) return false;
      if (q) {
        const hay = `${p.name} ${p.description || ""} ${p.stack || ""} ${p.category || ""} ${(p.items || []).map((i) => i.title).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<p class="muted small">Nenhum projeto encontrado. Crie um novo ou importe um JSON.</p>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((p) => {
        const isSel = p.id === prjState.selectedId;
        const stInfo = PROJ_STATUS[p.status] || { label: p.status, cls: "pill-neutral" };
        const items = p.items || [];
        const openCnt = items.filter((i) => !["feito", "descartado"].includes(i.status)).length;
        const doneCnt = items.filter((i) => i.status === "feito").length;

        return `
          <div class="item-card column" data-prj-select="${p.id}" style="cursor:pointer; ${isSel ? "border-left:3px solid #7c3aed; background:rgba(124,58,237,0.08);" : ""}">
            <div class="item-top" style="gap:6px;">
              <strong>${p.is_pinned ? "★ " : ""}${esc(p.name)}</strong>
              <span class="pill ${stInfo.cls}">${esc(stInfo.label)}</span>
            </div>
            ${p.description ? `<div class="muted small">${esc(p.description.slice(0, 95))}${p.description.length > 95 ? "…" : ""}</div>` : ""}
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:2px;">
              <span class="pill pill-neutral">${esc(p.category)}</span>
              <span class="pill pill-amber">${openCnt} aberta(s)</span>
              ${doneCnt ? `<span class="pill pill-sage">${doneCnt} feita(s)</span>` : ""}
              ${(p.notes || []).length ? `<span class="pill pill-violet">${p.notes.length} nota(s)</span>` : ""}
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderProjectDetail() {
    const panel = $("prj-detail-panel");
    if (!panel) return;
    const p = getSelectedProject();

    if (!p) {
      panel.innerHTML = `<p class="muted small">Selecione um projeto à esquerda, clique em <strong>+ Novo Projeto</strong> ou use <strong>Importar JSON</strong> para começar.</p>`;
      return;
    }

    const stInfo = PROJ_STATUS[p.status] || { label: p.status, cls: "pill-neutral" };
    const stackPills = (p.stack || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => `<span class="pill pill-neutral">${esc(s)}</span>`)
      .join("");

    const items = p.items || [];
    const notes = p.notes || [];
    const links = p.links || [];
    const openCnt = items.filter((i) => !["feito", "descartado"].includes(i.status)).length;
    const doneCnt = items.filter((i) => i.status === "feito").length;
    const pct = items.length ? Math.round((doneCnt / items.length) * 100) : 0;

    let tabBody = "";
    if (prjState.activeTab === "items") {
      tabBody = renderItemsTab(p);
    } else if (prjState.activeTab === "notes") {
      tabBody = renderNotesTab(p);
    } else {
      tabBody = renderLinksTab(p);
    }

    panel.innerHTML = `
      <div class="item-top" style="gap:10px; flex-wrap:wrap; margin-bottom:10px;">
        <div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <h2 style="margin:0;">${p.is_pinned ? "★ " : ""}${esc(p.name)}</h2>
            <span class="pill ${stInfo.cls}">${esc(stInfo.label)}</span>
            <span class="pill pill-neutral">${esc(p.category)}</span>
          </div>
          ${p.description ? `<p class="muted small" style="margin-top:6px;">${esc(p.description)}</p>` : ""}
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn-chip" data-prj-export="json" title="Baixar backup estruturado em JSON">Exportar JSON</button>
          <button type="button" class="btn-chip" data-prj-export="md" title="Baixar resumo em Markdown">Exportar MD</button>
          <button type="button" class="btn-chip" data-prj-import-into="${p.id}" title="Importar mais ideias/notas neste projeto">+ Importar aqui</button>
          <button type="button" class="btn-chip" data-prj-edit="${p.id}">Editar</button>
          <button type="button" class="btn-delete" data-prj-delete="${p.id}">Excluir</button>
        </div>
      </div>

      ${(stackPills || p.repo_url || p.live_url) ? `
        <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center; margin-bottom:10px;">
          ${stackPills}
          ${p.repo_url ? `<a href="${esc(p.repo_url)}" target="_blank" class="pill pill-violet" style="text-decoration:none;">Repositório ↗</a>` : ""}
          ${p.live_url ? `<a href="${esc(p.live_url)}" target="_blank" class="pill pill-sage" style="text-decoration:none;">Online ↗</a>` : ""}
        </div>
      ` : ""}

      <div style="margin-bottom:12px;">
        <div class="item-top small muted" style="margin-bottom:4px;">
          <span>Progresso do backlog: <strong>${doneCnt}/${items.length}</strong> (${pct}%)</span>
          <span>${openCnt} em aberto</span>
        </div>
        <div class="progress-track"><div class="progress-fill violet" style="width:${pct}%"></div></div>
      </div>

      <div class="subtabs" style="margin-bottom:12px;">
        <button type="button" class="subtab-btn ${prjState.activeTab === "items" ? "active" : ""}" data-prj-subtab="items">Ideias &amp; Backlog (${items.length})</button>
        <button type="button" class="subtab-btn ${prjState.activeTab === "notes" ? "active" : ""}" data-prj-subtab="notes">Notas &amp; Decisões (${notes.length})</button>
        <button type="button" class="subtab-btn ${prjState.activeTab === "links" ? "active" : ""}" data-prj-subtab="links">Links (${links.length})</button>
      </div>

      ${tabBody}
    `;
  }

  function renderItemsTab(p) {
    const items = (p.items || []).filter((i) => {
      if (prjState.itemStatusFilter === "open" && ["feito", "descartado"].includes(i.status)) return false;
      if (prjState.itemStatusFilter && prjState.itemStatusFilter !== "open" && i.status !== prjState.itemStatusFilter) return false;
      if (prjState.itemTypeFilter && i.item_type !== prjState.itemTypeFilter) return false;
      return true;
    });

    const prioOrder = { alta: 0, media: 1, baixa: 2 };
    const stOrder = { fazendo: 0, planejado: 1, ideia: 2, feito: 3, descartado: 4 };
    items.sort((a, b) => {
      const sDiff = (stOrder[a.status] ?? 9) - (stOrder[b.status] ?? 9);
      if (sDiff !== 0) return sDiff;
      return (prioOrder[a.priority] ?? 9) - (prioOrder[b.priority] ?? 9);
    });

    const rowsHtml = items.length
      ? items
          .map((i) => {
            const st = ITEM_STATUS[i.status] || { label: i.status, cls: "pill-neutral" };
            const tp = ITEM_TYPE[i.item_type] || { label: i.item_type, cls: "pill-neutral" };
            const pr = ITEM_PRIORITY[i.priority] || { label: i.priority, cls: "pill-neutral" };
            const isDone = i.status === "feito";

            return `
              <div class="item-card column" style="${isDone ? "opacity:0.65;" : ""}">
                <div class="item-top" style="gap:8px; flex-wrap:wrap;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; min-width:200px;">
                    <button type="button" class="pill clickable-status ${st.cls}" data-pi-cycle-status="${i.id}" data-current="${i.status}" title="Clique para alternar etapa">
                      ${esc(st.label)}
                    </button>
                    <strong style="${isDone ? "text-decoration:line-through;" : ""}">${esc(i.title)}</strong>
                    <span class="pill ${tp.cls}">${esc(tp.label)}</span>
                    <span class="pill ${pr.cls}">${esc(pr.label)}</span>
                    ${i.area ? `<span class="pill pill-neutral">${esc(i.area)}</span>` : ""}
                    ${i.due_date ? `<span class="pill pill-sky">Até ${fmtDateBR(i.due_date)}</span>` : ""}
                  </div>
                  <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    <button type="button" class="btn-chip" data-pi-toggle-done="${i.id}" data-is-done="${isDone ? "1" : "0"}" title="${isDone ? "Reabrir tarefa" : "Marcar tarefa como feita"}" style="${isDone ? "" : "border-color:rgba(34,197,94,0.45); color:#4ade80;"}">
                      ${isDone ? "↺ Reabrir" : "✓ Feita"}
                    </button>
                    <button type="button" class="btn-chip" data-pi-to-pending="${i.id}" title="Mandar para Pendências da tela inicial">
                      ${i.pending_note_id ? "↻ Pendência" : "→ Dashboard"}
                    </button>
                    <button type="button" class="btn-chip" data-pi-edit="${i.id}">Editar</button>
                    <button type="button" class="btn-delete" data-pi-del="${i.id}">Excluir</button>
                  </div>
                </div>
                ${i.details ? `<div class="muted small" style="white-space:pre-wrap;">${esc(i.details)}</div>` : ""}
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhum item encontrado. Adicione uma ideia rápida acima ou importe via JSON.</p>`;

    return `
      <form id="prj-quick-item-form" style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
        <input type="text" id="prj-quick-item-title" placeholder="Capturar ideia rápida para ${esc(p.name)}..." style="flex:1; min-width:200px;" required />
        <select id="prj-quick-item-type" style="width:115px;">
          <option value="ideia">Ideia</option>
          <option value="feature">Feature</option>
          <option value="melhoria">Melhoria</option>
          <option value="bug">Bug</option>
          <option value="tarefa">Tarefa</option>
        </select>
        <select id="prj-quick-item-prio" style="width:105px;">
          <option value="alta">Alta</option>
          <option value="media" selected>Média</option>
          <option value="baixa">Baixa</option>
        </select>
        <button type="submit" class="btn-primary">+ Adicionar</button>
        <button type="button" class="btn-secondary" data-prj-open-item-modal="1">+ Detalhado</button>
      </form>

      <div class="fin-filters" style="margin-bottom:10px;">
        <select id="prj-filter-item-status" style="width:165px;">
          <option value="" ${prjState.itemStatusFilter === "" ? "selected" : ""}>Todos status</option>
          <option value="open" ${prjState.itemStatusFilter === "open" ? "selected" : ""}>Somente em aberto</option>
          <option value="ideia" ${prjState.itemStatusFilter === "ideia" ? "selected" : ""}>Ideia</option>
          <option value="planejado" ${prjState.itemStatusFilter === "planejado" ? "selected" : ""}>Planejado</option>
          <option value="fazendo" ${prjState.itemStatusFilter === "fazendo" ? "selected" : ""}>Fazendo</option>
          <option value="feito" ${prjState.itemStatusFilter === "feito" ? "selected" : ""}>Feito</option>
          <option value="descartado" ${prjState.itemStatusFilter === "descartado" ? "selected" : ""}>Descartado</option>
        </select>
        <select id="prj-filter-item-type" style="width:150px;">
          <option value="" ${prjState.itemTypeFilter === "" ? "selected" : ""}>Todos tipos</option>
          <option value="ideia" ${prjState.itemTypeFilter === "ideia" ? "selected" : ""}>Ideia</option>
          <option value="feature" ${prjState.itemTypeFilter === "feature" ? "selected" : ""}>Feature</option>
          <option value="melhoria" ${prjState.itemTypeFilter === "melhoria" ? "selected" : ""}>Melhoria</option>
          <option value="bug" ${prjState.itemTypeFilter === "bug" ? "selected" : ""}>Bug</option>
          <option value="tarefa" ${prjState.itemTypeFilter === "tarefa" ? "selected" : ""}>Tarefa</option>
        </select>
      </div>

      <div class="stack">${rowsHtml}</div>
    `;
  }

  function renderNotesTab(p) {
    const notes = p.notes || [];
    const listHtml = notes.length
      ? notes
          .map((n) => {
            const nt = NOTE_TYPE[n.note_type] || { label: n.note_type, cls: "pill-neutral" };
            return `
              <div class="item-card column">
                <div class="item-top" style="gap:8px;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <strong>${esc(n.title)}</strong>
                    <span class="pill ${nt.cls}">${esc(nt.label)}</span>
                    <span class="muted small">${fmtDateBR(n.updated_at)}</span>
                  </div>
                  <div style="display:flex; gap:6px;">
                    <button type="button" class="btn-chip" data-pn-edit="${n.id}">Editar</button>
                    <button type="button" class="btn-delete" data-pn-del="${n.id}">Excluir</button>
                  </div>
                </div>
                ${n.content ? `<div class="small muted" style="white-space:pre-wrap; margin-top:4px;">${esc(n.content)}</div>` : ""}
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhuma nota ou decisão registrada neste projeto ainda.</p>`;

    return `
      <div class="item-top" style="margin-bottom:10px;">
        <span class="muted small">Registre arquitetura, decisões técnicas ou anotações do projeto.</span>
        <button type="button" class="btn-primary" data-prj-open-note-modal="1">+ Nova Nota</button>
      </div>
      <div class="stack">${listHtml}</div>
    `;
  }

  function renderLinksTab(p) {
    const links = p.links || [];
    const listHtml = links.length
      ? links
          .map((l) => `
            <div class="item-card">
              <div style="min-width:0;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <a href="${esc(l.url)}" target="_blank" style="font-weight:600; color:inherit;">${esc(l.title)} ↗</a>
                  <span class="pill pill-neutral">${esc(l.category)}</span>
                </div>
                <div class="muted small" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(l.url)}</div>
                ${l.notes ? `<div class="small muted">${esc(l.notes)}</div>` : ""}
              </div>
              <button type="button" class="btn-delete" data-plk-del="${l.id}">Excluir</button>
            </div>
          `)
          .join("")
      : `<p class="muted small">Nenhum link salvo neste projeto ainda.</p>`;

    return `
      <div class="item-top" style="margin-bottom:10px;">
        <span class="muted small">Links de documentação, deploy, banco ou referências.</span>
        <button type="button" class="btn-primary" data-prj-open-link-modal="1">+ Novo Link</button>
      </div>
      <div class="stack">${listHtml}</div>
    `;
  }

  // ==================== ABRIR MODAIS ====================

  function openProjectModal(existing = null) {
    $("prj-project-form")?.reset();
    setVal("prj-edit-id", existing ? String(existing.id) : "");
    setText("prj-modal-title", existing ? `Editar · ${existing.name}` : "Novo Projeto");
    if (existing) {
      setVal("prj-name", existing.name);
      setVal("prj-status", existing.status);
      setVal("prj-category", existing.category || "Software");
      setVal("prj-stack", existing.stack || "");
      setVal("prj-repo", existing.repo_url || "");
      setVal("prj-live", existing.live_url || "");
      setVal("prj-desc", existing.description || "");
      setChecked("prj-pinned", existing.is_pinned);
    } else {
      setVal("prj-category", "Software");
      setVal("prj-status", "em_andamento");
    }
    openModal("prj-project-modal");
    setTimeout(() => $("prj-name")?.focus(), 40);
  }

  function openItemModal(existing = null) {
    $("prj-item-form")?.reset();
    setVal("pi-edit-id", existing ? String(existing.id) : "");
    setText("prj-item-modal-title", existing ? "Editar Item" : "Nova Ideia / Item");
    if (existing) {
      setVal("pi-title", existing.title);
      setVal("pi-type", existing.item_type);
      setVal("pi-priority", existing.priority);
      setVal("pi-status", existing.status);
      setVal("pi-area", existing.area || "");
      setVal("pi-due", existing.due_date || "");
      setVal("pi-details", existing.details || "");
    } else {
      setVal("pi-type", "ideia");
      setVal("pi-priority", "media");
      setVal("pi-status", "ideia");
    }
    openModal("prj-item-modal");
    setTimeout(() => $("pi-title")?.focus(), 40);
  }

  function openNoteModal(existing = null) {
    $("prj-note-form")?.reset();
    setVal("pn-edit-id", existing ? String(existing.id) : "");
    setText("prj-note-modal-title", existing ? "Editar Nota" : "Nova Nota / Decisão");
    if (existing) {
      setVal("pn-title", existing.title);
      setVal("pn-type", existing.note_type);
      setVal("pn-content", existing.content || "");
    }
    openModal("prj-note-modal");
    setTimeout(() => $("pn-title")?.focus(), 40);
  }

  function openLinkModal() {
    $("prj-link-form")?.reset();
    openModal("prj-link-modal");
    setTimeout(() => $("plk-title")?.focus(), 40);
  }

  async function openTemplateModal() {
    try {
      if (!prjState.templateCache) {
        prjState.templateCache = await req("/api/projects/template");
      }
      const { fields, example } = prjState.templateCache;
      const fieldsEl = $("prj-template-fields");
      if (fieldsEl) {
        fieldsEl.innerHTML = Object.entries(fields)
          .map(([k, v]) => {
            const valStr = Array.isArray(v) ? v.map((x) => `<code>${esc(x)}</code>`).join(" · ") : esc(v);
            return `<div style="margin-bottom:4px;"><strong>${esc(k)}:</strong> ${valStr}</div>`;
          })
          .join("");
      }
      setText("prj-template-json", JSON.stringify(example, null, 2));
      openModal("prj-template-modal");
    } catch (err) {
      toast(err.message, "danger");
    }
  }

  function openImportModal(preselectProjectId = null) {
    $("prj-import-form")?.reset();
    const sel = $("prj-import-target");
    if (sel) {
      sel.innerHTML =
        `<option value="">Criar novo / Mesclar pelo nome no JSON</option>` +
        prjState.projects
          .map((p) => `<option value="${p.id}">Mesclar em: ${esc(p.name)}</option>`)
          .join("");
      sel.value = preselectProjectId ? String(preselectProjectId) : "";
    }
    openModal("prj-import-modal");
    setTimeout(() => $("prj-import-text")?.focus(), 40);
  }

  // ==================== EVENTOS ====================

  function bindEvents() {
    on("prj-open-new-btn", "click", () => openProjectModal());
    on("prj-open-template-btn", "click", openTemplateModal);
    on("prj-open-import-btn", "click", () => openImportModal());
    on("prj-search", "input", renderProjectList);
    on("prj-filter-status", "change", renderProjectList);

    on("prj-copy-template-btn", "click", async () => {
      const text = $("prj-template-json")?.textContent || "";
      try {
        await navigator.clipboard.writeText(text);
        toast("Modelo JSON copiado!", "success");
      } catch (_) {
        toast("Não foi possível copiar automaticamente — selecione o texto acima.", "warning");
      }
    });

    on("prj-download-template-btn", "click", () => {
      const text = $("prj-template-json")?.textContent || "{}";
      const blob = new Blob([text], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "modelo_projeto_atlas.json";
      a.click();
      URL.revokeObjectURL(url);
    });

    on("prj-go-import-from-tpl", "click", () => {
      closeModal("prj-template-modal");
      openImportModal(prjState.selectedId);
    });

    on("prj-import-show-tpl", "click", () => {
      closeModal("prj-import-modal");
      openTemplateModal();
    });

    on("prj-import-file", "change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => setVal("prj-import-text", String(reader.result || ""));
      reader.readAsText(file, "utf-8");
    });

    // Submit: Projeto
    on("prj-project-form", "submit", async (e) => {
      e.preventDefault();
      const editId = getVal("prj-edit-id");
      const payload = {
        name: getVal("prj-name").trim(),
        status: getVal("prj-status"),
        category: getVal("prj-category").trim() || "Software",
        stack: getVal("prj-stack").trim() || null,
        repo_url: getVal("prj-repo").trim() || null,
        live_url: getVal("prj-live").trim() || null,
        description: getVal("prj-desc").trim() || null,
        is_pinned: getChecked("prj-pinned"),
      };
      if (!payload.name) return;

      try {
        let saved;
        if (editId) {
          saved = await req(`/api/projects/${editId}`, { method: "PATCH", body: payload });
          toast("Projeto atualizado!", "success");
        } else {
          saved = await req("/api/projects", { method: "POST", body: payload });
          toast("Projeto criado!", "success");
        }
        closeModal("prj-project-modal");
        await loadProjects(saved.id);
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Item detalhado
    on("prj-item-form", "submit", async (e) => {
      e.preventDefault();
      const proj = getSelectedProject();
      if (!proj) return;
      const editId = getVal("pi-edit-id");
      const payload = {
        title: getVal("pi-title").trim(),
        item_type: getVal("pi-type"),
        priority: getVal("pi-priority"),
        status: getVal("pi-status"),
        area: getVal("pi-area").trim() || null,
        due_date: getVal("pi-due") || null,
        details: getVal("pi-details").trim() || null,
      };
      if (!payload.title) return;

      try {
        if (editId) {
          await req(`/api/projects/items/${editId}`, { method: "PATCH", body: payload });
          toast("Item atualizado!", "success");
        } else {
          await req(`/api/projects/${proj.id}/items`, { method: "POST", body: payload });
          toast("Item adicionado!", "success");
        }
        closeModal("prj-item-modal");
        await loadProjects(proj.id);
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Nota
    on("prj-note-form", "submit", async (e) => {
      e.preventDefault();
      const proj = getSelectedProject();
      if (!proj) return;
      const editId = getVal("pn-edit-id");
      const payload = {
        title: getVal("pn-title").trim(),
        note_type: getVal("pn-type"),
        content: getVal("pn-content") || "",
      };
      if (!payload.title) return;

      try {
        if (editId) {
          await req(`/api/projects/notes/${editId}`, { method: "PATCH", body: payload });
          toast("Nota atualizada!", "success");
        } else {
          await req(`/api/projects/${proj.id}/notes`, { method: "POST", body: payload });
          toast("Nota salva!", "success");
        }
        closeModal("prj-note-modal");
        await loadProjects(proj.id);
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Link
    on("prj-link-form", "submit", async (e) => {
      e.preventDefault();
      const proj = getSelectedProject();
      if (!proj) return;
      const payload = {
        title: getVal("plk-title").trim(),
        category: getVal("plk-category"),
        url: getVal("plk-url").trim(),
        notes: getVal("plk-notes").trim() || null,
      };
      if (!payload.title || !payload.url) return;

      try {
        await req(`/api/projects/${proj.id}/links`, { method: "POST", body: payload });
        closeModal("prj-link-modal");
        await loadProjects(proj.id);
        toast("Link adicionado!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Importar JSON
    on("prj-import-form", "submit", async (e) => {
      e.preventDefault();
      const rawText = getVal("prj-import-text").trim();
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (err) {
        toast(`JSON inválido: ${err.message}`, "danger");
        return;
      }

      const targetVal = getVal("prj-import-target");
      try {
        const res = await req("/api/projects/import", {
          method: "POST",
          body: {
            data: parsed,
            target_project_id: targetVal ? Number(targetVal) : null,
            merge_by_name: true,
          },
        });
        closeModal("prj-import-modal");
        await loadProjects(res.project_id);
        toast(
          `${res.created_project ? "Projeto criado" : "Projeto atualizado"}: +${res.added_items} item(ns), +${res.added_notes} nota(s), +${res.added_links} link(s).`,
          "success"
        );
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submits delegados dentro do painel de detalhes (quick item)
    on("projects-view", "submit", async (e) => {
      if (e.target.id === "prj-quick-item-form") {
        e.preventDefault();
        const proj = getSelectedProject();
        if (!proj) return;
        const title = getVal("prj-quick-item-title").trim();
        if (!title) return;
        try {
          await req(`/api/projects/${proj.id}/items`, {
            method: "POST",
            body: {
              title,
              item_type: getVal("prj-quick-item-type") || "ideia",
              priority: getVal("prj-quick-item-prio") || "media",
              status: "ideia",
            },
          });
          await loadProjects(proj.id);
          toast("Ideia salva no projeto!", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
      }
    });

    on("projects-view", "change", (e) => {
      if (e.target.id === "prj-filter-item-status") {
        prjState.itemStatusFilter = e.target.value;
        renderProjectDetail();
      } else if (e.target.id === "prj-filter-item-type") {
        prjState.itemTypeFilter = e.target.value;
        renderProjectDetail();
      }
    });

    // Cliques delegados na view de Projetos
    on("projects-view", "click", async (e) => {
      const selCard = e.target.closest("[data-prj-select]");
      if (selCard) {
        prjState.selectedId = Number(selCard.dataset.prjSelect);
        renderProjectList();
        renderProjectDetail();
        return;
      }

      const subtab = e.target.closest("[data-prj-subtab]");
      if (subtab) {
        prjState.activeTab = subtab.dataset.prjSubtab;
        renderProjectDetail();
        return;
      }

      const expBtn = e.target.closest("[data-prj-export]");
      if (expBtn) {
        const proj = getSelectedProject();
        if (proj) {
          window.location.href = `/api/projects/${proj.id}/export?fmt=${expBtn.dataset.prjExport}`;
        }
        return;
      }

      const impInto = e.target.closest("[data-prj-import-into]");
      if (impInto) {
        openImportModal(Number(impInto.dataset.prjImportInto));
        return;
      }

      const editProj = e.target.closest("[data-prj-edit]");
      if (editProj) {
        const proj = getSelectedProject();
        if (proj) openProjectModal(proj);
        return;
      }

      const delProj = e.target.closest("[data-prj-delete]");
      if (delProj) {
        const proj = getSelectedProject();
        if (!proj) return;
        const ok = await window.atlasUI.confirm({
          title: `Excluir "${proj.name}"?`,
          message: "Todos os itens, notas e links deste projeto serão removidos permanentemente.",
        });
        if (!ok) return;
        try {
          await req(`/api/projects/${proj.id}`, { method: "DELETE" });
          prjState.selectedId = null;
          await loadProjects();
          toast("Projeto excluído.", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      if (e.target.closest("[data-prj-open-item-modal]")) {
        openItemModal();
        return;
      }
      if (e.target.closest("[data-prj-open-note-modal]")) {
        openNoteModal();
        return;
      }
      if (e.target.closest("[data-prj-open-link-modal]")) {
        openLinkModal();
        return;
      }

      const toggleDone = e.target.closest("[data-pi-toggle-done]");
      if (toggleDone) {
        const id = Number(toggleDone.dataset.piToggleDone);
        const wasDone = toggleDone.dataset.isDone === "1";
        const nextStatus = wasDone ? "planejado" : "feito";
        try {
          await req(`/api/projects/items/${id}`, { method: "PATCH", body: { status: nextStatus } });
          await loadProjects(prjState.selectedId);
          toast(wasDone ? "Tarefa reaberta!" : "Tarefa marcada como feita!", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      const cycleItem = e.target.closest("[data-pi-cycle-status]");
      if (cycleItem) {
        const id = Number(cycleItem.dataset.piCycleStatus);
        const cur = cycleItem.dataset.current;
        const idx = ITEM_STATUS_CYCLE.indexOf(cur);
        const next = ITEM_STATUS_CYCLE[(idx + 1) % ITEM_STATUS_CYCLE.length];
        try {
          await req(`/api/projects/items/${id}`, { method: "PATCH", body: { status: next } });
          await loadProjects(prjState.selectedId);
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      const toPending = e.target.closest("[data-pi-to-pending]");
      if (toPending) {
        const id = Number(toPending.dataset.piToPending);
        try {
          const res = await req(`/api/projects/items/${id}/to-pending`, { method: "POST" });
          await loadProjects(prjState.selectedId);
          window.dispatchEvent(new CustomEvent("atlas:data-changed"));
          window.dispatchEvent(new CustomEvent("atlas:notes-refresh"));
          toast(res.updated ? "Pendência no Dashboard atualizada!" : "Enviado para Pendências do Dashboard!", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      const editItem = e.target.closest("[data-pi-edit]");
      if (editItem) {
        const proj = getSelectedProject();
        const item = proj?.items?.find((i) => String(i.id) === editItem.dataset.piEdit);
        if (item) openItemModal(item);
        return;
      }

      const delItem = e.target.closest("[data-pi-del]");
      if (delItem) {
        const id = delItem.dataset.piDel;
        const cardEl = delItem.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo item do projeto...",
          cardEl,
          onCommit: async () => {
            await req(`/api/projects/items/${id}`, { method: "DELETE" });
            await loadProjects(prjState.selectedId);
          },
        });
        return;
      }

      const editNote = e.target.closest("[data-pn-edit]");
      if (editNote) {
        const proj = getSelectedProject();
        const note = proj?.notes?.find((n) => String(n.id) === editNote.dataset.pnEdit);
        if (note) openNoteModal(note);
        return;
      }

      const delNote = e.target.closest("[data-pn-del]");
      if (delNote) {
        const id = delNote.dataset.pnDel;
        const cardEl = delNote.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo nota do projeto...",
          cardEl,
          onCommit: async () => {
            await req(`/api/projects/notes/${id}`, { method: "DELETE" });
            await loadProjects(prjState.selectedId);
          },
        });
        return;
      }

      const delLink = e.target.closest("[data-plk-del]");
      if (delLink) {
        const id = delLink.dataset.plkDel;
        const cardEl = delLink.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo link do projeto...",
          cardEl,
          onCommit: async () => {
            await req(`/api/projects/links/${id}`, { method: "DELETE" });
            await loadProjects(prjState.selectedId);
          },
        });
      }
    });
  }

    let loaded = false;
  function init() {
    mountProjectModals();
    bindEvents();
    window.addEventListener("atlas:view-changed", (e) => {
      if (e.detail?.viewId === "projects-view" && !loaded) {
        loaded = true;
        loadProjects();
      }
    });
  }
})();
