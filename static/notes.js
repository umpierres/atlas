(() => {
  const notesState = {
    notes: [],
    selectedId: null,
    isPinnedDraft: false,
    isNewDraft: false,
  };

  const COLOR_BORDER = {
    violet: "#7c3aed",
    sage: "#16a34a",
    sky: "#0284c7",
    rose: "#e11d48",
    coral: "#ea580c",
    amber: "#d97706",
    neutral: "#64748b",
  };

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function todayStr() {
    const dt = new Date();
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  }

  function fmtDate(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }

  function fmtDateTime(isoStr) {
    if (!isoStr) return "";
    const dt = new Date(isoStr);
    if (Number.isNaN(dt.getTime())) return "";
    return dt.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function daysUntil(iso) {
    if (!iso) return null;
    const t = todayStr();
    const [y1, m1, d1] = t.split("-").map(Number);
    const [y2, m2, d2] = iso.split("-").map(Number);
    return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
  }

  function buildDuePill(note) {
    if (!note.due_date) {
      return note.is_pending && !note.is_done
        ? `<span class="pill pill-neutral">Sem prazo</span>`
        : "";
    }
    if (note.is_done) {
      return `<span class="pill pill-neutral">Prazo: ${fmtDate(note.due_date)}</span>`;
    }
    const diff = daysUntil(note.due_date);
    if (diff < 0) {
      return `<span class="pill pill-danger">Atrasada (${fmtDate(note.due_date)})</span>`;
    }
    if (diff === 0) {
      return `<span class="pill pill-coral">Hoje (${fmtDate(note.due_date)})</span>`;
    }
    if (diff === 1) {
      return `<span class="pill pill-amber">Amanhã (${fmtDate(note.due_date)})</span>`;
    }
    if (diff <= 5) {
      return `<span class="pill pill-amber">Faltam ${diff}d (${fmtDate(note.due_date)})</span>`;
    }
    return `<span class="pill pill-sky">Até ${fmtDate(note.due_date)}</span>`;
  }

  function toast(msg, type = "info") {
    if (window.atlasUI?.toast) window.atlasUI.toast(msg, { type });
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

  function notifyGlobal() {
    window.dispatchEvent(new CustomEvent("atlas:data-changed"));
  }

  async function loadNotes(selectId = null, keepEditor = false) {
    try {
      notesState.notes = await req("/api/notes");
      populateCategoryFilter();

      if (selectId !== null) {
        notesState.selectedId = selectId;
        notesState.isNewDraft = false;
      } else if (
        notesState.selectedId &&
        !notesState.notes.some((n) => n.id === notesState.selectedId)
      ) {
        notesState.selectedId = null;
      }

      renderNotesList();

      if (!keepEditor) {
        const current = notesState.notes.find((n) => n.id === notesState.selectedId);
        if (current) {
          fillEditor(current);
        } else if (!notesState.isNewDraft) {
          showEmptyEditor();
        }
      }
    } catch (err) {
      console.error("Erro ao carregar anotações:", err);
      toast(`Anotações: ${err.message}`, "danger");
    }
  }

  function populateCategoryFilter() {
    const sel = document.getElementById("notes-filter-cat");
    if (!sel) return;
    const prev = sel.value;
    const cats = Array.from(new Set(notesState.notes.map((n) => n.category).filter(Boolean))).sort();
    sel.innerHTML =
      `<option value="">Todas categorias</option>` +
      cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    sel.value = cats.includes(prev) ? prev : "";
  }

  function renderNotesList() {
    const listEl = document.getElementById("notes-list");
    if (!listEl) return;

    const q = (document.getElementById("notes-search")?.value || "").trim().toLowerCase();
    const cat = document.getElementById("notes-filter-cat")?.value || "";
    const pinnedOnly = Boolean(document.getElementById("notes-filter-pinned")?.checked);
    const pendingFilter = document.getElementById("notes-filter-pending")?.value || "";

    const filtered = notesState.notes.filter((n) => {
      if (cat && n.category !== cat) return false;
      if (pinnedOnly && !n.is_pinned) return false;
      if (pendingFilter === "open" && (!n.is_pending || n.is_done)) return false;
      if (pendingFilter === "done" && !n.is_done) return false;
      if (pendingFilter === "notes_only" && n.is_pending) return false;
      if (q) {
        const hay = `${n.title} ${n.content || ""} ${n.tags || ""} ${n.category || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (!filtered.length) {
      listEl.innerHTML = `<p class="muted small">Nenhuma anotação encontrada para os filtros atuais.</p>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((n) => {
        const isSel = n.id === notesState.selectedId && !notesState.isNewDraft;
        const accent = COLOR_BORDER[n.color] || COLOR_BORDER.violet;
        const preview = (n.content || "").trim().slice(0, 90);
        const duePill = buildDuePill(n);

        return `
          <div class="item-card column" data-note-select="${n.id}" style="cursor:pointer; border-left:3px solid ${accent}; ${isSel ? "background:rgba(124,58,237,0.08);" : ""} ${n.is_done ? "opacity:0.62;" : ""}">
            <div class="item-top" style="gap:6px;">
              <div style="display:flex; align-items:center; gap:6px; min-width:0; flex:1;">
                ${n.is_pending ? `
                  <button type="button" class="pill clickable-status ${n.is_done ? "pill-sage" : "pill-amber"}" data-note-quick-done="${n.id}" data-done="${n.is_done ? "1" : "0"}" title="${n.is_done ? "Reabrir pendência" : "Marcar como feita"}">
                    ${n.is_done ? "✓ Feita" : "Fazer"}
                  </button>
                ` : ""}
                <strong style="${n.is_done ? "text-decoration:line-through;" : ""} overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                  ${n.is_pinned ? "★ " : ""}${esc(n.title)}
                </strong>
              </div>
              <span class="pill pill-neutral">${esc(n.category)}</span>
            </div>
            ${(duePill || n.tags) ? `
              <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:2px;">
                ${duePill}
                ${(n.tags || "")
                  .split(",")
                  .map((t) => t.trim())
                  .filter(Boolean)
                  .slice(0, 3)
                  .map((t) => `<span class="pill pill-violet">#${esc(t)}</span>`)
                  .join("")}
              </div>
            ` : ""}
            ${preview ? `<div class="muted small" style="margin-top:2px;">${esc(preview)}${n.content.length > 90 ? "…" : ""}</div>` : ""}
          </div>
        `;
      })
      .join("");
  }

  function showEmptyEditor() {
    document.getElementById("notes-empty-state")?.classList.remove("hidden");
    document.getElementById("notes-form")?.classList.add("hidden");
  }

  function updatePinButtonVisual() {
    const btn = document.getElementById("note-pin-btn");
    if (!btn) return;
    btn.textContent = notesState.isPinnedDraft ? "★ Fixada" : "Fixar";
    btn.className = notesState.isPinnedDraft ? "btn-primary" : "btn-secondary";
  }

  function fillEditor(note) {
    notesState.selectedId = note.id;
    notesState.isNewDraft = false;
    notesState.isPinnedDraft = Boolean(note.is_pinned);

    document.getElementById("notes-empty-state")?.classList.add("hidden");
    document.getElementById("notes-form")?.classList.remove("hidden");

    document.getElementById("note-id").value = String(note.id);
    document.getElementById("note-title").value = note.title || "";
    document.getElementById("note-category").value = note.category || "Geral";
    document.getElementById("note-tags").value = note.tags || "";
    document.getElementById("note-color").value = note.color || "violet";
    document.getElementById("note-content").value = note.content || "";

    const pendingEl = document.getElementById("note-is-pending");
    const doneEl = document.getElementById("note-is-done");
    const dueEl = document.getElementById("note-due-date");
    if (pendingEl) pendingEl.checked = Boolean(note.is_pending);
    if (doneEl) doneEl.checked = Boolean(note.is_done);
    if (dueEl) dueEl.value = note.due_date || "";

    document.getElementById("note-del-btn")?.classList.remove("hidden");
    const meta = document.getElementById("note-meta-info");
    if (meta) {
      meta.textContent = `Atualizada em ${fmtDateTime(note.updated_at)}`;
    }
    updatePinButtonVisual();
  }

  function openNewNoteDraft(asPending = false) {
    notesState.selectedId = null;
    notesState.isNewDraft = true;
    notesState.isPinnedDraft = false;

    document.getElementById("notes-empty-state")?.classList.add("hidden");
    document.getElementById("notes-form")?.classList.remove("hidden");

    document.getElementById("note-id").value = "";
    document.getElementById("note-title").value = "";
    document.getElementById("note-category").value = asPending ? "Pendências" : "Geral";
    document.getElementById("note-tags").value = "";
    document.getElementById("note-color").value = asPending ? "amber" : "violet";
    document.getElementById("note-content").value = "";

    const pendingEl = document.getElementById("note-is-pending");
    const doneEl = document.getElementById("note-is-done");
    const dueEl = document.getElementById("note-due-date");
    if (pendingEl) pendingEl.checked = asPending;
    if (doneEl) doneEl.checked = false;
    if (dueEl) dueEl.value = "";

    document.getElementById("note-del-btn")?.classList.add("hidden");
    const meta = document.getElementById("note-meta-info");
    if (meta) meta.textContent = "Nova anotação (não salva)";

    updatePinButtonVisual();
    renderNotesList();
    setTimeout(() => document.getElementById("note-title")?.focus(), 30);
  }

  async function saveCurrentNote() {
    const title = document.getElementById("note-title")?.value.trim();
    if (!title) {
      toast("Digite um título para a anotação.", "warning");
      return;
    }

    const editId = document.getElementById("note-id")?.value;
    const dueVal = document.getElementById("note-due-date")?.value || null;
    const payload = {
      title,
      category: document.getElementById("note-category")?.value.trim() || "Geral",
      tags: document.getElementById("note-tags")?.value.trim() || null,
      color: document.getElementById("note-color")?.value || "violet",
      content: document.getElementById("note-content")?.value || "",
      is_pinned: notesState.isPinnedDraft,
      is_pending: Boolean(document.getElementById("note-is-pending")?.checked),
      is_done: Boolean(document.getElementById("note-is-done")?.checked),
      due_date: dueVal,
    };

    try {
      let saved;
      if (editId) {
        saved = await req(`/api/notes/${editId}`, { method: "PATCH", body: payload });
        toast("Anotação salva!", "success");
      } else {
        saved = await req("/api/notes", { method: "POST", body: payload });
        toast("Anotação criada!", "success");
      }
      await loadNotes(saved.id);
      notifyGlobal();
    } catch (err) {
      toast(err.message, "danger");
    }
  }

  // ==================== EVENTOS ====================

  document.getElementById("notes-new-btn")?.addEventListener("click", () => openNewNoteDraft(false));
  document.getElementById("notes-new-pending-btn")?.addEventListener("click", () => openNewNoteDraft(true));

  document.getElementById("notes-search")?.addEventListener("input", renderNotesList);
  document.getElementById("notes-filter-cat")?.addEventListener("change", renderNotesList);
  document.getElementById("notes-filter-pinned")?.addEventListener("change", renderNotesList);
  document.getElementById("notes-filter-pending")?.addEventListener("change", renderNotesList);

  // Ao marcar prazo em uma nota nova, marca automaticamente como pendência
  document.getElementById("note-due-date")?.addEventListener("change", (e) => {
    const pendingEl = document.getElementById("note-is-pending");
    if (e.target.value && pendingEl && !pendingEl.checked) {
      pendingEl.checked = true;
    }
  });

  document.getElementById("note-pin-btn")?.addEventListener("click", async () => {
    notesState.isPinnedDraft = !notesState.isPinnedDraft;
    updatePinButtonVisual();
    const editId = document.getElementById("note-id")?.value;
    if (editId) {
      try {
        await req(`/api/notes/${editId}`, {
          method: "PATCH",
          body: { is_pinned: notesState.isPinnedDraft },
        });
        await loadNotes(Number(editId), true);
        notifyGlobal();
      } catch (err) {
        toast(err.message, "danger");
      }
    }
  });

  document.getElementById("note-del-btn")?.addEventListener("click", async () => {
    const editId = document.getElementById("note-id")?.value;
    if (!editId) return;
    const ok = window.atlasUI?.confirm
      ? await window.atlasUI.confirm({
          title: "Excluir anotação?",
          message: "Esta anotação será removida permanentemente.",
        })
      : confirm("Excluir esta anotação?");
    if (!ok) return;

    try {
      await req(`/api/notes/${editId}`, { method: "DELETE" });
      notesState.selectedId = null;
      notesState.isNewDraft = false;
      showEmptyEditor();
      await loadNotes();
      notifyGlobal();
      toast("Anotação excluída.", "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  });

  document.getElementById("notes-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await saveCurrentNote();
  });

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      const notesView = document.getElementById("notes-view");
      const form = document.getElementById("notes-form");
      if (notesView?.classList.contains("active") && form && !form.classList.contains("hidden")) {
        e.preventDefault();
        saveCurrentNote();
      }
    }
  });

  document.addEventListener("click", async (e) => {
    const quickDone = e.target.closest("[data-note-quick-done]");
    if (quickDone) {
      e.stopPropagation();
      const id = Number(quickDone.dataset.noteQuickDone);
      const nextDone = quickDone.dataset.done !== "1";
      try {
        await req(`/api/notes/${id}`, { method: "PATCH", body: { is_done: nextDone } });
        await loadNotes(notesState.selectedId);
        notifyGlobal();
        toast(nextDone ? "Pendência concluída!" : "Pendência reaberta.", "success");
      } catch (err) {
        toast(err.message, "danger");
      }
      return;
    }

    const card = e.target.closest("[data-note-select]");
    if (card) {
      const id = Number(card.dataset.noteSelect);
      const note = notesState.notes.find((n) => n.id === id);
      if (note) {
        fillEditor(note);
        renderNotesList();
      }
    }
  });

  // Sincronização quando a tela inicial concluir/abrir alguma pendência
  window.addEventListener("atlas:notes-refresh", () => {
    loadNotes(notesState.selectedId, notesState.isNewDraft);
  });

  window.addEventListener("atlas:open-note", async (e) => {
    const targetId = e.detail?.id;
    const createPending = Boolean(e.detail?.createPending);
    if (createPending) {
      openNewNoteDraft(true);
      return;
    }
    if (targetId) {
      if (!notesState.notes.some((n) => n.id === targetId)) {
        await loadNotes(targetId);
      } else {
        const note = notesState.notes.find((n) => n.id === targetId);
        if (note) {
          fillEditor(note);
          renderNotesList();
        }
      }
    }
  });

  loadNotes();
})();