(() => {
  const nowInit = new Date();
  const todayStr = `${nowInit.getFullYear()}-${String(nowInit.getMonth() + 1).padStart(2, "0")}-${String(nowInit.getDate()).padStart(2, "0")}`;
  const ORIGINAL_TITLE = document.title || "Atlas — Personal OS";

  const stdState = {
    summary: null,
    selectedSubjectId: null,
    activeTab: "cards", // cards, blockers, topics, resources, sessions
    topicStatusFilter: "",
    blockerFilter: "open", // open, all, destravado
    cardFilter: "all",     // all, due
    templateCache: null,
    review: {
      queue: [],
      index: 0,
      revealed: false,
      reviewedCount: 0,
      title: "Revisão Ativa",
    },
    timer: {
      mode: "timer", // timer | stopwatch
      durationSec: 25 * 60,
      remainingSec: 25 * 60,
      elapsedSec: 0,
      running: false,
      startedAtMs: null,
      accumulatedSec: 0,
      intervalId: null,
      alarmIntervalId: null,
      alarmRinging: false,
      subjectId: "",
      topicId: "",
    },
  };

  const $ = (id) => document.getElementById(id);
  const on = (id, ev, fn) => $(id)?.addEventListener(ev, fn);
  const setText = (id, txt) => { const el = $(id); if (el) el.textContent = txt; };
  const setVal = (id, v) => { const el = $(id); if (el) el.value = v; };
  const getVal = (id) => $(id)?.value ?? "";
  const setChecked = (id, b) => { const el = $(id); if (el) el.checked = Boolean(b); };
  const getChecked = (id) => Boolean($(id)?.checked);

  const COLOR_BORDER = {
    violet: "#a78bfa",
    sage: "#52c9a6",
    sky: "#56b4f5",
    rose: "#e37ba0",
    coral: "#eb8a67",
    amber: "#e6b45c",
    neutral: "#828298",
  };

  const TOPIC_STATUS = {
    a_estudar: { label: "A estudar",  cls: "pill-neutral" },
    estudando: { label: "Estudando",  cls: "pill-sky" },
    revisar:   { label: "Revisar",    cls: "pill-amber" },
    dominado:  { label: "Dominado ✓", cls: "pill-sage" },
  };
  const TOPIC_CYCLE = ["a_estudar", "estudando", "revisar", "dominado"];

  const PRIORITY_META = {
    alta:  { label: "Alta",  cls: "pill-coral" },
    media: { label: "Média", cls: "pill-amber" },
    baixa: { label: "Baixa", cls: "pill-neutral" },
  };

  const RES_STATUS = {
    fila:      { label: "Na fila",   cls: "pill-neutral" },
    ativo:     { label: "Em uso",    cls: "pill-sky" },
    concluido: { label: "Concluído", cls: "pill-sage" },
  };
  const RES_CYCLE = ["fila", "ativo", "concluido"];

  const MODE_LABELS = {
    manual: "Manual",
    timer: "Foco (Timer)",
    stopwatch: "Cronômetro",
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
    if (!iso) return "—";
    const [y, m, d] = iso.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }

  function fmtHours(totalMins) {
    const m = Math.max(0, Math.round(Number(totalMins || 0)));
    if (m === 0) return "0m";
    const h = Math.floor(m / 60);
    const rem = m % 60;
    if (h === 0) return `${rem}m`;
    if (rem === 0) return `${h}h`;
    return `${h}h ${rem}m`;
  }

  function fmtClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    return hrs > 0 ? `${String(hrs).padStart(2, "0")}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function shiftDateStr(iso, deltaDays) {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(y, m - 1, d + deltaDays);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function toast(msg, type = "info") {
    if (window.atlasUI?.toast) {
      window.atlasUI.toast(msg, { type });
    } else if (type === "danger" || type === "warning") {
      alert(msg);
    }
  }

  const openModal = (id) => $(id)?.classList.remove("hidden");
  const closeModal = (id) => $(id)?.classList.add("hidden");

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

  function getSubjects() {
    return stdState.summary?.subjects || [];
  }

  function getSelectedSubject() {
    return getSubjects().find((s) => s.id === stdState.selectedSubjectId) || null;
  }

  // ==================== ESTILOS & LAYOUT PRÓPRIO DA ABA ESTUDOS ====================

  function mountStylesAndShell() {
    $("std-v2-styles")?.remove();
    const style = document.createElement("style");
    style.id = "std-v2-styles";
    style.textContent = `
      .std-top-deck {
        display: grid;
        grid-template-columns: minmax(290px, 1.15fr) minmax(300px, 1.15fr) minmax(240px, 0.85fr);
        gap: 14px;
        align-items: stretch;
      }
      @media (max-width: 1200px) {
        .std-top-deck { grid-template-columns: 1fr 1fr; }
        .std-review-hub { grid-column: 1 / -1; }
      }
      @media (max-width: 820px) {
        .std-top-deck { grid-template-columns: 1fr; }
      }

      .std-deck-card {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: var(--radius);
        padding: 15px 17px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        min-width: 0;
      }

      .std-rhythm-stats {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 8px;
      }
      .std-mini-stat {
        background: var(--surface-2);
        border: 1px solid var(--border);
        border-radius: 8px;
        padding: 7px 9px;
      }
      .std-mini-stat span {
        display: block;
        font-size: 0.66rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: var(--muted);
        font-weight: 600;
      }
      .std-mini-stat strong {
        font-size: 0.96rem;
        font-variant-numeric: tabular-nums;
      }

      .std-heatmap-wrap {
        overflow-x: auto;
        padding-bottom: 2px;
      }
      .std-heatmap-grid {
        display: grid;
        grid-template-rows: repeat(7, 12px);
        grid-auto-flow: column;
        grid-auto-columns: 12px;
        gap: 3px;
        width: max-content;
      }
      .std-hm-cell {
        width: 12px;
        height: 12px;
        border-radius: 3px;
        background: var(--surface-2);
        border: 1px solid rgba(255,255,255,0.04);
      }
      .std-hm-cell.lv1 { background: rgba(167, 139, 250, 0.28); border-color: rgba(167, 139, 250, 0.35); }
      .std-hm-cell.lv2 { background: rgba(167, 139, 250, 0.52); border-color: rgba(167, 139, 250, 0.55); }
      .std-hm-cell.lv3 { background: rgba(82, 201, 166, 0.68); border-color: rgba(82, 201, 166, 0.72); }
      .std-hm-cell.lv4 { background: #52c9a6; border-color: #6ee7c5; }
      .std-hm-cell.is-today { outline: 1.5px solid #f2f2f8; outline-offset: -1px; }

      .std-subj-bars { display: flex; flex-direction: column; gap: 5px; margin-top: 2px; }
      .std-bar-row { display: grid; grid-template-columns: 95px 1fr 48px; gap: 8px; align-items: center; font-size: 0.75rem; }
      .std-bar-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--text-soft); }
      .std-bar-track { height: 6px; background: var(--bg); border-radius: 999px; overflow: hidden; }
      .std-bar-fill { height: 100%; border-radius: 999px; }

      .std-focus-deck { border-left: 3px solid var(--violet); }
      .std-focus-clock {
        font-size: 2.25rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        letter-spacing: 0.03em;
        line-height: 1;
      }
      .std-preset-btn.active {
        background: var(--violet-soft) !important;
        border-color: var(--violet) !important;
        color: var(--violet) !important;
      }

      .std-review-hub {
        background: linear-gradient(155deg, rgba(167, 139, 250, 0.12), var(--surface) 62%);
        border-color: rgba(167, 139, 250, 0.28);
        justify-content: space-between;
      }
      .std-due-big {
        font-size: 2.1rem;
        font-weight: 700;
        line-height: 1.05;
        font-variant-numeric: tabular-nums;
      }

      /* Player de Flashcards */
      .std-flashcard-stage {
        background: var(--surface-2);
        border: 1.5px solid var(--border-strong);
        border-radius: 14px;
        padding: 24px 20px;
        min-height: 220px;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 14px;
        cursor: pointer;
        transition: border-color 0.15s ease;
      }
      .std-flashcard-stage:hover { border-color: var(--violet); }
      .std-fc-label {
        font-size: 0.68rem;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        color: var(--muted);
        font-weight: 600;
      }
      .std-fc-front {
        font-size: 1.08rem;
        font-weight: 600;
        line-height: 1.5;
        white-space: pre-wrap;
      }
      .std-fc-answer-box {
        border-top: 1px dashed var(--border-strong);
        padding-top: 14px;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .std-fc-back {
        font-size: 0.94rem;
        color: var(--text);
        line-height: 1.55;
        white-space: pre-wrap;
      }
      .std-fc-example {
        background: var(--input-bg);
        border-left: 3px solid var(--sky);
        border-radius: 8px;
        padding: 9px 12px;
        font-size: 0.83rem;
        color: var(--text-soft);
        white-space: pre-wrap;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      }
      .std-rate-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 8px;
      }
      @media (max-width: 560px) {
        .std-rate-grid { grid-template-columns: repeat(2, 1fr); }
        .std-rhythm-stats { grid-template-columns: repeat(2, 1fr); }
      }
      .std-rate-btn {
        border-radius: 10px;
        padding: 10px 8px;
        font-size: 0.82rem;
        font-weight: 600;
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        border: 1px solid transparent;
      }
      .std-rate-btn small { font-size: 0.7rem; font-weight: 500; opacity: 0.8; }
      .std-rate-again { background: var(--danger-soft); color: var(--danger); border-color: rgba(228,108,113,0.4); }
      .std-rate-hard  { background: var(--amber-soft); color: var(--amber); border-color: rgba(230,180,92,0.4); }
      .std-rate-good  { background: var(--sage-soft); color: var(--sage); border-color: rgba(82,201,166,0.4); }
      .std-rate-easy  { background: var(--sky-soft); color: var(--sky); border-color: rgba(86,180,245,0.4); }

      /* Blocker cards */
      .std-blocker-card { border-left: 3px solid var(--coral); }
      .std-blocker-card.is-resolved { border-left-color: var(--sage); opacity: 0.72; }
    `;
    document.head.appendChild(style);

    const view = $("studies-view");
    if (!view) return;
    view.innerHTML = `
      <header class="page-header">
        <div>
          <h1>Estudos &amp; Prática</h1>
          <p class="subtitle">Ritmo visual, foco com alarme, revisão ativa por flashcards e banco de erros/travas.</p>
        </div>
        <div class="date-switcher">
          <button class="btn-secondary" id="std-open-template-btn" type="button">Ver estrutura</button>
          <button class="btn-secondary" id="std-open-import-btn" type="button">Importar JSON</button>
          <button class="btn-secondary" id="std-open-session-btn" type="button">+ Sessão</button>
          <button class="btn-primary" id="std-open-subject-btn" type="button">+ Nova Matéria</button>
        </div>
      </header>

      <!-- PAINEL SUPERIOR: RITMO + FOCO + REVISÃO ATIVA -->
      <div class="std-top-deck">
        <!-- 1. Ritmo & Heatmap -->
        <div class="std-deck-card">
          <div class="item-top">
            <h2 style="margin:0; font-size:0.95rem;">Ritmo &amp; Horas</h2>
            <span class="pill pill-sage" id="std-streak-badge">0 dias seguidos</span>
          </div>
          <div class="std-rhythm-stats">
            <div class="std-mini-stat"><span>Hoje</span><strong id="std-stat-today">0m</strong></div>
            <div class="std-mini-stat"><span>7 dias</span><strong id="std-stat-7d">0m</strong></div>
            <div class="std-mini-stat"><span>30 dias</span><strong id="std-stat-30d">0m</strong></div>
            <div class="std-mini-stat"><span>Total</span><strong id="std-stat-total">0m</strong></div>
          </div>
          <div class="std-heatmap-wrap">
            <div class="std-heatmap-grid" id="std-heatmap"></div>
          </div>
          <div class="std-subj-bars" id="std-subj-bars"></div>
        </div>

        <!-- 2. Modo Foco sempre visível -->
        <div class="std-deck-card std-focus-deck">
          <div class="item-top">
            <div style="display:flex; align-items:center; gap:8px;">
              <h2 style="margin:0; font-size:0.95rem;">Modo Foco</h2>
              <span class="pill pill-violet" id="std-focus-mode-badge">Timer · 25m</span>
            </div>
            <button type="button" class="btn-chip" id="std-focus-test-sound-btn" title="Testar som do alarme">🔔 Som</button>
          </div>

          <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
            <div class="std-focus-clock" id="std-focus-clock">25:00</div>
            <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
              <button type="button" class="btn-chip std-preset-btn" data-focus-preset="15">15m</button>
              <button type="button" class="btn-chip std-preset-btn active" data-focus-preset="25">25m</button>
              <button type="button" class="btn-chip std-preset-btn" data-focus-preset="50">50m</button>
              <button type="button" class="btn-chip std-preset-btn" id="std-focus-sw-btn">Livre</button>
              <input type="number" id="std-focus-custom-min" min="1" max="300" placeholder="min" style="width:58px; padding:4px 6px; font-size:0.76rem;" />
              <button type="button" class="btn-chip" id="std-focus-custom-btn">OK</button>
            </div>
          </div>

          <div class="progress-track" style="margin:0;"><div class="progress-fill violet" id="std-focus-bar" style="width:0%"></div></div>

          <div class="row-2" style="gap:7px;">
            <select id="std-focus-subject" style="padding:7px 9px; font-size:0.82rem;"></select>
            <select id="std-focus-topic-select" style="padding:7px 9px; font-size:0.82rem;">
              <option value="">Assunto livre</option>
            </select>
          </div>
          <input type="text" id="std-focus-topic-text" placeholder="O que vai praticar agora? (opcional)" style="padding:7px 9px; font-size:0.82rem;" />

          <div style="display:flex; gap:7px; flex-wrap:wrap; margin-top:auto;">
            <button type="button" class="btn-primary" id="std-focus-start-btn" style="flex:1;">Iniciar Foco</button>
            <button type="button" class="btn-secondary" id="std-focus-reset-btn">Zerar</button>
            <button type="button" class="btn-save hidden" id="std-focus-finish-btn">✓ Finalizar e Salvar</button>
            <button type="button" class="btn-delete hidden" id="std-focus-stop-alarm-btn">🔇 Parar</button>
          </div>
        </div>

        <!-- 3. Fila de Revisão Ativa (Flashcards) -->
        <div class="std-deck-card std-review-hub">
          <div>
            <div class="item-top" style="margin-bottom:6px;">
              <h2 style="margin:0; font-size:0.95rem;">Revisão Ativa</h2>
              <span class="pill pill-amber" id="std-open-blockers-badge">0 travas</span>
            </div>
            <div class="std-due-big" id="std-due-count">0</div>
            <div class="small muted" id="std-due-sub" style="margin-top:4px;">Nenhum card para revisar hoje.</div>
          </div>

          <div class="stack" style="gap:6px;">
            <button type="button" class="btn-primary" id="std-start-global-review-btn" style="width:100%;">▶ Revisar Fila de Hoje</button>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn-secondary" id="std-quick-new-card-btn" style="flex:1;">+ Flashcard</button>
              <button type="button" class="btn-secondary" id="std-quick-new-blocker-btn" style="flex:1;">+ Trava</button>
            </div>
          </div>
        </div>
      </div>

      <!-- SPLIT VIEW: MATÉRIAS (ESQUERDA) + ÁREA DE PRÁTICA (DIREITA) -->
      <div class="people-split">
        <div class="panel">
          <div class="form-grid" style="margin-bottom:12px; gap:8px;">
            <input type="text" id="std-search" placeholder="Buscar matéria, área ou tópico..." />
            <select id="std-filter-area">
              <option value="">Todas as áreas</option>
            </select>
          </div>
          <div id="std-subjects-list" class="stack"></div>
        </div>

        <div class="panel" id="std-detail-panel">
          <p class="muted small">Selecione uma matéria à esquerda, crie uma nova ou importe um JSON para começar.</p>
        </div>
      </div>
    `;
  }

  // ==================== MODAIS MONTADOS NO BODY ====================

  function mountStudyModals() {
    $("std-modals-root")?.remove();
    const root = document.createElement("div");
    root.id = "std-modals-root";
    root.innerHTML = `
      <!-- Modal: Player de Revisão Ativa (Flashcards) -->
      <div id="std-review-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:600px;">
          <div class="fin-modal-header">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h2 id="std-rev-title">Revisão Ativa</h2>
              <span class="pill pill-violet" id="std-rev-counter">0 / 0</span>
            </div>
            <button type="button" class="modal-close-x" data-close-modal="std-review-modal">&times;</button>
          </div>
          <div class="progress-track" style="margin-bottom:14px;">
            <div class="progress-fill violet" id="std-rev-progress" style="width:0%"></div>
          </div>
          <div id="std-rev-body"></div>
        </div>
      </div>

      <!-- Modal: Nova / Editar Matéria -->
      <div id="std-subject-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:500px;">
          <div class="fin-modal-header">
            <h2 id="std-subj-modal-title">Nova Matéria</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-subject-modal">&times;</button>
          </div>
          <form id="std-subject-form" class="form-grid">
            <input type="hidden" id="ss-edit-id" value="" />
            <div class="row-2">
              <div><label for="ss-name">Matéria</label><input type="text" id="ss-name" placeholder="Ex: Python, Mandarim, Inglês, Matemática..." required /></div>
              <div>
                <label for="ss-area">Área</label>
                <input type="text" id="ss-area" list="ss-area-list" value="Geral" required />
                <datalist id="ss-area-list">
                  <option value="Programação"></option>
                  <option value="Idiomas"></option>
                  <option value="Matemática"></option>
                  <option value="Linguística & Escrita"></option>
                  <option value="Carreira / Tech"></option>
                  <option value="Geral"></option>
                </datalist>
              </div>
            </div>
            <div class="row-2">
              <div>
                <label for="ss-color">Cor</label>
                <select id="ss-color">
                  <option value="violet">Lilás</option>
                  <option value="sky">Azul</option>
                  <option value="sage">Verde</option>
                  <option value="rose">Rosé</option>
                  <option value="coral">Coral</option>
                  <option value="amber">Âmbar</option>
                  <option value="neutral">Neutro</option>
                </select>
              </div>
              <div>
                <label for="ss-target">Meta semanal (min — opcional)</label>
                <input type="number" min="0" id="ss-target" value="0" />
              </div>
            </div>
            <div><label for="ss-desc">Objetivo (opcional)</label><textarea id="ss-desc" rows="2" placeholder="Qual o foco prático dessa matéria?"></textarea></div>
            <label class="toggle-box"><input type="checkbox" id="ss-pinned" /><span>Fixar matéria no topo ★</span></label>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-subject-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Matéria</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Novo / Editar Flashcard -->
      <div id="std-card-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:560px;">
          <div class="fin-modal-header">
            <h2 id="std-card-modal-title">Novo Flashcard</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-card-modal">&times;</button>
          </div>
          <form id="std-card-form" class="form-grid">
            <input type="hidden" id="sc-edit-id" value="" />
            <div class="row-2">
              <div><label for="sc-subject">Matéria</label><select id="sc-subject" required></select></div>
              <div><label for="sc-tag">Tag / Módulo (opcional)</label><input type="text" id="sc-tag" placeholder="Ex: Pinyin, Frações, SQL..." /></div>
            </div>
            <div>
              <label for="sc-front">Frente (Pergunta, Conceito, Palavra ou Trecho)</label>
              <textarea id="sc-front" rows="3" placeholder="Ex: Quando usar LEFT JOIN vs INNER JOIN?" required></textarea>
            </div>
            <div>
              <label for="sc-back">Verso (Resposta direta com suas palavras)</label>
              <textarea id="sc-back" rows="3" placeholder="Ex: INNER traz só quem tem par nas duas tabelas; LEFT mantém tudo da tabela da esquerda..." required></textarea>
            </div>
            <div>
              <label for="sc-example">Exemplo real ou contraexemplo (opcional)</label>
              <textarea id="sc-example" rows="2" placeholder="Ex: SELECT ... FROM clientes LEFT JOIN pedidos ON ..."></textarea>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-card-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Flashcard</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Nova / Editar Trava / Erro -->
      <div id="std-blocker-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:540px;">
          <div class="fin-modal-header">
            <h2 id="std-blocker-modal-title">Registrar Trava / Erro</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-blocker-modal">&times;</button>
          </div>
          <form id="std-blocker-form" class="form-grid">
            <input type="hidden" id="sb-edit-id" value="" />
            <div class="row-2">
              <div><label for="sb-subject">Matéria</label><select id="sb-subject" required></select></div>
              <div>
                <label for="sb-status">Status</label>
                <select id="sb-status">
                  <option value="aberto">Ainda travado</option>
                  <option value="destravado">Destravado ✓</option>
                </select>
              </div>
            </div>
            <div><label for="sb-title">O que travou / erro recorrente</label><input type="text" id="sb-title" placeholder="Ex: Confundo tom 2 e tom 3 no Mandarim / Erro de sinal em fração negativa" required /></div>
            <div><label for="sb-symptom">Onde eu erro / o que confunde (opcional)</label><textarea id="sb-symptom" rows="2" placeholder="Descreva o erro ou exemplo onde travou..."></textarea></div>
            <div><label for="sb-resolution">Por que acontece / Como destravar (opcional)</label><textarea id="sb-resolution" rows="3" placeholder="Quando descobrir a lógica certa, registre aqui..."></textarea></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-blocker-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Trava</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Novo / Editar Tópico -->
      <div id="std-topic-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:500px;">
          <div class="fin-modal-header">
            <h2 id="std-topic-modal-title">Novo Tópico</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-topic-modal">&times;</button>
          </div>
          <form id="std-topic-form" class="form-grid">
            <input type="hidden" id="st-edit-id" value="" />
            <div><label for="st-title">Tópico / Assunto</label><input type="text" id="st-title" placeholder="Ex: List Comprehension, Tons, Frações..." required /></div>
            <div class="row-3">
              <div><label for="st-module">Módulo / Sub-área</label><input type="text" id="st-module" placeholder="Ex: Fundamentos" /></div>
              <div>
                <label for="st-status">Status</label>
                <select id="st-status">
                  <option value="a_estudar">A estudar</option>
                  <option value="estudando">Estudando</option>
                  <option value="revisar">Revisar</option>
                  <option value="dominado">Dominado</option>
                </select>
              </div>
              <div>
                <label for="st-priority">Prioridade</label>
                <select id="st-priority">
                  <option value="alta">Alta</option>
                  <option value="media" selected>Média</option>
                  <option value="baixa">Baixa</option>
                </select>
              </div>
            </div>
            <div><label for="st-notes">Observações</label><textarea id="st-notes" rows="2"></textarea></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-topic-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Tópico</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Novo Material -->
      <div id="std-resource-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:480px;">
          <div class="fin-modal-header">
            <h2>Adicionar Material / Link</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-resource-modal">&times;</button>
          </div>
          <form id="std-resource-form" class="form-grid">
            <div class="row-2">
              <div><label for="sr-title">Título</label><input type="text" id="sr-title" placeholder="Ex: Docs Python, Curso..." required /></div>
              <div>
                <label for="sr-type">Tipo</label>
                <select id="sr-type">
                  <option value="Curso">Curso</option>
                  <option value="Documentação">Documentação</option>
                  <option value="Vídeo">Vídeo / Playlist</option>
                  <option value="Livro">Livro / PDF</option>
                  <option value="Exercícios">Exercícios</option>
                  <option value="Artigo">Artigo</option>
                  <option value="Link">Link</option>
                </select>
              </div>
            </div>
            <div class="row-2">
              <div><label for="sr-url">URL (opcional)</label><input type="url" id="sr-url" placeholder="https://..." /></div>
              <div>
                <label for="sr-status">Status</label>
                <select id="sr-status">
                  <option value="ativo" selected>Em uso</option>
                  <option value="fila">Na fila</option>
                  <option value="concluido">Concluído</option>
                </select>
              </div>
            </div>
            <div><label for="sr-notes">Observação (opcional)</label><input type="text" id="sr-notes" placeholder="Onde parei..." /></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-resource-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Material</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Registrar Sessão (+ Captura rápida de Flashcard ou Trava!) -->
      <div id="std-session-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:540px;">
          <div class="fin-modal-header">
            <h2>Registrar Sessão de Estudo</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-session-modal">&times;</button>
          </div>
          <form id="std-session-form" class="form-grid">
            <input type="hidden" id="ses-mode" value="manual" />
            <div class="row-2">
              <div><label for="ses-subject">Matéria</label><select id="ses-subject" required></select></div>
              <div><label for="ses-topic-id">Tópico da trilha (opcional)</label><select id="ses-topic-id"></select></div>
            </div>
            <div class="row-2">
              <div><label for="ses-date">Data</label><input type="date" id="ses-date" required /></div>
              <div><label for="ses-duration">Duração (min)</label><input type="number" min="1" max="1440" id="ses-duration" value="25" required /></div>
            </div>
            <div><label for="ses-topic-text">O que você praticou</label><input type="text" id="ses-topic-text" placeholder="Ex: 10 exercícios de frações, revisão de tons..." required /></div>

            <div class="dossier-box" style="display:flex; flex-direction:column; gap:10px;">
              <div>
                <label for="ses-capture-mode" style="margin-bottom:4px;">Fixar algo desta sessão? (sem precisar escrever textão)</label>
                <select id="ses-capture-mode">
                  <option value="none">Só registrar o tempo</option>
                  <option value="card">+ Criar 1 Flashcard (Pergunta → Resposta)</option>
                  <option value="blocker">+ Anotar 1 Trava / Erro que apareceu</option>
                </select>
              </div>
              <div id="ses-cap-card-fields" class="form-grid hidden" style="gap:8px;">
                <input type="text" id="ses-cap-front" placeholder="Pergunta / Conceito (frente do card)" />
                <textarea id="ses-cap-back" rows="2" placeholder="Resposta direta (verso do card)"></textarea>
                <input type="text" id="ses-cap-example" placeholder="Exemplo curto (opcional)" />
              </div>
              <div id="ses-cap-blocker-fields" class="form-grid hidden" style="gap:8px;">
                <input type="text" id="ses-cap-bl-title" placeholder="O que travou ou deu erro?" />
                <input type="text" id="ses-cap-bl-res" placeholder="Pista ou solução (se já descobriu — opcional)" />
              </div>
            </div>

            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-session-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Sessão</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Ver Estrutura Esperada -->
      <div id="std-template-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:680px;">
          <div class="fin-modal-header">
            <h2>Estrutura JSON Esperada (Estudos)</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-template-modal">&times;</button>
          </div>
          <div class="form-grid">
            <p class="small muted">
              Importe uma matéria completa ou adicione novos tópicos, flashcards, travas e materiais em uma matéria já existente sem duplicar.
            </p>
            <div id="std-template-fields" class="insight-box" style="font-size:0.8rem;"></div>
            <div>
              <div class="item-top" style="margin-bottom:6px;">
                <label style="margin:0;">Modelo pronto</label>
                <div style="display:flex; gap:6px; flex-wrap:wrap;">
                  <button type="button" class="btn-chip" id="std-copy-template-btn">Copiar JSON</button>
                  <button type="button" class="btn-chip" id="std-download-template-btn">Baixar modelo .json</button>
                </div>
              </div>
              <pre id="std-template-json" style="background:#0b0d14; border:1px solid rgba(255,255,255,0.08); border-radius:10px; padding:12px; font-size:0.78rem; line-height:1.45; overflow:auto; max-height:290px; color:#e2e8f0; white-space:pre;"></pre>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-template-modal">Fechar</button>
              <button type="button" class="btn-primary" id="std-go-import-from-tpl">Ir para Importar JSON</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Modal: Importar JSON -->
      <div id="std-import-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:620px;">
          <div class="fin-modal-header">
            <h2>Importar Matéria / Baralho (JSON)</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-import-modal">&times;</button>
          </div>
          <form id="std-import-form" class="form-grid">
            <div class="row-2">
              <div>
                <label for="std-import-file">Escolher arquivo .json (opcional)</label>
                <input type="file" id="std-import-file" accept=".json,application/json" />
              </div>
              <div>
                <label for="std-import-target">Destino da importação</label>
                <select id="std-import-target">
                  <option value="">Criar nova / Mesclar pelo nome no JSON</option>
                </select>
              </div>
            </div>
            <div>
              <div class="item-top" style="margin-bottom:6px;">
                <label for="std-import-text" style="margin:0;">Ou cole o JSON aqui</label>
                <button type="button" class="btn-chip" id="std-import-show-tpl">Ver estrutura</button>
              </div>
              <textarea id="std-import-text" rows="11" style="font-family:monospace; font-size:0.8rem;" placeholder='{ "name": "Python", "topics": [...], "cards": [...] }' required></textarea>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-import-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Importar Agora</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(root);
  }

  // ==================== ALARME SONORO (WEB AUDIO API) ====================

  let audioCtx = null;

  function playChimeOnce() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      [587.33, 880.0, 1174.66].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.18);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.18 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.18 + 0.65);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.18);
        osc.stop(now + idx * 0.18 + 0.7);
      });
    } catch (_) {}
  }

  function startAlarm() {
    stopAlarm();
    stdState.timer.alarmRinging = true;
    playChimeOnce();
    let count = 1;
    stdState.timer.alarmIntervalId = setInterval(() => {
      if (!stdState.timer.alarmRinging || count >= 6) {
        stopAlarm();
        return;
      }
      playChimeOnce();
      count += 1;
    }, 2200);

    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Atlas — Foco concluído!", {
          body: "Seu bloco terminou. Registre o tempo ou crie um flashcard rápido.",
        });
      }
    } catch (_) {}
    updateFocusUI();
  }

  function stopAlarm() {
    stdState.timer.alarmRinging = false;
    if (stdState.timer.alarmIntervalId) {
      clearInterval(stdState.timer.alarmIntervalId);
      stdState.timer.alarmIntervalId = null;
    }
    updateFocusUI();
  }

  // ==================== MOTOR DO MODO FOCO ====================

  function getCurrentElapsedSec() {
    const t = stdState.timer;
    if (!t.running || !t.startedAtMs) return t.accumulatedSec;
    return t.accumulatedSec + Math.floor((Date.now() - t.startedAtMs) / 1000);
  }

  function tickFocus() {
    const t = stdState.timer;
    const elapsed = getCurrentElapsedSec();
    t.elapsedSec = elapsed;

    if (t.mode === "timer") {
      t.remainingSec = Math.max(0, t.durationSec - elapsed);
      document.title = `⏱ ${fmtClock(t.remainingSec)} · Atlas`;
      if (t.remainingSec <= 0) {
        pauseFocus();
        t.remainingSec = 0;
        t.accumulatedSec = t.durationSec;
        t.elapsedSec = t.durationSec;
        document.title = `🔔 Tempo esgotado · Atlas`;
        toast("Bloco de foco concluído! Clique em 'Finalizar e Salvar'.", "success");
        startAlarm();
        return;
      }
    } else {
      document.title = `⏱ ${fmtClock(elapsed)} · Atlas`;
    }
    updateFocusClockOnly();
  }

  function startFocus() {
    const t = stdState.timer;
    stopAlarm();
    if (t.running) return;
    if (t.mode === "timer" && t.remainingSec <= 0) {
      t.accumulatedSec = 0;
      t.elapsedSec = 0;
      t.remainingSec = t.durationSec;
    }
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
    t.running = true;
    t.startedAtMs = Date.now();
    t.intervalId = setInterval(tickFocus, 500);
    tickFocus();
    updateFocusUI();
  }

  function pauseFocus() {
    const t = stdState.timer;
    if (!t.running) return;
    t.accumulatedSec = getCurrentElapsedSec();
    t.elapsedSec = t.accumulatedSec;
    if (t.mode === "timer") {
      t.remainingSec = Math.max(0, t.durationSec - t.accumulatedSec);
    }
    t.running = false;
    t.startedAtMs = null;
    if (t.intervalId) {
      clearInterval(t.intervalId);
      t.intervalId = null;
    }
    document.title = ORIGINAL_TITLE;
    updateFocusUI();
  }

  function resetFocus() {
    pauseFocus();
    stopAlarm();
    const t = stdState.timer;
    t.accumulatedSec = 0;
    t.elapsedSec = 0;
    t.remainingSec = t.durationSec;
    document.title = ORIGINAL_TITLE;
    updateFocusUI();
  }

  function setFocusPreset(minutes, mode = "timer") {
    pauseFocus();
    stopAlarm();
    const t = stdState.timer;
    t.mode = mode;
    t.durationSec = Math.max(1, Number(minutes || 25)) * 60;
    t.accumulatedSec = 0;
    t.elapsedSec = 0;
    t.remainingSec = t.durationSec;
    updateFocusUI();
  }

  function updateFocusClockOnly() {
    const t = stdState.timer;
    setText("std-focus-clock", t.mode === "timer" ? fmtClock(t.remainingSec) : fmtClock(t.elapsedSec));
    const bar = $("std-focus-bar");
    if (bar) {
      const pct = t.mode === "timer" && t.durationSec > 0
        ? Math.min(100, Math.round((t.elapsedSec / t.durationSec) * 100))
        : Math.min(100, Math.round(((t.elapsedSec % 3600) / 3600) * 100));
      bar.style.width = `${pct}%`;
    }
  }

  function updateFocusUI() {
    const t = stdState.timer;
    updateFocusClockOnly();

    const badge = $("std-focus-mode-badge");
    if (badge) {
      badge.textContent = t.alarmRinging
        ? "🔔 Alarme!"
        : t.running
        ? (t.mode === "timer" ? "Em foco" : "Cronometrando")
        : (t.mode === "timer" ? `Timer · ${Math.round(t.durationSec / 60)}m` : "Livre");
      badge.className = `pill ${t.alarmRinging ? "pill-danger" : t.running ? "pill-sage" : "pill-violet"}`;
    }

    const startBtn = $("std-focus-start-btn");
    if (startBtn) {
      startBtn.textContent = t.running ? "Pausar" : (t.elapsedSec > 0 ? "Continuar" : "Iniciar Foco");
    }

    $("std-focus-stop-alarm-btn")?.classList.toggle("hidden", !t.alarmRinging);
    $("std-focus-finish-btn")?.classList.toggle("hidden", t.elapsedSec < 30 && !t.running);

    document.querySelectorAll("[data-focus-preset]").forEach((btn) => {
      const mins = Number(btn.dataset.focusPreset);
      btn.classList.toggle("active", t.mode === "timer" && t.durationSec === mins * 60);
    });
    $("std-focus-sw-btn")?.classList.toggle("active", t.mode === "stopwatch");
  }

  function syncFocusSelectors() {
    const subjSel = $("std-focus-subject");
    if (!subjSel) return;
    const subjects = getSubjects();
    const prevSubj = stdState.timer.subjectId || (stdState.selectedSubjectId ? String(stdState.selectedSubjectId) : "");

    subjSel.innerHTML = subjects.length
      ? subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("")
      : `<option value="">Crie uma matéria</option>`;

    if (prevSubj && subjects.some((s) => String(s.id) === String(prevSubj))) {
      subjSel.value = String(prevSubj);
      stdState.timer.subjectId = String(prevSubj);
    } else if (subjects[0]) {
      subjSel.value = String(subjects[0].id);
      stdState.timer.subjectId = String(subjects[0].id);
    }
    syncFocusTopicsForSubject(subjSel.value);
  }

  function syncFocusTopicsForSubject(subjectId) {
    const topicSel = $("std-focus-topic-select");
    if (!topicSel) return;
    const subj = getSubjects().find((s) => String(s.id) === String(subjectId));
    const topics = (subj?.topics || []).filter((t) => t.status !== "dominado");
    topicSel.innerHTML =
      `<option value="">Assunto livre</option>` +
      topics.map((t) => `<option value="${t.id}">${t.module_name ? `[${esc(t.module_name)}] ` : ""}${esc(t.title)}</option>`).join("");
    if (stdState.timer.topicId && topics.some((t) => String(t.id) === String(stdState.timer.topicId))) {
      topicSel.value = String(stdState.timer.topicId);
    }
  }

  function finishFocusAndOpenLog() {
    const t = stdState.timer;
    pauseFocus();
    stopAlarm();
    const mins = Math.max(1, Math.round(t.elapsedSec / 60));
    const subjId = getVal("std-focus-subject") || (stdState.selectedSubjectId ? String(stdState.selectedSubjectId) : "");
    const topicId = getVal("std-focus-topic-select");
    let topicTitle = getVal("std-focus-topic-text").trim();

    if (!topicTitle && topicId) {
      const subj = getSubjects().find((s) => String(s.id) === String(subjId));
      const tp = subj?.topics?.find((x) => String(x.id) === String(topicId));
      if (tp) topicTitle = tp.title;
    }

    openSessionModal({
      subject_id: subjId,
      topic_id: topicId,
      duration_minutes: mins,
      topic_studied: topicTitle || "Sessão de foco",
      mode: t.mode === "stopwatch" ? "stopwatch" : "timer",
      suggestCard: true,
    });
  }

  // ==================== PLAYER DE REVISÃO ATIVA (FLASHCARDS) ====================

  function startReviewSession(cards, title = "Revisão Ativa") {
    if (!cards || !cards.length) {
      toast("Nenhum card disponível para revisar agora.", "info");
      return;
    }
    stdState.review = {
      queue: [...cards],
      index: 0,
      revealed: false,
      reviewedCount: 0,
      title,
    };
    setText("std-rev-title", title);
    renderReviewModal();
    openModal("std-review-modal");
  }

  function renderReviewModal() {
    const r = stdState.review;
    const total = r.queue.length;
    const body = $("std-rev-body");
    if (!body) return;

    if (r.index >= total) {
      setText("std-rev-counter", `${total} / ${total}`);
      const prog = $("std-rev-progress");
      if (prog) prog.style.width = "100%";
      body.innerHTML = `
        <div style="text-align:center; padding:26px 10px; display:flex; flex-direction:column; align-items:center; gap:12px;">
          <div style="font-size:2rem;">✓</div>
          <h3 style="margin:0;">Sessão de revisão concluída!</h3>
          <p class="small muted">Você revisou <strong>${r.reviewedCount}</strong> card(s). As próximas revisões foram reagendadas automaticamente.</p>
          <button type="button" class="btn-primary" data-close-modal="std-review-modal">Fechar</button>
        </div>
      `;
      return;
    }

    const card = r.queue[r.index];
    setText("std-rev-counter", `${r.index + 1} / ${total}`);
    const prog = $("std-rev-progress");
    if (prog) prog.style.width = `${Math.round((r.index / total) * 100)}%`;

    const subjAccent = COLOR_BORDER[card.subject_color] || COLOR_BORDER.violet;

    body.innerHTML = `
      <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
        ${card.subject_name ? `<span class="pill pill-violet" style="border:1px solid ${subjAccent};">${esc(card.subject_name)}</span>` : ""}
        ${card.tag ? `<span class="pill pill-neutral">${esc(card.tag)}</span>` : ""}
        <span class="muted small" style="margin-left:auto;">Intervalo atual: ${card.interval_days || 0}d</span>
      </div>

      <div class="std-flashcard-stage" id="std-fc-stage">
        <div>
          <div class="std-fc-label">Pergunta / Conceito</div>
          <div class="std-fc-front">${esc(card.front)}</div>
        </div>

        ${
          r.revealed
            ? `
              <div class="std-fc-answer-box">
                <div>
                  <div class="std-fc-label" style="color:var(--sage);">Resposta</div>
                  <div class="std-fc-back">${esc(card.back)}</div>
                </div>
                ${card.example ? `<div><div class="std-fc-label" style="color:var(--sky); margin-bottom:4px;">Exemplo</div><div class="std-fc-example">${esc(card.example)}</div></div>` : ""}
              </div>
            `
            : `<div class="muted small" style="margin-top:8px;">Tente lembrar antes de virar · clique no card ou aperte <strong>Espaço</strong></div>`
        }
      </div>

      <div style="margin-top:14px;">
        ${
          !r.revealed
            ? `<button type="button" class="btn-primary" id="std-rev-reveal-btn" style="width:100%; padding:11px;">Mostrar Resposta (Espaço)</button>`
            : `
              <div class="small muted" style="text-align:center; margin-bottom:8px;">Como foi lembrar disso? (atalhos 1 a 4)</div>
              <div class="std-rate-grid">
                <button type="button" class="std-rate-btn std-rate-again" data-rev-rate="again"><span>1 · Errei</span><small>Amanhã</small></button>
                <button type="button" class="std-rate-btn std-rate-hard" data-rev-rate="hard"><span>2 · Difícil</span><small>Logo</small></button>
                <button type="button" class="std-rate-btn std-rate-good" data-rev-rate="good"><span>3 · Lembrei</span><small>Normal</small></button>
                <button type="button" class="std-rate-btn std-rate-easy" data-rev-rate="easy"><span>4 · Fácil</span><small>Mais longe</small></button>
              </div>
            `
        }
      </div>
    `;
  }

  async function submitCardReview(rating) {
    const r = stdState.review;
    const card = r.queue[r.index];
    if (!card) return;
    try {
      await req(`/api/studies/cards/${card.id}/review`, {
        method: "POST",
        body: { rating },
      });
      r.reviewedCount += 1;
      r.index += 1;
      r.revealed = false;
      renderReviewModal();
      loadStudies(stdState.selectedSubjectId);
    } catch (err) {
      toast(err.message, "danger");
    }
  }

  // ==================== CARREGAMENTO & RENDERIZAÇÃO ====================

  async function loadStudies(selectId = null) {
    try {
      const summary = await req("/api/studies/summary");
      stdState.summary = summary;
      const subjects = summary.subjects || [];
      if (selectId !== null) {
        stdState.selectedSubjectId = selectId;
      } else if (stdState.selectedSubjectId && !subjects.some((s) => s.id === stdState.selectedSubjectId)) {
        stdState.selectedSubjectId = subjects[0]?.id || null;
      } else if (!stdState.selectedSubjectId && subjects.length) {
        stdState.selectedSubjectId = subjects[0].id;
      }
      renderStudies();
    } catch (err) {
      toast(`Estudos: ${err.message}`, "danger");
    }
  }

  function renderStudies() {
    const s = stdState.summary;
    if (!s) return;

    // 1. Deck Ritmo & Horas
    setText("std-stat-today", fmtHours(s.minutes_today));
    setText("std-stat-7d", fmtHours(s.minutes_7d));
    setText("std-stat-30d", fmtHours(s.minutes_30d));
    setText("std-stat-total", fmtHours(s.total_minutes));

    const streakBadge = $("std-streak-badge");
    if (streakBadge) {
      streakBadge.textContent = s.streak_days > 0
        ? `🔥 ${s.streak_days} dia${s.streak_days > 1 ? "s" : ""} seguidos`
        : `${s.days_studied_30d} dia(s) no mês`;
      streakBadge.className = `pill ${s.streak_days > 0 ? "pill-sage" : "pill-neutral"}`;
    }

    renderHeatmap(s.daily_minutes || {});
    renderSubjectBars(s.subjects || []);

    // 2. Deck Revisão Ativa
    setText("std-due-count", String(s.due_cards_count));
    const dueEl = $("std-due-count");
    if (dueEl) {
      dueEl.className = `std-due-big ${s.due_cards_count > 0 ? "val-pos" : ""}`;
    }
    setText(
      "std-due-sub",
      s.due_cards_count > 0
        ? `${s.due_cards_count} card(s) esperando revisão ativa hoje (de ${s.total_cards} no total)`
        : s.total_cards > 0
        ? `Tudo em dia! ${s.total_cards} card(s) agendados.`
        : "Crie flashcards ou importe um JSON para ativar a revisão espaçada."
    );

    const revBtn = $("std-start-global-review-btn");
    if (revBtn) {
      if (s.due_cards_count > 0) {
        revBtn.textContent = `▶ Revisar Hoje (${s.due_cards_count})`;
        revBtn.disabled = false;
      } else if (s.total_cards > 0) {
        revBtn.textContent = `Praticar Tudo (${s.total_cards})`;
        revBtn.disabled = false;
      } else {
        revBtn.textContent = "Criar 1º Flashcard";
        revBtn.disabled = false;
      }
    }

    const blBadge = $("std-open-blockers-badge");
    if (blBadge) {
      blBadge.textContent = `${s.open_blockers_count} trava(s)`;
      blBadge.className = `pill ${s.open_blockers_count > 0 ? "pill-coral" : "pill-neutral"}`;
    }

    // 3. Filtro de áreas
    const areaSel = $("std-filter-area");
    if (areaSel) {
      const prev = areaSel.value;
      areaSel.innerHTML =
        `<option value="">Todas as áreas</option>` +
        (s.areas || []).map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join("");
      areaSel.value = (s.areas || []).includes(prev) ? prev : "";
    }

    syncFocusSelectors();
    updateFocusUI();
    renderSubjectsList();
    renderSubjectDetail();
  }

  function renderHeatmap(dailyMinutes) {
    const grid = $("std-heatmap");
    if (!grid) return;

    // 13 semanas (91 dias) alinhado até hoje
    const cells = [];
    for (let i = 90; i >= 0; i--) {
      const iso = shiftDateStr(todayStr, -i);
      const mins = dailyMinutes[iso] || 0;
      let lv = "";
      if (mins >= 90) lv = "lv4";
      else if (mins >= 45) lv = "lv3";
      else if (mins >= 20) lv = "lv2";
      else if (mins > 0) lv = "lv1";
      const cls = `std-hm-cell ${lv} ${iso === todayStr ? "is-today" : ""}`;
      cells.push(`<span class="${cls}" title="${fmtDateBR(iso)}: ${fmtHours(mins)}"></span>`);
    }
    grid.innerHTML = cells.join("");
  }

  function renderSubjectBars(subjects) {
    const el = $("std-subj-bars");
    if (!el) return;
    const withTime = subjects.filter((s) => s.total_minutes > 0).sort((a, b) => b.total_minutes - a.total_minutes).slice(0, 3);
    if (!withTime.length) {
      el.innerHTML = `<span class="muted small">Complete seu 1º bloco de foco para ver a distribuição por matéria.</span>`;
      return;
    }
    const maxM = Math.max(1, withTime[0].total_minutes);
    el.innerHTML = withTime
      .map((s) => {
        const pct = Math.max(8, Math.round((s.total_minutes / maxM) * 100));
        const col = COLOR_BORDER[s.color] || COLOR_BORDER.violet;
        return `
          <div class="std-bar-row">
            <span class="std-bar-name" title="${esc(s.name)}">${esc(s.name)}</span>
            <div class="std-bar-track"><div class="std-bar-fill" style="width:${pct}%; background:${col};"></div></div>
            <span class="muted" style="text-align:right; font-variant-numeric:tabular-nums;">${fmtHours(s.total_minutes)}</span>
          </div>
        `;
      })
      .join("");
  }

  function renderSubjectsList() {
    const listEl = $("std-subjects-list");
    if (!listEl) return;

    const q = getVal("std-search").trim().toLowerCase();
    const area = getVal("std-filter-area");

    const filtered = getSubjects().filter((subj) => {
      if (area && subj.area !== area) return false;
      if (q) {
        const hay = `${subj.name} ${subj.area} ${subj.description || ""} ${(subj.topics || []).map((t) => t.title).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<p class="muted small">Nenhuma matéria encontrada. Clique em <strong>+ Nova Matéria</strong> ou <strong>Importar JSON</strong>.</p>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((subj) => {
        const isSel = subj.id === stdState.selectedSubjectId;
        const accent = COLOR_BORDER[subj.color] || COLOR_BORDER.violet;
        const pct = subj.topics_total ? Math.round((subj.topics_mastered / subj.topics_total) * 100) : 0;

        return `
          <div class="item-card column" data-std-select="${subj.id}" style="cursor:pointer; border-left:3px solid ${accent}; ${isSel ? "background:rgba(167,139,250,0.09); border-color:var(--violet);" : ""}">
            <div class="item-top" style="gap:6px;">
              <strong>${subj.is_pinned ? "★ " : ""}${esc(subj.name)}</strong>
              <span class="pill pill-violet">${fmtHours(subj.total_minutes)}</span>
            </div>
            <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:2px;">
              <span class="pill pill-neutral">${esc(subj.area)}</span>
              ${subj.due_cards_count > 0 ? `<span class="pill pill-sage">${subj.due_cards_count} revisar</span>` : ""}
              ${subj.open_blockers_count > 0 ? `<span class="pill pill-coral">${subj.open_blockers_count} trava(s)</span>` : ""}
              ${subj.topics_total > 0 ? `<span class="pill pill-sky">${subj.topics_mastered}/${subj.topics_total}</span>` : ""}
            </div>
            ${subj.topics_total ? `<div class="progress-track" style="margin-top:4px;"><div class="progress-fill" style="width:${pct}%; background:${accent};"></div></div>` : ""}
          </div>
        `;
      })
      .join("");
  }

  function renderSubjectDetail() {
    const panel = $("std-detail-panel");
    if (!panel) return;
    const subj = getSelectedSubject();

    if (!subj) {
      panel.innerHTML = `<p class="muted small">Selecione uma matéria à esquerda, clique em <strong>+ Nova Matéria</strong> ou use <strong>Importar JSON</strong>.</p>`;
      return;
    }

    const accent = COLOR_BORDER[subj.color] || COLOR_BORDER.violet;
    const subjSessions = (stdState.summary?.recent_sessions || []).filter((s) => s.subject_id === subj.id);

    let tabBody = "";
    if (stdState.activeTab === "cards") tabBody = renderCardsTab(subj);
    else if (stdState.activeTab === "blockers") tabBody = renderBlockersTab(subj);
    else if (stdState.activeTab === "topics") tabBody = renderTopicsTab(subj);
    else if (stdState.activeTab === "resources") tabBody = renderResourcesTab(subj);
    else tabBody = renderSessionsTab(subj, subjSessions);

    panel.innerHTML = `
      <div class="item-top" style="gap:10px; flex-wrap:wrap; margin-bottom:12px; padding-left:10px; border-left:3px solid ${accent};">
        <div>
          <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
            <h2 style="margin:0;">${subj.is_pinned ? "★ " : ""}${esc(subj.name)}</h2>
            <span class="pill pill-neutral">${esc(subj.area)}</span>
            <span class="pill pill-violet">${fmtHours(subj.total_minutes)}</span>
            ${subj.minutes_7d > 0 ? `<span class="pill pill-sky">7d: ${fmtHours(subj.minutes_7d)}</span>` : ""}
          </div>
          ${subj.description ? `<p class="muted small" style="margin-top:5px;">${esc(subj.description)}</p>` : ""}
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          ${subj.cards_total > 0 ? `<button type="button" class="btn-primary" data-std-review-subj="${subj.id}">▶ Revisar (${subj.due_cards_count || subj.cards_total})</button>` : ""}
          <button type="button" class="btn-chip" data-std-focus-subject="${subj.id}">⏱ Focar</button>
          <button type="button" class="btn-chip" data-std-export="json">Exportar JSON</button>
          <button type="button" class="btn-chip" data-std-export="md">MD</button>
          <button type="button" class="btn-chip" data-std-import-into="${subj.id}">+ Importar</button>
          <button type="button" class="btn-chip" data-std-edit-subject="${subj.id}">Editar</button>
          <button type="button" class="btn-delete" data-std-del-subject="${subj.id}">Excluir</button>
        </div>
      </div>

      <div class="subtabs" style="margin-bottom:12px;">
        <button type="button" class="subtab-btn ${stdState.activeTab === "cards" ? "active" : ""}" data-std-tab="cards">
          Flashcards (${subj.due_cards_count ? `${subj.due_cards_count} hoje · ` : ""}${subj.cards_total})
        </button>
        <button type="button" class="subtab-btn ${stdState.activeTab === "blockers" ? "active" : ""}" data-std-tab="blockers">
          Erros &amp; Travas (${subj.open_blockers_count})
        </button>
        <button type="button" class="subtab-btn ${stdState.activeTab === "topics" ? "active" : ""}" data-std-tab="topics">
          Trilha (${subj.topics_mastered}/${subj.topics_total})
        </button>
        <button type="button" class="subtab-btn ${stdState.activeTab === "resources" ? "active" : ""}" data-std-tab="resources">
          Materiais (${(subj.resources || []).length})
        </button>
        <button type="button" class="subtab-btn ${stdState.activeTab === "sessions" ? "active" : ""}" data-std-tab="sessions">
          Sessões (${subjSessions.length})
        </button>
      </div>

      ${tabBody}
    `;
  }

  // ==================== SUB-ABAS DA MATÉRIA ====================

  function renderCardsTab(subj) {
    const allCards = subj.cards || [];
    const list = stdState.cardFilter === "due" ? allCards.filter((c) => c.is_due) : allCards;

    const listHtml = list.length
      ? list
          .map((c) => `
            <div class="item-card column" style="${c.is_due ? "border-left:3px solid var(--sage);" : ""}">
              <div class="item-top" style="gap:8px;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  ${c.is_due ? `<span class="pill pill-sage">Revisar hoje</span>` : `<span class="pill pill-neutral">Próx: ${fmtDateBR(c.next_review_date)}</span>`}
                  ${c.tag ? `<span class="pill pill-violet">${esc(c.tag)}</span>` : ""}
                  <span class="muted small">${c.repetitions || 0} revisão(ões)</span>
                </div>
                <div style="display:flex; gap:5px;">
                  <button type="button" class="btn-chip" data-sc-edit="${c.id}">Editar</button>
                  <button type="button" class="btn-delete" data-sc-del="${c.id}">Excluir</button>
                </div>
              </div>
              <div style="font-weight:600; font-size:0.9rem;">${esc(c.front)}</div>
              <div class="small muted" style="white-space:pre-wrap;">→ ${esc(c.back)}</div>
              ${c.example ? `<div class="std-fc-example" style="padding:6px 10px; font-size:0.78rem;">${esc(c.example)}</div>` : ""}
            </div>
          `)
          .join("")
      : `<p class="muted small">${allCards.length ? "Nenhum card pendente para hoje nesta matéria." : "Em vez de escrever resumos longos, transforme o que aprendeu em pares Pergunta → Resposta para treinar memória ativa."}</p>`;

    return `
      <form id="std-quick-card-form" class="dossier-box" style="margin-bottom:12px; display:flex; flex-direction:column; gap:8px;">
        <div class="row-2" style="gap:8px;">
          <input type="text" id="std-qc-front" placeholder="Pergunta / Conceito (frente)..." required />
          <input type="text" id="std-qc-back" placeholder="Resposta direta (verso)..." required />
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <input type="text" id="std-qc-example" placeholder="Exemplo curto (opcional)" style="flex:1; min-width:170px;" />
          <input type="text" id="std-qc-tag" placeholder="Tag (opcional)" style="width:130px;" />
          <button type="submit" class="btn-primary">+ Salvar Card</button>
          <button type="button" class="btn-secondary" data-std-open-card-modal="1">+ Detalhado</button>
        </div>
      </form>

      <div class="item-top" style="margin-bottom:10px;">
        <select id="std-card-filter" style="width:185px;">
          <option value="all" ${stdState.cardFilter === "all" ? "selected" : ""}>Todos os cards (${allCards.length})</option>
          <option value="due" ${stdState.cardFilter === "due" ? "selected" : ""}>Para revisar hoje (${subj.due_cards_count})</option>
        </select>
        ${
          allCards.length
            ? `<button type="button" class="btn-save" data-std-review-subj="${subj.id}">▶ Iniciar Revisão (${subj.due_cards_count || allCards.length})</button>`
            : ""
        }
      </div>

      <div class="stack">${listHtml}</div>
    `;
  }

  function renderBlockersTab(subj) {
    const all = subj.blockers || [];
    const list = all.filter((b) => {
      if (stdState.blockerFilter === "open") return b.status === "aberto";
      if (stdState.blockerFilter === "destravado") return b.status === "destravado";
      return true;
    });

    const listHtml = list.length
      ? list
          .map((b) => {
            const resolved = b.status === "destravado";
            return `
              <div class="item-card column std-blocker-card ${resolved ? "is-resolved" : ""}">
                <div class="item-top" style="gap:8px; flex-wrap:wrap;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; min-width:180px;">
                    <span class="pill ${resolved ? "pill-sage" : "pill-coral"}">${resolved ? "Destravado ✓" : "Travado"}</span>
                    <strong style="${resolved ? "text-decoration:line-through;" : ""}">${esc(b.title)}</strong>
                  </div>
                  <div style="display:flex; gap:5px; flex-wrap:wrap;">
                    <button type="button" class="btn-chip" data-sb-toggle="${b.id}" data-resolved="${resolved ? "1" : "0"}" style="${resolved ? "" : "border-color:rgba(82,201,166,0.5); color:var(--sage);"}">
                      ${resolved ? "↺ Reabrir" : "✓ Destravar"}
                    </button>
                    <button type="button" class="btn-chip" data-sb-to-card="${b.id}" title="Transformar esta solução em Flashcard">→ Flashcard</button>
                    <button type="button" class="btn-chip" data-sb-edit="${b.id}">Editar</button>
                    <button type="button" class="btn-delete" data-sb-del="${b.id}">Excluir</button>
                  </div>
                </div>
                ${b.symptom ? `<div class="small muted"><strong>Onde travou:</strong> ${esc(b.symptom)}</div>` : ""}
                ${b.resolution ? `<div class="small" style="color:var(--sage); white-space:pre-wrap;"><strong>Solução / Lógica:</strong> ${esc(b.resolution)}</div>` : ""}
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">${all.length ? "Nenhuma trava neste filtro." : "Anote aqui apenas o que te faz errar ou travar — e depois converta a solução em Flashcard com 1 clique."}</p>`;

    return `
      <form id="std-quick-blocker-form" style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
        <input type="text" id="std-qb-title" placeholder="O que travou ou deu erro em ${esc(subj.name)}?" style="flex:1; min-width:200px;" required />
        <button type="submit" class="btn-primary">+ Anotar Trava</button>
        <button type="button" class="btn-secondary" data-std-open-blocker-modal="1">+ Detalhado</button>
      </form>

      <div class="fin-filters" style="margin-bottom:10px;">
        <select id="std-blocker-filter" style="width:185px;">
          <option value="open" ${stdState.blockerFilter === "open" ? "selected" : ""}>Abertas (${subj.open_blockers_count})</option>
          <option value="destravado" ${stdState.blockerFilter === "destravado" ? "selected" : ""}>Destravadas (${all.length - subj.open_blockers_count})</option>
          <option value="all" ${stdState.blockerFilter === "all" ? "selected" : ""}>Todas (${all.length})</option>
        </select>
      </div>

      <div class="stack">${listHtml}</div>
    `;
  }

  function renderTopicsTab(subj) {
    const topics = (subj.topics || []).filter((t) => {
      if (stdState.topicStatusFilter === "open") return t.status !== "dominado";
      if (stdState.topicStatusFilter && t.status !== stdState.topicStatusFilter) return false;
      return true;
    });

    const groups = {};
    topics.forEach((t) => {
      const mod = (t.module_name || "").trim() || "Geral";
      if (!groups[mod]) groups[mod] = [];
      groups[mod].push(t);
    });

    const modKeys = Object.keys(groups);
    const listHtml = modKeys.length
      ? modKeys
          .map((mod) => {
            const rows = groups[mod]
              .map((t) => {
                const st = TOPIC_STATUS[t.status] || { label: t.status, cls: "pill-neutral" };
                const pr = PRIORITY_META[t.priority] || { label: t.priority, cls: "pill-neutral" };
                const isDone = t.status === "dominado";
                return `
                  <div class="item-card column" style="${isDone ? "opacity:0.65;" : ""}">
                    <div class="item-top" style="gap:8px; flex-wrap:wrap;">
                      <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; min-width:180px;">
                        <button type="button" class="pill clickable-status ${st.cls}" data-st-cycle="${t.id}" data-current="${t.status}">${esc(st.label)}</button>
                        <strong style="${isDone ? "text-decoration:line-through;" : ""}">${esc(t.title)}</strong>
                        ${t.priority !== "media" ? `<span class="pill ${pr.cls}">${esc(pr.label)}</span>` : ""}
                      </div>
                      <div style="display:flex; gap:5px; flex-wrap:wrap;">
                        <button type="button" class="btn-chip" data-st-focus="${t.id}">⏱ Focar</button>
                        <button type="button" class="btn-chip" data-st-toggle-done="${t.id}" data-done="${isDone ? "1" : "0"}" style="${isDone ? "" : "border-color:rgba(82,201,166,0.5); color:var(--sage);"}">
                          ${isDone ? "↺ Revisar" : "✓ Dominado"}
                        </button>
                        <button type="button" class="btn-chip" data-st-edit="${t.id}">Editar</button>
                        <button type="button" class="btn-delete" data-st-del="${t.id}">Excluir</button>
                      </div>
                    </div>
                    ${t.notes ? `<div class="muted small" style="white-space:pre-wrap;">${esc(t.notes)}</div>` : ""}
                  </div>
                `;
              })
              .join("");
            return `
              <div style="margin-bottom:10px;">
                ${modKeys.length > 1 || mod !== "Geral" ? `<div class="muted small" style="font-weight:600; text-transform:uppercase; letter-spacing:0.04em; margin-bottom:6px;">${esc(mod)}</div>` : ""}
                <div class="stack">${rows}</div>
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhum tópico cadastrado ainda.</p>`;

    return `
      <form id="std-quick-topic-form" style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
        <input type="text" id="std-quick-topic-title" placeholder="Novo tópico em ${esc(subj.name)}..." style="flex:1; min-width:190px;" required />
        <input type="text" id="std-quick-topic-mod" placeholder="Módulo (opcional)" style="width:150px;" />
        <button type="submit" class="btn-primary">+ Adicionar</button>
        <button type="button" class="btn-secondary" data-std-open-topic-modal="1">+ Detalhado</button>
      </form>
      <div class="fin-filters" style="margin-bottom:10px;">
        <select id="std-filter-topic-status" style="width:175px;">
          <option value="" ${stdState.topicStatusFilter === "" ? "selected" : ""}>Todos status</option>
          <option value="open" ${stdState.topicStatusFilter === "open" ? "selected" : ""}>Ainda não dominados</option>
          <option value="a_estudar" ${stdState.topicStatusFilter === "a_estudar" ? "selected" : ""}>A estudar</option>
          <option value="estudando" ${stdState.topicStatusFilter === "estudando" ? "selected" : ""}>Estudando</option>
          <option value="revisar" ${stdState.topicStatusFilter === "revisar" ? "selected" : ""}>Revisar</option>
          <option value="dominado" ${stdState.topicStatusFilter === "dominado" ? "selected" : ""}>Dominado</option>
        </select>
      </div>
      ${listHtml}
    `;
  }

  function renderResourcesTab(subj) {
    const resources = subj.resources || [];
    const listHtml = resources.length
      ? resources
          .map((r) => {
            const st = RES_STATUS[r.status] || { label: r.status, cls: "pill-neutral" };
            return `
              <div class="item-card">
                <div style="min-width:0;">
                  <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                    <span class="pill pill-neutral">${esc(r.resource_type)}</span>
                    ${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener" style="font-weight:600; color:inherit;">${esc(r.title)} ↗</a>` : `<strong>${esc(r.title)}</strong>`}
                  </div>
                  ${r.notes ? `<div class="muted small" style="margin-top:2px;">${esc(r.notes)}</div>` : ""}
                </div>
                <div style="display:flex; gap:6px; align-items:center; flex-shrink:0;">
                  <button type="button" class="pill clickable-status ${st.cls}" data-sr-cycle="${r.id}" data-current="${r.status}">${esc(st.label)}</button>
                  <button type="button" class="btn-delete" data-sr-del="${r.id}">Excluir</button>
                </div>
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhum material salvo (cursos, livros, docs, listas de exercícios).</p>`;

    return `
      <div class="item-top" style="margin-bottom:10px;">
        <span class="muted small">Links, cursos e livros vinculados a ${esc(subj.name)}.</span>
        <button type="button" class="btn-primary" data-std-open-resource-modal="1">+ Novo Material</button>
      </div>
      <div class="stack">${listHtml}</div>
    `;
  }

  function renderSessionsTab(subj, sessions) {
    const listHtml = sessions.length
      ? sessions
          .map((s) => `
            <div class="item-card column">
              <div class="item-top">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <strong>${esc(s.topic_studied)}</strong>
                  <span class="pill pill-violet">${fmtHours(s.duration_minutes)}</span>
                  <span class="pill pill-neutral">${esc(MODE_LABELS[s.mode] || s.mode)}</span>
                  <span class="muted small">${fmtDateBR(s.study_date)}</span>
                </div>
                <button type="button" class="btn-delete" data-ses-del="${s.id}">Excluir</button>
              </div>
              ${s.notes ? `<div class="muted small">${esc(s.notes)}</div>` : ""}
            </div>
          `)
          .join("")
      : `<p class="muted small">Nenhuma sessão registrada em ${esc(subj.name)} ainda.</p>`;

    return `
      <div class="item-top" style="margin-bottom:10px;">
        <span class="muted small">Total: <strong>${fmtHours(subj.total_minutes)}</strong> · 30d: <strong>${fmtHours(subj.minutes_30d)}</strong></span>
        <button type="button" class="btn-primary" data-std-log-subject="${subj.id}">+ Registrar Sessão</button>
      </div>
      <div class="stack">${listHtml}</div>
    `;
  }

  // ==================== ABRIR MODAIS ====================

  function fillSubjectSelect(selectId, preselectId = null) {
    const sel = $(selectId);
    if (!sel) return false;
    const subjects = getSubjects();
    if (!subjects.length) {
      toast("Cadastre pelo menos uma matéria primeiro.", "warning");
      openSubjectModal();
      return false;
    }
    sel.innerHTML = subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
    const pick = preselectId || stdState.selectedSubjectId || subjects[0].id;
    sel.value = String(pick);
    return true;
  }

  function openSubjectModal(existing = null) {
    $("std-subject-form")?.reset();
    setVal("ss-edit-id", existing ? String(existing.id) : "");
    setText("std-subj-modal-title", existing ? `Editar · ${existing.name}` : "Nova Matéria");
    if (existing) {
      setVal("ss-name", existing.name);
      setVal("ss-area", existing.area || "Geral");
      setVal("ss-color", existing.color || "violet");
      setVal("ss-target", String(existing.target_minutes_per_week || 0));
      setVal("ss-desc", existing.description || "");
      setChecked("ss-pinned", existing.is_pinned);
    } else {
      setVal("ss-area", "Geral");
      setVal("ss-color", "violet");
      setVal("ss-target", "0");
    }
    openModal("std-subject-modal");
    setTimeout(() => $("ss-name")?.focus(), 40);
  }

  function openCardModal(existing = null, prefill = {}) {
    $("std-card-form")?.reset();
    if (!fillSubjectSelect("sc-subject", existing?.subject_id || prefill.subject_id)) return;
    setVal("sc-edit-id", existing ? String(existing.id) : "");
    setText("std-card-modal-title", existing ? "Editar Flashcard" : "Novo Flashcard");
    if (existing) {
      setVal("sc-front", existing.front);
      setVal("sc-back", existing.back);
      setVal("sc-example", existing.example || "");
      setVal("sc-tag", existing.tag || "");
    } else {
      if (prefill.front) setVal("sc-front", prefill.front);
      if (prefill.back) setVal("sc-back", prefill.back);
      if (prefill.example) setVal("sc-example", prefill.example);
      if (prefill.tag) setVal("sc-tag", prefill.tag);
    }
    openModal("std-card-modal");
    setTimeout(() => $("sc-front")?.focus(), 40);
  }

  function openBlockerModal(existing = null) {
    $("std-blocker-form")?.reset();
    if (!fillSubjectSelect("sb-subject", existing?.subject_id)) return;
    setVal("sb-edit-id", existing ? String(existing.id) : "");
    setText("std-blocker-modal-title", existing ? "Editar Trava / Erro" : "Registrar Trava / Erro");
    if (existing) {
      setVal("sb-title", existing.title);
      setVal("sb-symptom", existing.symptom || "");
      setVal("sb-resolution", existing.resolution || "");
      setVal("sb-status", existing.status || "aberto");
    } else {
      setVal("sb-status", "aberto");
    }
    openModal("std-blocker-modal");
    setTimeout(() => $("sb-title")?.focus(), 40);
  }

  function openTopicModal(existing = null) {
    $("std-topic-form")?.reset();
    setVal("st-edit-id", existing ? String(existing.id) : "");
    setText("std-topic-modal-title", existing ? "Editar Tópico" : "Novo Tópico");
    if (existing) {
      setVal("st-title", existing.title);
      setVal("st-module", existing.module_name || "");
      setVal("st-status", existing.status || "a_estudar");
      setVal("st-priority", existing.priority || "media");
      setVal("st-notes", existing.notes || "");
    }
    openModal("std-topic-modal");
    setTimeout(() => $("st-title")?.focus(), 40);
  }

  function openResourceModal() {
    $("std-resource-form")?.reset();
    setVal("sr-status", "ativo");
    openModal("std-resource-modal");
    setTimeout(() => $("sr-title")?.focus(), 40);
  }

  function populateSessionTopics(subjectId, preselectTopicId = "") {
    const sel = $("ses-topic-id");
    if (!sel) return;
    const subj = getSubjects().find((s) => String(s.id) === String(subjectId));
    const topics = subj?.topics || [];
    sel.innerHTML =
      `<option value="">Nenhum tópico específico</option>` +
      topics.map((t) => `<option value="${t.id}">${t.module_name ? `[${esc(t.module_name)}] ` : ""}${esc(t.title)}</option>`).join("");
    if (preselectTopicId && topics.some((t) => String(t.id) === String(preselectTopicId))) {
      sel.value = String(preselectTopicId);
    }
  }

  function toggleSessionCaptureFields() {
    const mode = getVal("ses-capture-mode");
    $("ses-cap-card-fields")?.classList.toggle("hidden", mode !== "card");
    $("ses-cap-blocker-fields")?.classList.toggle("hidden", mode !== "blocker");
  }

  function openSessionModal(defaults = {}) {
    $("std-session-form")?.reset();
    if (!fillSubjectSelect("ses-subject", defaults.subject_id)) return;
    populateSessionTopics(getVal("ses-subject"), defaults.topic_id || "");
    setVal("ses-date", todayStr);
    setVal("ses-duration", String(defaults.duration_minutes || 25));
    setVal("ses-topic-text", defaults.topic_studied || "");
    setVal("ses-mode", defaults.mode || "manual");
    setVal("ses-capture-mode", defaults.suggestCard ? "card" : "none");
    toggleSessionCaptureFields();
    openModal("std-session-modal");
    setTimeout(() => $("ses-topic-text")?.focus(), 40);
  }

  async function openTemplateModal() {
    try {
      if (!stdState.templateCache) {
        stdState.templateCache = await req("/api/studies/template");
      }
      const { fields, example } = stdState.templateCache;
      const fieldsEl = $("std-template-fields");
      if (fieldsEl) {
        fieldsEl.innerHTML = Object.entries(fields)
          .map(([k, v]) => {
            const valStr = Array.isArray(v) ? v.map((x) => `<code>${esc(x)}</code>`).join(" · ") : esc(v);
            return `<div style="margin-bottom:4px;"><strong>${esc(k)}:</strong> ${valStr}</div>`;
          })
          .join("");
      }
      setText("std-template-json", JSON.stringify(example, null, 2));
      openModal("std-template-modal");
    } catch (err) {
      toast(err.message, "danger");
    }
  }

  function openImportModal(preselectSubjectId = null) {
    $("std-import-form")?.reset();
    const sel = $("std-import-target");
    if (sel) {
      sel.innerHTML =
        `<option value="">Criar nova / Mesclar pelo nome no JSON</option>` +
        getSubjects().map((s) => `<option value="${s.id}">Mesclar em: ${esc(s.name)}</option>`).join("");
      sel.value = preselectSubjectId ? String(preselectSubjectId) : "";
    }
    openModal("std-import-modal");
    setTimeout(() => $("std-import-text")?.focus(), 40);
  }

  function launchFocusFor(subjectId, topic = null) {
    stdState.timer.subjectId = String(subjectId);
    stdState.timer.topicId = topic ? String(topic.id) : "";
    syncFocusSelectors();
    if (topic) setVal("std-focus-topic-text", topic.title);
    updateFocusUI();
    $("studies-view")?.scrollIntoView({ behavior: "smooth", block: "start" });
    toast("Matéria carregada no Modo Foco!", "info");
  }

  // ==================== EVENTOS ====================

  function bindEvents() {
    on("std-open-subject-btn", "click", () => openSubjectModal());
    on("std-open-session-btn", "click", () => openSessionModal());
    on("std-open-template-btn", "click", openTemplateModal);
    on("std-open-import-btn", "click", () => openImportModal(null));
    on("std-quick-new-card-btn", "click", () => openCardModal(null));
    on("std-quick-new-blocker-btn", "click", () => openBlockerModal(null));
    on("std-search", "input", renderSubjectsList);
    on("std-filter-area", "change", renderSubjectsList);

    on("std-start-global-review-btn", "click", () => {
      const s = stdState.summary;
      if (!s) return;
      if (s.due_cards?.length) {
        startReviewSession(s.due_cards, "Revisão de Hoje");
      } else {
        const allCards = getSubjects().flatMap((x) => x.cards || []);
        if (allCards.length) {
          startReviewSession(allCards, "Prática Livre (Todos os Cards)");
        } else {
          openCardModal(null);
        }
      }
    });

    // Foco
    on("std-focus-start-btn", "click", () => (stdState.timer.running ? pauseFocus() : startFocus()));
    on("std-focus-reset-btn", "click", resetFocus);
    on("std-focus-finish-btn", "click", finishFocusAndOpenLog);
    on("std-focus-stop-alarm-btn", "click", stopAlarm);
    on("std-focus-test-sound-btn", "click", () => { playChimeOnce(); toast("Som do alarme testado!", "info"); });

    document.querySelectorAll("[data-focus-preset]").forEach((btn) => {
      btn.addEventListener("click", () => setFocusPreset(Number(btn.dataset.focusPreset), "timer"));
    });
    on("std-focus-sw-btn", "click", () => setFocusPreset(25, "stopwatch"));
    on("std-focus-custom-btn", "click", () => {
      const val = Number(getVal("std-focus-custom-min"));
      if (!val || val < 1 || val > 300) { toast("Digite entre 1 e 300 minutos.", "warning"); return; }
      setFocusPreset(val, "timer");
    });

    on("std-focus-subject", "change", (e) => {
      stdState.timer.subjectId = e.target.value;
      stdState.timer.topicId = "";
      syncFocusTopicsForSubject(e.target.value);
    });
    on("std-focus-topic-select", "change", (e) => {
      stdState.timer.topicId = e.target.value;
      if (e.target.value) {
        const subj = getSubjects().find((s) => String(s.id) === String(stdState.timer.subjectId));
        const tp = subj?.topics?.find((x) => String(x.id) === String(e.target.value));
        if (tp) setVal("std-focus-topic-text", tp.title);
      }
    });

    // Sessão modal helpers
    on("ses-subject", "change", (e) => populateSessionTopics(e.target.value));
    on("ses-topic-id", "change", (e) => {
      if (!e.target.value) return;
      const subj = getSubjects().find((s) => String(s.id) === String(getVal("ses-subject")));
      const tp = subj?.topics?.find((x) => String(x.id) === String(e.target.value));
      if (tp && !getVal("ses-topic-text").trim()) setVal("ses-topic-text", tp.title);
    });
    on("ses-capture-mode", "change", toggleSessionCaptureFields);

    // Import / Template
    on("std-copy-template-btn", "click", async () => {
      try {
        await navigator.clipboard.writeText($("std-template-json")?.textContent || "");
        toast("Modelo JSON copiado!", "success");
      } catch (_) {
        toast("Selecione e copie o JSON manualmente.", "warning");
      }
    });
    on("std-download-template-btn", "click", () => {
      const blob = new Blob([$("std-template-json")?.textContent || "{}"], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "modelo_estudos_atlas.json";
      a.click();
      URL.revokeObjectURL(url);
    });
    on("std-go-import-from-tpl", "click", () => {
      closeModal("std-template-modal");
      openImportModal(stdState.selectedSubjectId);
    });
    on("std-import-show-tpl", "click", () => {
      closeModal("std-import-modal");
      openTemplateModal();
    });
    on("std-import-file", "change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => setVal("std-import-text", String(reader.result || ""));
      reader.readAsText(file, "utf-8");
    });

    // Cliques no modal de Revisão Ativa
    on("std-review-modal", "click", (e) => {
      if (e.target.closest("#std-rev-reveal-btn") || (!stdState.review.revealed && e.target.closest("#std-fc-stage"))) {
        stdState.review.revealed = true;
        renderReviewModal();
        return;
      }
      const rateBtn = e.target.closest("[data-rev-rate]");
      if (rateBtn) {
        submitCardReview(rateBtn.dataset.revRate);
      }
    });

    // Atalhos de teclado no Player de Revisão Ativa
    document.addEventListener("keydown", (e) => {
      const modal = $("std-review-modal");
      if (!modal || modal.classList.contains("hidden")) return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;

      const r = stdState.review;
      if (r.index >= r.queue.length) return;

      if (e.code === "Space" && !r.revealed) {
        e.preventDefault();
        r.revealed = true;
        renderReviewModal();
      } else if (r.revealed) {
        const keyMap = { "1": "again", "2": "hard", "3": "good", "4": "easy" };
        if (keyMap[e.key]) {
          e.preventDefault();
          submitCardReview(keyMap[e.key]);
        }
      }
    });

    // Submits dos Modais
    on("std-subject-form", "submit", async (e) => {
      e.preventDefault();
      const editId = getVal("ss-edit-id");
      const payload = {
        name: getVal("ss-name").trim(),
        area: getVal("ss-area").trim() || "Geral",
        color: getVal("ss-color") || "violet",
        target_minutes_per_week: Number(getVal("ss-target")) || 0,
        description: getVal("ss-desc").trim() || null,
        is_pinned: getChecked("ss-pinned"),
      };
      if (!payload.name) return;
      try {
        const saved = editId
          ? await req(`/api/subjects/${editId}`, { method: "PATCH", body: payload })
          : await req("/api/subjects", { method: "POST", body: payload });
        closeModal("std-subject-modal");
        await loadStudies(saved.id);
        toast(editId ? "Matéria atualizada!" : "Matéria criada!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    on("std-card-form", "submit", async (e) => {
      e.preventDefault();
      const editId = getVal("sc-edit-id");
      const subjectId = Number(getVal("sc-subject"));
      const payload = {
        front: getVal("sc-front").trim(),
        back: getVal("sc-back").trim(),
        example: getVal("sc-example").trim() || null,
        tag: getVal("sc-tag").trim() || null,
      };
      if (!payload.front || !payload.back) return;
      try {
        if (editId) {
          await req(`/api/studies/cards/${editId}`, { method: "PATCH", body: payload });
          toast("Flashcard atualizado!", "success");
        } else {
          await req(`/api/subjects/${subjectId}/cards`, { method: "POST", body: payload });
          toast("Flashcard salvo!", "success");
        }
        closeModal("std-card-modal");
        await loadStudies(subjectId);
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    on("std-blocker-form", "submit", async (e) => {
      e.preventDefault();
      const editId = getVal("sb-edit-id");
      const subjectId = Number(getVal("sb-subject"));
      const payload = {
        title: getVal("sb-title").trim(),
        symptom: getVal("sb-symptom").trim() || null,
        resolution: getVal("sb-resolution").trim() || null,
        status: getVal("sb-status") || "aberto",
      };
      if (!payload.title) return;
      try {
        if (editId) {
          await req(`/api/studies/blockers/${editId}`, { method: "PATCH", body: payload });
          toast("Trava atualizada!", "success");
        } else {
          await req(`/api/subjects/${subjectId}/blockers`, { method: "POST", body: payload });
          toast("Trava registrada!", "success");
        }
        closeModal("std-blocker-modal");
        await loadStudies(subjectId);
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    on("std-topic-form", "submit", async (e) => {
      e.preventDefault();
      const subj = getSelectedSubject();
      if (!subj) return;
      const editId = getVal("st-edit-id");
      const payload = {
        title: getVal("st-title").trim(),
        module_name: getVal("st-module").trim() || null,
        status: getVal("st-status") || "a_estudar",
        priority: getVal("st-priority") || "media",
        notes: getVal("st-notes").trim() || null,
      };
      if (!payload.title) return;
      try {
        if (editId) {
          await req(`/api/studies/topics/${editId}`, { method: "PATCH", body: payload });
          toast("Tópico atualizado!", "success");
        } else {
          await req(`/api/subjects/${subj.id}/topics`, { method: "POST", body: payload });
          toast("Tópico adicionado!", "success");
        }
        closeModal("std-topic-modal");
        await loadStudies(subj.id);
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    on("std-resource-form", "submit", async (e) => {
      e.preventDefault();
      const subj = getSelectedSubject();
      if (!subj) return;
      const payload = {
        title: getVal("sr-title").trim(),
        resource_type: getVal("sr-type") || "Link",
        url: getVal("sr-url").trim() || null,
        status: getVal("sr-status") || "ativo",
        notes: getVal("sr-notes").trim() || null,
      };
      if (!payload.title) return;
      try {
        await req(`/api/subjects/${subj.id}/resources`, { method: "POST", body: payload });
        closeModal("std-resource-modal");
        await loadStudies(subj.id);
        toast("Material salvo!", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    on("std-session-form", "submit", async (e) => {
      e.preventDefault();
      const subjectId = Number(getVal("ses-subject"));
      if (!subjectId) return;
      const topicIdVal = getVal("ses-topic-id");
      const capMode = getVal("ses-capture-mode");

      const payload = {
        subject_id: subjectId,
        topic_id: topicIdVal ? Number(topicIdVal) : null,
        study_date: getVal("ses-date") || todayStr,
        duration_minutes: Number(getVal("ses-duration")) || 1,
        topic_studied: getVal("ses-topic-text").trim() || "Estudo",
        mode: getVal("ses-mode") || "manual",
      };

      try {
        await req("/api/sessions", { method: "POST", body: payload });
        let extraMsg = "";

        if (capMode === "card") {
          const front = getVal("ses-cap-front").trim();
          const back = getVal("ses-cap-back").trim();
          if (front && back) {
            await req(`/api/subjects/${subjectId}/cards`, {
              method: "POST",
              body: {
                front,
                back,
                example: getVal("ses-cap-example").trim() || null,
                tag: payload.topic_studied.slice(0, 80),
              },
            });
            extraMsg = " + 1 flashcard criado!";
          }
        } else if (capMode === "blocker") {
          const bTitle = getVal("ses-cap-bl-title").trim();
          if (bTitle) {
            await req(`/api/subjects/${subjectId}/blockers`, {
              method: "POST",
              body: {
                title: bTitle,
                resolution: getVal("ses-cap-bl-res").trim() || null,
                status: "aberto",
              },
            });
            extraMsg = " + 1 trava anotada!";
          }
        }

        closeModal("std-session-modal");
        if (payload.mode !== "manual") resetFocus();
        await loadStudies(subjectId);
        toast(`Sessão de ${fmtHours(payload.duration_minutes)} salva${extraMsg}`, "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    on("std-import-form", "submit", async (e) => {
      e.preventDefault();
      let parsed;
      try {
        parsed = JSON.parse(getVal("std-import-text").trim());
      } catch (err) {
        toast(`JSON inválido: ${err.message}`, "danger");
        return;
      }
      const targetVal = getVal("std-import-target");
      try {
        const res = await req("/api/studies/import", {
          method: "POST",
          body: {
            data: parsed,
            target_subject_id: targetVal ? Number(targetVal) : null,
            merge_by_name: true,
          },
        });
        closeModal("std-import-modal");
        await loadStudies(res.subject_id);
        toast(
          `${res.created_subject ? "Matéria criada" : "Matéria atualizada"}: +${res.added_cards} card(s), +${res.added_topics} tópico(s), +${res.added_blockers} trava(s), +${res.added_resources} material(is).`,
          "success"
        );
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submits rápidos dentro do painel da matéria
    on("studies-view", "submit", async (e) => {
      const subj = getSelectedSubject();
      if (!subj) return;

      if (e.target.id === "std-quick-card-form") {
        e.preventDefault();
        const front = getVal("std-qc-front").trim();
        const back = getVal("std-qc-back").trim();
        if (!front || !back) return;
        try {
          await req(`/api/subjects/${subj.id}/cards`, {
            method: "POST",
            body: {
              front,
              back,
              example: getVal("std-qc-example").trim() || null,
              tag: getVal("std-qc-tag").trim() || null,
            },
          });
          await loadStudies(subj.id);
          toast("Flashcard criado!", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      if (e.target.id === "std-quick-blocker-form") {
        e.preventDefault();
        const title = getVal("std-qb-title").trim();
        if (!title) return;
        try {
          await req(`/api/subjects/${subj.id}/blockers`, {
            method: "POST",
            body: { title, status: "aberto" },
          });
          await loadStudies(subj.id);
          toast("Trava anotada!", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      if (e.target.id === "std-quick-topic-form") {
        e.preventDefault();
        const title = getVal("std-quick-topic-title").trim();
        if (!title) return;
        try {
          await req(`/api/subjects/${subj.id}/topics`, {
            method: "POST",
            body: { title, module_name: getVal("std-quick-topic-mod").trim() || null, status: "a_estudar", priority: "media" },
          });
          await loadStudies(subj.id);
          toast("Tópico adicionado!", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
      }
    });

    on("studies-view", "change", (e) => {
      if (e.target.id === "std-filter-topic-status") {
        stdState.topicStatusFilter = e.target.value;
        renderSubjectDetail();
      } else if (e.target.id === "std-blocker-filter") {
        stdState.blockerFilter = e.target.value;
        renderSubjectDetail();
      } else if (e.target.id === "std-card-filter") {
        stdState.cardFilter = e.target.value;
        renderSubjectDetail();
      }
    });

    // Cliques delegados na view de Estudos
    on("studies-view", "click", async (e) => {
      const selCard = e.target.closest("[data-std-select]");
      if (selCard) {
        stdState.selectedSubjectId = Number(selCard.dataset.stdSelect);
        renderSubjectsList();
        renderSubjectDetail();
        return;
      }

      const subtab = e.target.closest("[data-std-tab]");
      if (subtab) {
        stdState.activeTab = subtab.dataset.stdTab;
        renderSubjectDetail();
        return;
      }

      const revSubj = e.target.closest("[data-std-review-subj]");
      if (revSubj) {
        const subj = getSelectedSubject();
        if (!subj) return;
        const due = (subj.cards || []).filter((c) => c.is_due);
        const queue = due.length ? due : (subj.cards || []);
        startReviewSession(queue, `${due.length ? "Revisar" : "Praticar"} · ${subj.name}`);
        return;
      }

      const expBtn = e.target.closest("[data-std-export]");
      if (expBtn) {
        const subj = getSelectedSubject();
        if (subj) window.location.href = `/api/subjects/${subj.id}/export?fmt=${expBtn.dataset.stdExport}`;
        return;
      }

      const impInto = e.target.closest("[data-std-import-into]");
      if (impInto) { openImportModal(Number(impInto.dataset.stdImportInto)); return; }

      const focusSubj = e.target.closest("[data-std-focus-subject]");
      if (focusSubj) { launchFocusFor(focusSubj.dataset.stdFocusSubject, null); return; }

      const logSubj = e.target.closest("[data-std-log-subject]");
      if (logSubj) { openSessionModal({ subject_id: logSubj.dataset.stdLogSubject }); return; }

      const editSubj = e.target.closest("[data-std-edit-subject]");
      if (editSubj) { const s = getSelectedSubject(); if (s) openSubjectModal(s); return; }

      const delSubj = e.target.closest("[data-std-del-subject]");
      if (delSubj) {
        const subj = getSelectedSubject();
        if (!subj) return;
        const ok = await window.atlasUI.confirm({
          title: `Excluir "${subj.name}"?`,
          message: "Todos os flashcards, travas, tópicos, materiais e sessões desta matéria serão removidos.",
        });
        if (!ok) return;
        try {
          await req(`/api/subjects/${subj.id}`, { method: "DELETE" });
          stdState.selectedSubjectId = null;
          await loadStudies();
          toast("Matéria excluída.", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      if (e.target.closest("[data-std-open-card-modal]")) { openCardModal(null); return; }
      if (e.target.closest("[data-std-open-blocker-modal]")) { openBlockerModal(null); return; }
      if (e.target.closest("[data-std-open-topic-modal]")) { openTopicModal(null); return; }
      if (e.target.closest("[data-std-open-resource-modal]")) { openResourceModal(); return; }

      // Flashcards CRUD
      const editCard = e.target.closest("[data-sc-edit]");
      if (editCard) {
        const c = getSelectedSubject()?.cards?.find((x) => String(x.id) === editCard.dataset.scEdit);
        if (c) openCardModal(c);
        return;
      }
      const delCard = e.target.closest("[data-sc-del]");
      if (delCard) {
        const id = delCard.dataset.scDel;
        window.atlasUI.deleteWithUndo({
          label: "Excluindo flashcard...",
          cardEl: delCard.closest(".item-card"),
          onCommit: async () => {
            await req(`/api/studies/cards/${id}`, { method: "DELETE" });
            await loadStudies(stdState.selectedSubjectId);
          },
        });
        return;
      }

      // Blockers (Erros & Travas)
      const toggleBl = e.target.closest("[data-sb-toggle]");
      if (toggleBl) {
        const id = toggleBl.dataset.sbToggle;
        const next = toggleBl.dataset.resolved === "1" ? "aberto" : "destravado";
        try {
          await req(`/api/studies/blockers/${id}`, { method: "PATCH", body: { status: next } });
          await loadStudies(stdState.selectedSubjectId);
          toast(next === "destravado" ? "Trava marcada como destravada!" : "Trava reaberta.", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }
      const blToCard = e.target.closest("[data-sb-to-card]");
      if (blToCard) {
        const bl = getSelectedSubject()?.blockers?.find((x) => String(x.id) === blToCard.dataset.sbToCard);
        if (bl) {
          openCardModal(null, {
            subject_id: bl.subject_id,
            front: bl.title,
            back: bl.resolution || "",
            example: bl.symptom || "",
            tag: "Erro / Trava",
          });
        }
        return;
      }
      const editBl = e.target.closest("[data-sb-edit]");
      if (editBl) {
        const bl = getSelectedSubject()?.blockers?.find((x) => String(x.id) === editBl.dataset.sbEdit);
        if (bl) openBlockerModal(bl);
        return;
      }
      const delBl = e.target.closest("[data-sb-del]");
      if (delBl) {
        const id = delBl.dataset.sbDel;
        window.atlasUI.deleteWithUndo({
          label: "Excluindo trava...",
          cardEl: delBl.closest(".item-card"),
          onCommit: async () => {
            await req(`/api/studies/blockers/${id}`, { method: "DELETE" });
            await loadStudies(stdState.selectedSubjectId);
          },
        });
        return;
      }

      // Tópicos
      const focusTopic = e.target.closest("[data-st-focus]");
      if (focusTopic) {
        const subj = getSelectedSubject();
        const tp = subj?.topics?.find((t) => String(t.id) === focusTopic.dataset.stFocus);
        if (subj && tp) launchFocusFor(subj.id, tp);
        return;
      }
      const toggleDone = e.target.closest("[data-st-toggle-done]");
      if (toggleDone) {
        const id = toggleDone.dataset.stToggleDone;
        const next = toggleDone.dataset.done === "1" ? "revisar" : "dominado";
        try {
          await req(`/api/studies/topics/${id}`, { method: "PATCH", body: { status: next } });
          await loadStudies(stdState.selectedSubjectId);
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }
      const cycleTopic = e.target.closest("[data-st-cycle]");
      if (cycleTopic) {
        const id = cycleTopic.dataset.stCycle;
        const next = TOPIC_CYCLE[(TOPIC_CYCLE.indexOf(cycleTopic.dataset.current) + 1) % TOPIC_CYCLE.length];
        try {
          await req(`/api/studies/topics/${id}`, { method: "PATCH", body: { status: next } });
          await loadStudies(stdState.selectedSubjectId);
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }
      const editTopic = e.target.closest("[data-st-edit]");
      if (editTopic) {
        const tp = getSelectedSubject()?.topics?.find((t) => String(t.id) === editTopic.dataset.stEdit);
        if (tp) openTopicModal(tp);
        return;
      }
      const delTopic = e.target.closest("[data-st-del]");
      if (delTopic) {
        const id = delTopic.dataset.stDel;
        window.atlasUI.deleteWithUndo({
          label: "Excluindo tópico...",
          cardEl: delTopic.closest(".item-card"),
          onCommit: async () => {
            await req(`/api/studies/topics/${id}`, { method: "DELETE" });
            await loadStudies(stdState.selectedSubjectId);
          },
        });
        return;
      }

      // Materiais & Sessões
      const cycleRes = e.target.closest("[data-sr-cycle]");
      if (cycleRes) {
        const id = cycleRes.dataset.srCycle;
        const next = RES_CYCLE[(RES_CYCLE.indexOf(cycleRes.dataset.current) + 1) % RES_CYCLE.length];
        try {
          await req(`/api/studies/resources/${id}`, { method: "PATCH", body: { status: next } });
          await loadStudies(stdState.selectedSubjectId);
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }
      const delRes = e.target.closest("[data-sr-del]");
      if (delRes) {
        const id = delRes.dataset.srDel;
        window.atlasUI.deleteWithUndo({
          label: "Excluindo material...",
          cardEl: delRes.closest(".item-card"),
          onCommit: async () => {
            await req(`/api/studies/resources/${id}`, { method: "DELETE" });
            await loadStudies(stdState.selectedSubjectId);
          },
        });
        return;
      }
      const delSes = e.target.closest("[data-ses-del]");
      if (delSes) {
        const id = delSes.dataset.sesDel;
        window.atlasUI.deleteWithUndo({
          label: "Excluindo sessão...",
          cardEl: delSes.closest(".item-card"),
          onCommit: async () => {
            await req(`/api/sessions/${id}`, { method: "DELETE" });
            await loadStudies(stdState.selectedSubjectId);
          },
        });
      }
    });
  }

    let loaded = false;
  function init() {
    mountStylesAndShell();
    mountStudyModals();
    bindEvents();
    window.addEventListener("atlas:view-changed", (e) => {
      if (e.detail?.viewId === "studies-view" && !loaded) {
        loaded = true;
        loadStudies();
      }
    });
  }


  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
