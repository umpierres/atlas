(() => {
  const nowInit = new Date();
  const todayStr = `${nowInit.getFullYear()}-${String(nowInit.getMonth() + 1).padStart(2, "0")}-${String(nowInit.getDate()).padStart(2, "0")}`;
  const ORIGINAL_TITLE = document.title || "Atlas — Personal OS";

  const stdState = {
    summary: null,
    selectedSubjectId: null,
    activeTab: "topics", // topics, notes, resources, sessions
    topicStatusFilter: "",
    focusOpen: false,
    timer: {
      mode: "timer", // "timer" (regressivo) ou "stopwatch" (livre)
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
      topicText: "",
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
    violet: "#7c3aed",
    sage: "#16a34a",
    sky: "#0284c7",
    rose: "#e11d48",
    coral: "#ea580c",
    amber: "#d97706",
    neutral: "#64748b",
  };

  const TOPIC_STATUS = {
    a_estudar: { label: "A estudar", cls: "pill-neutral" },
    estudando: { label: "Estudando", cls: "pill-sky" },
    revisar:   { label: "Revisar",   cls: "pill-amber" },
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

  // ==================== ALARME SONORO (WEB AUDIO API) ====================

  let audioCtx = null;

  function playChimeOnce() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const now = audioCtx.currentTime;
      const notes = [587.33, 880.0, 1174.66]; // Ré5, Lá5, Ré6 (som suave de sino)
      notes.forEach((freq, idx) => {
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
          body: "Seu bloco de estudo terminou. Hora de registrar ou descansar.",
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
        toast("Bloco de foco concluído! Clique em 'Finalizar e Salvar' para registrar.", "success");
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
    const display = t.mode === "timer" ? fmtClock(t.remainingSec) : fmtClock(t.elapsedSec);
    setText("std-focus-clock", display);

    const bar = $("std-focus-bar");
    if (bar) {
      const pct = t.mode === "timer" && t.durationSec > 0
        ? Math.min(100, Math.round((t.elapsedSec / t.durationSec) * 100))
        : Math.min(100, Math.round(((t.elapsedSec % 3600) / 3600) * 100));
      bar.style.width = `${pct}%`;
    }
  }

  function updateFocusUI() {
    const panel = $("std-focus-panel");
    if (panel) panel.classList.toggle("hidden", !stdState.focusOpen);

    const t = stdState.timer;
    updateFocusClockOnly();

    const modeBadge = $("std-focus-mode-badge");
    if (modeBadge) {
      modeBadge.textContent = t.alarmRinging
        ? "🔔 Alarme tocando!"
        : t.running
        ? (t.mode === "timer" ? "Em foco (regressivo)" : "Cronometrando")
        : (t.mode === "timer" ? `Timer · ${Math.round(t.durationSec / 60)}m` : "Cronômetro livre");
      modeBadge.className = `pill ${t.alarmRinging ? "pill-danger" : t.running ? "pill-sage" : "pill-violet"}`;
    }

    const startBtn = $("std-focus-start-btn");
    if (startBtn) {
      startBtn.textContent = t.running ? "Pausar" : (t.elapsedSec > 0 ? "Continuar" : "Iniciar Foco");
    }

    $("std-focus-stop-alarm-btn")?.classList.toggle("hidden", !t.alarmRinging);
    $("std-focus-finish-btn")?.classList.toggle("hidden", t.elapsedSec < 30 && !t.running);

    document.querySelectorAll("[data-focus-preset]").forEach((btn) => {
      const mins = Number(btn.dataset.focusPreset);
      const isActive = t.mode === "timer" && t.durationSec === mins * 60;
      btn.classList.toggle("active", isActive);
    });
    $("std-focus-sw-btn")?.classList.toggle("active", t.mode === "stopwatch");
  }

  function syncFocusSelectors() {
    const subjSel = $("std-focus-subject");
    if (!subjSel) return;
    const subjects = getSubjects();
    const prevSubj = stdState.timer.subjectId || (stdState.selectedSubjectId ? String(stdState.selectedSubjectId) : "");

    subjSel.innerHTML = subjects.length
      ? subjects.map((s) => `<option value="${s.id}">${esc(s.name)} (${esc(s.area)})</option>`).join("")
      : `<option value="">Cadastre uma matéria primeiro</option>`;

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
      `<option value="">Assunto livre (digitar abaixo)</option>` +
      topics
        .map((t) => `<option value="${t.id}">${t.module_name ? `[${esc(t.module_name)}] ` : ""}${esc(t.title)}</option>`)
        .join("");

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
    });
  }

  // ==================== MODAIS MONTADOS NO BODY ====================

  function mountStudyModals() {
    $("std-modals-root")?.remove();
    const root = document.createElement("div");
    root.id = "std-modals-root";
    root.innerHTML = `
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
              <div><label for="ss-name">Matéria</label><input type="text" id="ss-name" placeholder="Ex: Python, Mandarim, Cálculo..." required /></div>
              <div>
                <label for="ss-area">Área</label>
                <input type="text" id="ss-area" list="ss-area-list" value="Geral" placeholder="Ex: Programação, Idiomas, Exatas..." required />
                <datalist id="ss-area-list">
                  <option value="Programação"></option>
                  <option value="Idiomas"></option>
                  <option value="Matemática"></option>
                  <option value="Linguística & Escrita"></option>
                  <option value="Carreira / Tech"></option>
                  <option value="Cultura & História"></option>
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
                <input type="number" min="0" id="ss-target" value="0" placeholder="0 = sem meta rígida" />
              </div>
            </div>
            <div>
              <label for="ss-desc">Objetivo / Foco (opcional)</label>
              <textarea id="ss-desc" rows="2" placeholder="Ex: Foco em compreensão conceitual e prática real..."></textarea>
            </div>
            <label class="toggle-box">
              <input type="checkbox" id="ss-pinned" />
              <span>Fixar matéria no topo ★</span>
            </label>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-subject-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Matéria</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Novo / Editar Tópico / Assunto -->
      <div id="std-topic-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:500px;">
          <div class="fin-modal-header">
            <h2 id="std-topic-modal-title">Novo Tópico / Assunto</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-topic-modal">&times;</button>
          </div>
          <form id="std-topic-form" class="form-grid">
            <input type="hidden" id="st-edit-id" value="" />
            <div><label for="st-title">Tópico / Assunto</label><input type="text" id="st-title" placeholder="Ex: List Comprehension, Tons do Mandarim, Frações..." required /></div>
            <div class="row-3">
              <div><label for="st-module">Módulo / Sub-área</label><input type="text" id="st-module" placeholder="Ex: Fundamentos, Pinyin..." /></div>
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
            <div><label for="st-notes">Dúvidas / Observações</label><textarea id="st-notes" rows="3" placeholder="O que precisa entender melhor ou praticar..."></textarea></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-topic-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Tópico</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Novo / Editar Resumo no Caderno -->
      <div id="std-note-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:580px;">
          <div class="fin-modal-header">
            <h2 id="std-note-modal-title">Novo Resumo / Conceito</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-note-modal">&times;</button>
          </div>
          <form id="std-note-form" class="form-grid">
            <input type="hidden" id="sn-edit-id" value="" />
            <div class="row-2">
              <div><label for="sn-title">Título do conceito</label><input type="text" id="sn-title" placeholder="Ex: Diferença entre JOINs, Regras de tons..." required /></div>
              <div>
                <label for="sn-category">Categoria</label>
                <input type="text" id="sn-category" list="sn-cat-list" value="Conceito" required />
                <datalist id="sn-cat-list">
                  <option value="Conceito"></option>
                  <option value="Resumo"></option>
                  <option value="Exemplos"></option>
                  <option value="Dúvidas"></option>
                  <option value="Vocabulário"></option>
                  <option value="Fórmulas / Sintaxe"></option>
                </datalist>
              </div>
            </div>
            <div>
              <label for="sn-content">Conteúdo</label>
              <textarea id="sn-content" rows="8" placeholder="Explique com suas palavras, cole exemplos de código, anote padrões..."></textarea>
            </div>
            <label class="toggle-box">
              <input type="checkbox" id="sn-pinned" />
              <span>Fixar no topo do caderno ★</span>
            </label>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-note-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Resumo</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Novo Material / Link -->
      <div id="std-resource-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:480px;">
          <div class="fin-modal-header">
            <h2>Adicionar Material / Link</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-resource-modal">&times;</button>
          </div>
          <form id="std-resource-form" class="form-grid">
            <div class="row-2">
              <div><label for="sr-title">Título</label><input type="text" id="sr-title" placeholder="Ex: Documentação Python, Curso X..." required /></div>
              <div>
                <label for="sr-type">Tipo</label>
                <select id="sr-type">
                  <option value="Curso">Curso</option>
                  <option value="Documentação">Documentação</option>
                  <option value="Vídeo">Vídeo / Playlist</option>
                  <option value="Livro">Livro / PDF</option>
                  <option value="Exercícios">Exercícios / Prática</option>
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
            <div><label for="sr-notes">Observação (opcional)</label><input type="text" id="sr-notes" placeholder="Capítulo atual, aula onde parei..." /></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-resource-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Material</button>
            </div>
          </form>
        </div>
      </div>

      <!-- Modal: Registrar Sessão de Estudo -->
      <div id="std-session-modal" class="fin-modal-overlay hidden">
        <div class="fin-modal-box" style="max-width:500px;">
          <div class="fin-modal-header">
            <h2>Registrar Sessão de Estudo</h2>
            <button type="button" class="modal-close-x" data-close-modal="std-session-modal">&times;</button>
          </div>
          <form id="std-session-form" class="form-grid">
            <input type="hidden" id="ses-mode" value="manual" />
            <div class="row-2">
              <div><label for="ses-subject">Matéria</label><select id="ses-subject" required></select></div>
              <div><label for="ses-topic-id">Vincular a tópico (opcional)</label><select id="ses-topic-id"></select></div>
            </div>
            <div class="row-2">
              <div><label for="ses-date">Data</label><input type="date" id="ses-date" required /></div>
              <div><label for="ses-duration">Duração (minutos)</label><input type="number" min="1" max="1440" id="ses-duration" value="45" required /></div>
            </div>
            <div><label for="ses-topic-text">O que estudou</label><input type="text" id="ses-topic-text" placeholder="Ex: Exercícios de frações, Aula 4 de Pinyin..." required /></div>
            <div><label for="ses-notes">Notas da sessão (opcional)</label><textarea id="ses-notes" rows="3" placeholder="O que destravou, o que precisa revisar..."></textarea></div>
            <div class="modal-footer">
              <button type="button" class="btn-secondary" data-close-modal="std-session-modal">Cancelar</button>
              <button type="submit" class="btn-primary">Salvar Sessão</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(root);
  }

  // ==================== CARREGAMENTO ====================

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

  // ==================== RENDERIZAÇÃO ====================

  function renderStudies() {
    const s = stdState.summary;
    if (!s) return;

    setText("std-kpi-total", fmtHours(s.total_minutes));
    setText("std-kpi-total-sub", `${s.total_sessions} sessão(ões) registradas`);

    setText("std-kpi-7d", fmtHours(s.minutes_7d));
    setText("std-kpi-7d-sub", s.minutes_today > 0 ? `Hoje: ${fmtHours(s.minutes_today)}` : "Ainda sem sessão hoje");

    setText("std-kpi-30d", fmtHours(s.minutes_30d));
    setText("std-kpi-30d-sub", `${s.days_studied_30d} dia(s) com estudo no mês`);

    setText("std-kpi-topics", `${s.mastered_topics}/${s.total_topics}`);
    setText(
      "std-kpi-topics-sub",
      s.review_topics > 0
        ? `${s.review_topics} tópico(s) para revisar`
        : s.total_topics > 0
        ? `${Math.round((s.mastered_topics / s.total_topics) * 100)}% dominado`
        : "Adicione tópicos nas matérias"
    );

    // Popula filtro de áreas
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
      listEl.innerHTML = `<p class="muted small">Nenhuma matéria encontrada. Clique em <strong>+ Nova Matéria</strong> no topo.</p>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((subj) => {
        const isSel = subj.id === stdState.selectedSubjectId;
        const accent = COLOR_BORDER[subj.color] || COLOR_BORDER.violet;
        const pct = subj.topics_total ? Math.round((subj.topics_mastered / subj.topics_total) * 100) : 0;

        return `
          <div class="item-card column" data-std-select="${subj.id}" style="cursor:pointer; border-left:3px solid ${accent}; ${isSel ? "background:rgba(124,58,237,0.09);" : ""}">
            <div class="item-top" style="gap:6px;">
              <strong>${subj.is_pinned ? "★ " : ""}${esc(subj.name)}</strong>
              <span class="pill pill-violet">${fmtHours(subj.total_minutes)}</span>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:2px;">
              <span class="pill pill-neutral">${esc(subj.area)}</span>
              ${subj.topics_total ? `<span class="pill pill-sage">${subj.topics_mastered}/${subj.topics_total} tópicos</span>` : ""}
              ${subj.minutes_7d ? `<span class="pill pill-sky">7d: ${fmtHours(subj.minutes_7d)}</span>` : ""}
            </div>
            ${subj.topics_total ? `<div class="progress-track" style="margin-top:4px;"><div class="progress-fill" style="width:${pct}%"></div></div>` : ""}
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
      panel.innerHTML = `<p class="muted small">Selecione uma matéria à esquerda ou clique em <strong>+ Nova Matéria</strong> para organizar seus assuntos, tópicos, resumos e horas estudadas.</p>`;
      return;
    }

    const accent = COLOR_BORDER[subj.color] || COLOR_BORDER.violet;
    const topicsPct = subj.topics_total ? Math.round((subj.topics_mastered / subj.topics_total) * 100) : 0;
    const weekGoalHtml =
      subj.target_minutes_per_week > 0
        ? ` · Meta semanal: ${fmtHours(subj.minutes_7d)} / ${fmtHours(subj.target_minutes_per_week)}`
        : "";

    const subjSessions = (stdState.summary?.recent_sessions || []).filter((s) => s.subject_id === subj.id);

    let tabBody = "";
    if (stdState.activeTab === "topics") tabBody = renderTopicsTab(subj);
    else if (stdState.activeTab === "notes") tabBody = renderNotesTab(subj);
    else if (stdState.activeTab === "resources") tabBody = renderResourcesTab(subj);
    else tabBody = renderSessionsTab(subj, subjSessions);

    panel.innerHTML = `
      <div class="item-top" style="gap:10px; flex-wrap:wrap; margin-bottom:10px; padding-left:10px; border-left:3px solid ${accent};">
        <div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <h2 style="margin:0;">${subj.is_pinned ? "★ " : ""}${esc(subj.name)}</h2>
            <span class="pill pill-neutral">${esc(subj.area)}</span>
            <span class="pill pill-violet">Total: ${fmtHours(subj.total_minutes)}</span>
            <span class="pill pill-sky">30d: ${fmtHours(subj.minutes_30d)}</span>
          </div>
          ${subj.description ? `<p class="muted small" style="margin-top:5px;">${esc(subj.description)}</p>` : ""}
        </div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn-primary" data-std-focus-subject="${subj.id}">⏱ Focar</button>
          <button type="button" class="btn-secondary" data-std-log-subject="${subj.id}">+ Sessão</button>
          <button type="button" class="btn-chip" data-std-edit-subject="${subj.id}">Editar</button>
          <button type="button" class="btn-delete" data-std-del-subject="${subj.id}">Excluir</button>
        </div>
      </div>

      <div style="margin-bottom:12px;">
        <div class="item-top small muted" style="margin-bottom:4px;">
          <span>Trilha de tópicos: <strong>${subj.topics_mastered}/${subj.topics_total}</strong> (${topicsPct}%)${weekGoalHtml}</span>
          <span>${subj.sessions_count} sessão(ões)</span>
        </div>
        <div class="progress-track"><div class="progress-fill violet" style="width:${topicsPct}%"></div></div>
      </div>

      <div class="subtabs" style="margin-bottom:12px;">
        <button type="button" class="subtab-btn ${stdState.activeTab === "topics" ? "active" : ""}" data-std-tab="topics">Tópicos &amp; Assuntos (${subj.topics_total})</button>
        <button type="button" class="subtab-btn ${stdState.activeTab === "notes" ? "active" : ""}" data-std-tab="notes">Caderno / Resumos (${(subj.study_notes || []).length})</button>
        <button type="button" class="subtab-btn ${stdState.activeTab === "resources" ? "active" : ""}" data-std-tab="resources">Materiais (${(subj.resources || []).length})</button>
        <button type="button" class="subtab-btn ${stdState.activeTab === "sessions" ? "active" : ""}" data-std-tab="sessions">Sessões (${subjSessions.length})</button>
      </div>

      ${tabBody}
    `;
  }

  function renderTopicsTab(subj) {
    const topics = (subj.topics || []).filter((t) => {
      if (stdState.topicStatusFilter === "open") return t.status !== "dominado";
      if (stdState.topicStatusFilter && t.status !== stdState.topicStatusFilter) return false;
      return true;
    });

    // Agrupa por módulo / sub-área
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
                      <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex:1; min-width:190px;">
                        <button type="button" class="pill clickable-status ${st.cls}" data-st-cycle="${t.id}" data-current="${t.status}" title="Clique para alternar etapa">
                          ${esc(st.label)}
                        </button>
                        <strong style="${isDone ? "text-decoration:line-through;" : ""}">${esc(t.title)}</strong>
                        ${t.priority !== "media" ? `<span class="pill ${pr.cls}">${esc(pr.label)}</span>` : ""}
                      </div>
                      <div style="display:flex; gap:5px; flex-wrap:wrap;">
                        <button type="button" class="btn-chip" data-st-focus="${t.id}" title="Abrir Modo Foco neste tópico">⏱ Focar</button>
                        <button type="button" class="btn-chip" data-st-toggle-done="${t.id}" data-done="${isDone ? "1" : "0"}" style="${isDone ? "" : "border-color:rgba(34,197,94,0.45); color:#4ade80;"}">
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
      : `<p class="muted small">Nenhum tópico cadastrado ainda. Adicione assuntos acima para montar sua trilha de estudos no seu ritmo.</p>`;

    return `
      <form id="std-quick-topic-form" style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
        <input type="text" id="std-quick-topic-title" placeholder="Novo tópico / assunto em ${esc(subj.name)}..." style="flex:1; min-width:190px;" required />
        <input type="text" id="std-quick-topic-mod" placeholder="Módulo (opcional)" style="width:155px;" />
        <button type="submit" class="btn-primary">+ Adicionar</button>
        <button type="button" class="btn-secondary" data-std-open-topic-modal="1">+ Detalhado</button>
      </form>

      <div class="fin-filters" style="margin-bottom:10px;">
        <select id="std-filter-topic-status" style="width:175px;">
          <option value="" ${stdState.topicStatusFilter === "" ? "selected" : ""}>Todos os status</option>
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

  function renderNotesTab(subj) {
    const notes = subj.study_notes || [];
    const listHtml = notes.length
      ? notes
          .map((n) => `
            <div class="item-card column">
              <div class="item-top" style="gap:8px; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <strong>${n.is_pinned ? "★ " : ""}${esc(n.title)}</strong>
                  <span class="pill pill-violet">${esc(n.category)}</span>
                  <span class="muted small">${fmtDateBR(n.updated_at)}</span>
                </div>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="btn-chip" data-sn-edit="${n.id}">Editar</button>
                  <button type="button" class="btn-delete" data-sn-del="${n.id}">Excluir</button>
                </div>
              </div>
              ${n.content ? `<div class="small muted" style="white-space:pre-wrap; margin-top:4px;">${esc(n.content)}</div>` : ""}
            </div>
          `)
          .join("")
      : `<p class="muted small">Nenhum resumo salvo nesta matéria. Organize conceitos e explicações por tópico.</p>`;

    return `
      <div class="item-top" style="margin-bottom:10px;">
        <span class="muted small">Caderno organizado por conceito / categoria (sem precisar criar uma nota por aula).</span>
        <button type="button" class="btn-primary" data-std-open-note-modal="1">+ Novo Resumo</button>
      </div>
      <div class="stack">${listHtml}</div>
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
                  <button type="button" class="pill clickable-status ${st.cls}" data-sr-cycle="${r.id}" data-current="${r.status}" title="Mudar status">${esc(st.label)}</button>
                  <button type="button" class="btn-delete" data-sr-del="${r.id}">Excluir</button>
                </div>
              </div>
            `;
          })
          .join("")
      : `<p class="muted small">Nenhum material salvo ainda (cursos, livros, docs, playlists, exercícios).</p>`;

    return `
      <div class="item-top" style="margin-bottom:10px;">
        <span class="muted small">Guarde seus links, cursos e livros desta matéria.</span>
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
      : `<p class="muted small">Nenhuma sessão registrada em ${esc(subj.name)} ainda. Use o Modo Foco ou clique em <strong>+ Registrar Sessão</strong>.</p>`;

    return `
      <div class="item-top" style="margin-bottom:10px;">
        <span class="muted small">Total acumulado: <strong>${fmtHours(subj.total_minutes)}</strong> · Últimos 7 dias: <strong>${fmtHours(subj.minutes_7d)}</strong></span>
        <button type="button" class="btn-primary" data-std-log-subject="${subj.id}">+ Registrar Sessão</button>
      </div>
      <div class="stack">${listHtml}</div>
    `;
  }

  // ==================== ABRIR MODAIS ====================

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

  function openTopicModal(existing = null) {
    $("std-topic-form")?.reset();
    setVal("st-edit-id", existing ? String(existing.id) : "");
    setText("std-topic-modal-title", existing ? "Editar Tópico" : "Novo Tópico / Assunto");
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

  function openNoteModal(existing = null) {
    $("std-note-form")?.reset();
    setVal("sn-edit-id", existing ? String(existing.id) : "");
    setText("std-note-modal-title", existing ? "Editar Resumo" : "Novo Resumo / Conceito");
    if (existing) {
      setVal("sn-title", existing.title);
      setVal("sn-category", existing.category || "Conceito");
      setVal("sn-content", existing.content || "");
      setChecked("sn-pinned", existing.is_pinned);
    } else {
      setVal("sn-category", "Conceito");
    }
    openModal("std-note-modal");
    setTimeout(() => $("sn-title")?.focus(), 40);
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
      topics
        .map((t) => `<option value="${t.id}">${t.module_name ? `[${esc(t.module_name)}] ` : ""}${esc(t.title)}</option>`)
        .join("");
    if (preselectTopicId && topics.some((t) => String(t.id) === String(preselectTopicId))) {
      sel.value = String(preselectTopicId);
    }
  }

  function openSessionModal(defaults = {}) {
    const subjects = getSubjects();
    if (!subjects.length) {
      toast("Cadastre pelo menos uma matéria antes de registrar uma sessão.", "warning");
      openSubjectModal();
      return;
    }

    $("std-session-form")?.reset();
    const subjSel = $("ses-subject");
    if (subjSel) {
      subjSel.innerHTML = subjects.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
      const pick = defaults.subject_id || stdState.selectedSubjectId || subjects[0].id;
      subjSel.value = String(pick);
      populateSessionTopics(subjSel.value, defaults.topic_id || "");
    }

    setVal("ses-date", todayStr);
    setVal("ses-duration", String(defaults.duration_minutes || 45));
    setVal("ses-topic-text", defaults.topic_studied || "");
    setVal("ses-mode", defaults.mode || "manual");
    openModal("std-session-modal");
    setTimeout(() => $("ses-topic-text")?.focus(), 40);
  }

  function launchFocusFor(subjectId, topic = null) {
    stdState.focusOpen = true;
    stdState.timer.subjectId = String(subjectId);
    stdState.timer.topicId = topic ? String(topic.id) : "";
    syncFocusSelectors();
    if (topic) {
      setVal("std-focus-topic-text", topic.title);
    }
    updateFocusUI();
    $("std-focus-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // ==================== EVENTOS ====================

  function bindEvents() {
    on("std-open-subject-btn", "click", () => openSubjectModal());
    on("std-open-session-btn", "click", () => openSessionModal());
    on("std-open-focus-btn", "click", () => {
      stdState.focusOpen = !stdState.focusOpen;
      updateFocusUI();
    });

    on("std-search", "input", renderSubjectsList);
    on("std-filter-area", "change", renderSubjectsList);

    // Controles do Modo Foco
    on("std-focus-start-btn", "click", () => {
      if (stdState.timer.running) pauseFocus();
      else startFocus();
    });
    on("std-focus-reset-btn", "click", resetFocus);
    on("std-focus-finish-btn", "click", finishFocusAndOpenLog);
    on("std-focus-stop-alarm-btn", "click", stopAlarm);
    on("std-focus-test-sound-btn", "click", () => {
      playChimeOnce();
      toast("Som do alarme testado!", "info");
    });

    document.querySelectorAll("[data-focus-preset]").forEach((btn) => {
      btn.addEventListener("click", () => setFocusPreset(Number(btn.dataset.focusPreset), "timer"));
    });

    on("std-focus-sw-btn", "click", () => setFocusPreset(25, "stopwatch"));

    on("std-focus-custom-btn", "click", () => {
      const val = Number(getVal("std-focus-custom-min"));
      if (!val || val < 1 || val > 300) {
        toast("Digite um tempo entre 1 e 300 minutos.", "warning");
        return;
      }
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

    on("ses-subject", "change", (e) => populateSessionTopics(e.target.value));
    on("ses-topic-id", "change", (e) => {
      if (!e.target.value) return;
      const subj = getSubjects().find((s) => String(s.id) === String(getVal("ses-subject")));
      const tp = subj?.topics?.find((x) => String(x.id) === String(e.target.value));
      if (tp && !getVal("ses-topic-text").trim()) {
        setVal("ses-topic-text", tp.title);
      }
    });

    // Submit: Matéria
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
        let saved;
        if (editId) {
          saved = await req(`/api/subjects/${editId}`, { method: "PATCH", body: payload });
          toast("Matéria atualizada!", "success");
        } else {
          saved = await req("/api/subjects", { method: "POST", body: payload });
          toast("Matéria criada!", "success");
        }
        closeModal("std-subject-modal");
        await loadStudies(saved.id);
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Tópico detalhado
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

    // Submit: Resumo
    on("std-note-form", "submit", async (e) => {
      e.preventDefault();
      const subj = getSelectedSubject();
      if (!subj) return;
      const editId = getVal("sn-edit-id");
      const payload = {
        title: getVal("sn-title").trim(),
        category: getVal("sn-category").trim() || "Conceito",
        content: getVal("sn-content") || "",
        is_pinned: getChecked("sn-pinned"),
      };
      if (!payload.title) return;

      try {
        if (editId) {
          await req(`/api/studies/notes/${editId}`, { method: "PATCH", body: payload });
          toast("Resumo atualizado!", "success");
        } else {
          await req(`/api/subjects/${subj.id}/notes`, { method: "POST", body: payload });
          toast("Resumo salvo!", "success");
        }
        closeModal("std-note-modal");
        await loadStudies(subj.id);
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submit: Material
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

    // Submit: Sessão
    on("std-session-form", "submit", async (e) => {
      e.preventDefault();
      const subjectId = Number(getVal("ses-subject"));
      if (!subjectId) return;
      const topicIdVal = getVal("ses-topic-id");
      const payload = {
        subject_id: subjectId,
        topic_id: topicIdVal ? Number(topicIdVal) : null,
        study_date: getVal("ses-date") || todayStr,
        duration_minutes: Number(getVal("ses-duration")) || 1,
        topic_studied: getVal("ses-topic-text").trim() || "Estudo",
        mode: getVal("ses-mode") || "manual",
        notes: getVal("ses-notes").trim() || null,
      };

      try {
        await req("/api/sessions", { method: "POST", body: payload });
        closeModal("std-session-modal");
        if (payload.mode !== "manual") resetFocus();
        await loadStudies(subjectId);
        toast(`Sessão de ${fmtHours(payload.duration_minutes)} registrada!`, "success");
      } catch (err) {
        toast(err.message, "danger");
      }
    });

    // Submits delegados (quick topic)
    on("studies-view", "submit", async (e) => {
      if (e.target.id === "std-quick-topic-form") {
        e.preventDefault();
        const subj = getSelectedSubject();
        if (!subj) return;
        const title = getVal("std-quick-topic-title").trim();
        if (!title) return;
        try {
          await req(`/api/subjects/${subj.id}/topics`, {
            method: "POST",
            body: {
              title,
              module_name: getVal("std-quick-topic-mod").trim() || null,
              status: "a_estudar",
              priority: "media",
            },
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
      }
    });

    // Cliques delegados dentro de #studies-view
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

      const focusSubj = e.target.closest("[data-std-focus-subject]");
      if (focusSubj) {
        launchFocusFor(focusSubj.dataset.stdFocusSubject, null);
        return;
      }

      const logSubj = e.target.closest("[data-std-log-subject]");
      if (logSubj) {
        openSessionModal({ subject_id: logSubj.dataset.stdLogSubject });
        return;
      }

      const editSubj = e.target.closest("[data-std-edit-subject]");
      if (editSubj) {
        const subj = getSelectedSubject();
        if (subj) openSubjectModal(subj);
        return;
      }

      const delSubj = e.target.closest("[data-std-del-subject]");
      if (delSubj) {
        const subj = getSelectedSubject();
        if (!subj) return;
        const ok = await window.atlasUI.confirm({
          title: `Excluir "${subj.name}"?`,
          message: "Todos os tópicos, resumos, materiais e sessões desta matéria serão removidos.",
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

      if (e.target.closest("[data-std-open-topic-modal]")) { openTopicModal(); return; }
      if (e.target.closest("[data-std-open-note-modal]")) { openNoteModal(); return; }
      if (e.target.closest("[data-std-open-resource-modal]")) { openResourceModal(); return; }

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
        const nextStatus = toggleDone.dataset.done === "1" ? "revisar" : "dominado";
        try {
          await req(`/api/studies/topics/${id}`, { method: "PATCH", body: { status: nextStatus } });
          await loadStudies(stdState.selectedSubjectId);
          toast(nextStatus === "dominado" ? "Tópico marcado como dominado!" : "Tópico movido para revisão.", "success");
        } catch (err) {
          toast(err.message, "danger");
        }
        return;
      }

      const cycleTopic = e.target.closest("[data-st-cycle]");
      if (cycleTopic) {
        const id = cycleTopic.dataset.stCycle;
        const cur = cycleTopic.dataset.current;
        const next = TOPIC_CYCLE[(TOPIC_CYCLE.indexOf(cur) + 1) % TOPIC_CYCLE.length];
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
        const cardEl = delTopic.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo tópico...",
          cardEl,
          onCommit: async () => {
            await req(`/api/studies/topics/${id}`, { method: "DELETE" });
            await loadStudies(stdState.selectedSubjectId);
          },
        });
        return;
      }

      const editNote = e.target.closest("[data-sn-edit]");
      if (editNote) {
        const nt = getSelectedSubject()?.study_notes?.find((n) => String(n.id) === editNote.dataset.snEdit);
        if (nt) openNoteModal(nt);
        return;
      }

      const delNote = e.target.closest("[data-sn-del]");
      if (delNote) {
        const id = delNote.dataset.snDel;
        const cardEl = delNote.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo resumo...",
          cardEl,
          onCommit: async () => {
            await req(`/api/studies/notes/${id}`, { method: "DELETE" });
            await loadStudies(stdState.selectedSubjectId);
          },
        });
        return;
      }

      const cycleRes = e.target.closest("[data-sr-cycle]");
      if (cycleRes) {
        const id = cycleRes.dataset.srCycle;
        const cur = cycleRes.dataset.current;
        const next = RES_CYCLE[(RES_CYCLE.indexOf(cur) + 1) % RES_CYCLE.length];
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
        const cardEl = delRes.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo material...",
          cardEl,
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
        const cardEl = delSes.closest(".item-card");
        window.atlasUI.deleteWithUndo({
          label: "Excluindo sessão...",
          cardEl,
          onCommit: async () => {
            await req(`/api/sessions/${id}`, { method: "DELETE" });
            await loadStudies(stdState.selectedSubjectId);
          },
        });
      }
    });
  }

  function init() {
    mountStudyModals();
    bindEvents();
    loadStudies();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();