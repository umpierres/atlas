(() => {
  const notesState = {
    notes: [],
    allCategories: new Set(),
    selectedId: null,
    isDraftPinned: false,
  };

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtDateTime(iso) {
    if (!iso) return "";
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    return dt.toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const toast = (msg, type = "info") => window.atlasUI.toast(msg, { type });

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

  async function loadNotes(selectNoteId = undefined) {
    const params = new URLSearchParams();
    const q = document.getElementById("notes-search")?.value?.trim();
    const cat = document.getElementById("notes-filter-cat")?.value;
    const pinned = document.getElementById("notes-filter-pinned")?.checked;

    if (q) params.set("search", q);
    if (cat) params.set("category", cat);
    if (pinned) params.set("pinned_only", "true");

    try {
      const list = await req(`/api/notes?${params.toString()}`);
      notesState.notes = list;
      list.forEach((n) => {
        if (n.category) notesState.allCategories.add(n.category);
      });

      if (selectNoteId !== undefined) {
        notesState.selectedId = selectNoteId;
      } else if (notesState.selectedId && !list.some((n) => n.id === notesState.selectedId)) {
        notesState.selectedId = list[0]?.id || null;
      } else if (!notesState.selectedId && list.length) {
        notesState.selectedId = list[0].id;
      }

      renderCategoryFilter();
      renderNotesList();
      renderEditor();
    } catch (err) {
      toast(`Anotações: ${err.message}`, "danger");
    }
  }

  function renderCategoryFilter() {
    const sel = document.getElementById("notes-filter-cat");
    const current = sel.value;
    const cats = Array.from(notesState.allCategories).sort((a, b) => a.localeCompare(b));
    sel.innerHTML =
      `<option value="">Todas categorias</option>` +
      cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    sel.value = current;
  }

  function renderNotesList() {
    const el = document.getElementById("notes-list");
    if (!notesState.notes.length) {
      el.innerHTML = `<p class="muted small">Nenhuma anotação encontrada. Clique em <strong>+ Nova Anotação</strong>.</p>`;
      return;
    }

    el.innerHTML = notesState.notes
      .map((n) => {
        const tagsHtml = n.tags
          ? n.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean)
              .slice(0, 3)
              .map((t) => `<span class="pill pill-neutral">#${esc(t)}</span>`)
              .join("")
          : "";

        return `
          <div class="note-list-item color-${esc(n.color)} ${n.id === notesState.selectedId ? "selected" : ""}" data-select-note="${n.id}">
            <div class="item-top">
              <strong class="small">${n.is_pinned ? "📌 " : ""}${esc(n.title)}</strong>
              <span class="muted" style="font-size:0.7rem;">${fmtDateTime(n.updated_at)}</span>
            </div>
            ${n.content ? `<div class="note-preview">${esc(n.content)}</div>` : ""}
            <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:2px;">
              <span class="pill pill-${esc(n.color)}">${esc(n.category)}</span>
              ${tagsHtml}
            </div>
          </div>
        `;
      })
      .join("");
  }

  function updatePinButton(isPinned) {
    const btn = document.getElementById("note-pin-btn");
    btn.textContent = isPinned ? "📌 Fixada" : "Fixar";
    btn.style.borderColor = isPinned ? "var(--amber)" : "";
    btn.style.color = isPinned ? "var(--amber)" : "";
  }

  function renderEditor() {
    const emptyEl = document.getElementById("notes-empty-state");
    const formEl = document.getElementById("notes-form");
    const note = notesState.notes.find((n) => n.id === notesState.selectedId);

    if (!note && notesState.selectedId !== "NEW") {
      emptyEl.classList.remove("hidden");
      formEl.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    formEl.classList.remove("hidden");

    if (notesState.selectedId === "NEW") {
      document.getElementById("note-id").value = "";
      document.getElementById("note-title").value = "";
      document.getElementById("note-category").value = document.getElementById("notes-filter-cat").value || "Geral";
      document.getElementById("note-tags").value = "";
      document.getElementById("note-color").value = "violet";
      document.getElementById("note-content").value = "";
      document.getElementById("note-meta-info").textContent = "Nova anotação (não salva)";
      document.getElementById("note-del-btn").classList.add("hidden");
      notesState.isDraftPinned = false;
      updatePinButton(false);
    } else {
      document.getElementById("note-id").value = String(note.id);
      document.getElementById("note-title").value = note.title;
      document.getElementById("note-category").value = note.category || "Geral";
      document.getElementById("note-tags").value = note.tags || "";
      document.getElementById("note-color").value = note.color || "violet";
      document.getElementById("note-content").value = note.content || "";
      document.getElementById("note-meta-info").textContent = `Atualizada em ${fmtDateTime(note.updated_at)}`;
      document.getElementById("note-del-btn").classList.remove("hidden");
      notesState.isDraftPinned = Boolean(note.is_pinned);
      updatePinButton(note.is_pinned);
    }
  }

  async function saveCurrentNote() {
    const id = document.getElementById("note-id").value;
    const title = document.getElementById("note-title").value.trim();
    if (!title) {
      toast("Informe um título para a anotação.", "warning");
      document.getElementById("note-title").focus();
      return;
    }

    const payload = {
      title,
      category: document.getElementById("note-category").value.trim() || "Geral",
      tags: document.getElementById("note-tags").value.trim() || null,
      color: document.getElementById("note-color").value,
      content: document.getElementById("note-content").value,
      is_pinned: notesState.isDraftPinned,
    };

    try {
      if (id) {
        const updated = await req(`/api/notes/${id}`, { method: "PATCH", body: payload });
        await loadNotes(updated.id);
        toast("Anotação salva!", "success");
      } else {
        const created = await req("/api/notes", { method: "POST", body: payload });
        await loadNotes(created.id);
        toast("Anotação criada!", "success");
      }
    } catch (err) {
      toast(err.message, "danger");
    }
  }

  // ==================== EVENTOS ====================

  document.getElementById("notes-new-btn").addEventListener("click", () => {
    notesState.selectedId = "NEW";
    renderNotesList();
    renderEditor();
    setTimeout(() => document.getElementById("note-title").focus(), 30);
  });

  document.getElementById("notes-form").addEventListener("submit", (e) => {
    e.preventDefault();
    saveCurrentNote();
  });

  // Atalho Ctrl + S quando estiver na aba de Anotações
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      const notesView = document.getElementById("notes-view");
      if (notesView?.classList.contains("active") && !document.getElementById("notes-form").classList.contains("hidden")) {
        e.preventDefault();
        saveCurrentNote();
      }
    }
  });

  document.getElementById("note-pin-btn").addEventListener("click", async () => {
    notesState.isDraftPinned = !notesState.isDraftPinned;
    updatePinButton(notesState.isDraftPinned);
    const id = document.getElementById("note-id").value;
    if (id) {
      try {
        await req(`/api/notes/${id}`, { method: "PATCH", body: { is_pinned: notesState.isDraftPinned } });
        await loadNotes(Number(id));
      } catch (err) {
        toast(err.message, "danger");
      }
    }
  });

  document.getElementById("note-del-btn").addEventListener("click", () => {
    const id = document.getElementById("note-id").value;
    if (!id) return;
    const cardEl = document.querySelector(`[data-select-note="${id}"]`);
    window.atlasUI.deleteWithUndo({
      label: "Excluindo anotação...",
      cardEl,
      onCommit: async () => {
        await req(`/api/notes/${id}`, { method: "DELETE" });
        await loadNotes(null);
      },
    });
  });

  document.getElementById("notes-list").addEventListener("click", (e) => {
    const item = e.target.closest("[data-select-note]");
    if (!item) return;
    notesState.selectedId = Number(item.dataset.selectNote);
    renderNotesList();
    renderEditor();
  });

  let searchTimer = null;
  document.getElementById("notes-search").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadNotes(), 220);
  });
  document.getElementById("notes-filter-cat").addEventListener("change", () => loadNotes());
  document.getElementById("notes-filter-pinned").addEventListener("change", () => loadNotes());

  loadNotes();
})();