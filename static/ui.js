(() => {
  function ensureContainers() {
    let stack = document.getElementById("atlas-toast-stack");
    if (!stack) {
      stack = document.createElement("div");
      stack.id = "atlas-toast-stack";
      stack.className = "atlas-toast-stack";
      document.body.appendChild(stack);
    }

    let modalRoot = document.getElementById("atlas-modal-root");
    if (!modalRoot) {
      modalRoot = document.createElement("div");
      modalRoot.id = "atlas-modal-root";
      document.body.appendChild(modalRoot);
    }

    return { stack, modalRoot };
  }

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  const ICONS = {
    success: `<svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`,
    danger: `<svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
    warning: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
    info: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
  };

  function toast(message, options = {}) {
    const {
      type = "info",
      duration = 3000,
      actionLabel = null,
      onAction = null,
      showProgress = false,
    } = options;

    const { stack } = ensureContainers();
    const el = document.createElement("div");
    el.className = `atlas-toast toast-${type}`;

    el.innerHTML = `
      <div class="atlas-toast-body">
        <span class="atlas-toast-icon">${ICONS[type] || ICONS.info}</span>
        <span class="atlas-toast-msg">${esc(message)}</span>
        ${actionLabel ? `<button type="button" class="atlas-toast-action">${esc(actionLabel)}</button>` : ""}
        <button type="button" class="atlas-toast-close" aria-label="Fechar">&times;</button>
      </div>
      ${showProgress ? `<div class="atlas-toast-bar"><div class="atlas-toast-bar-fill" style="animation-duration:${duration}ms"></div></div>` : ""}
    `;

    stack.appendChild(el);
    requestAnimationFrame(() => el.classList.add("visible"));

    let closed = false;
    const dismiss = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      el.classList.remove("visible");
      setTimeout(() => el.remove(), 220);
    };

    const timer = duration > 0 ? setTimeout(dismiss, duration) : null;

    el.querySelector(".atlas-toast-close").addEventListener("click", dismiss);

    if (actionLabel) {
      el.querySelector(".atlas-toast-action").addEventListener("click", () => {
        if (onAction) onAction();
        dismiss();
      });
    }

    return { dismiss };
  }

  function confirm({
    title = "Confirmar ação",
    message = "",
    buttons = [
      { label: "Cancelar", value: null, variant: "secondary" },
      { label: "Excluir", value: true, variant: "danger" },
    ],
  }) {
    const { modalRoot } = ensureContainers();
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "atlas-modal-backdrop";

      const btnsHtml = buttons
        .map(
          (b, idx) =>
            `<button type="button" class="atlas-modal-btn btn-variant-${b.variant || "secondary"}" data-btn-idx="${idx}">${esc(b.label)}</button>`
        )
        .join("");

      backdrop.innerHTML = `
        <div class="atlas-modal" role="dialog" aria-modal="true">
          <div class="atlas-modal-title">${esc(title)}</div>
          ${message ? `<p class="atlas-modal-msg">${esc(message)}</p>` : ""}
          <div class="atlas-modal-actions">${btnsHtml}</div>
        </div>
      `;

      modalRoot.appendChild(backdrop);
      requestAnimationFrame(() => backdrop.classList.add("visible"));

      const close = (value) => {
        document.removeEventListener("keydown", onKey);
        backdrop.classList.remove("visible");
        setTimeout(() => backdrop.remove(), 180);
        resolve(value);
      };

      const onKey = (e) => {
        if (e.key === "Escape") close(null);
      };
      document.addEventListener("keydown", onKey);

      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) {
          close(null);
          return;
        }
        const btn = e.target.closest("[data-btn-idx]");
        if (btn) {
          close(buttons[Number(btn.dataset.btnIdx)].value);
        }
      });
    });
  }

  function prompt({
    title = "Informar valor",
    message = "",
    placeholder = "",
    defaultValue = "",
    inputType = "text",
    confirmLabel = "Salvar",
  }) {
    const { modalRoot } = ensureContainers();
    return new Promise((resolve) => {
      const backdrop = document.createElement("div");
      backdrop.className = "atlas-modal-backdrop";

      backdrop.innerHTML = `
        <div class="atlas-modal" role="dialog" aria-modal="true">
          <div class="atlas-modal-title">${esc(title)}</div>
          ${message ? `<p class="atlas-modal-msg">${esc(message)}</p>` : ""}
          <form class="atlas-modal-form">
            <input type="${esc(inputType)}" class="atlas-modal-input" placeholder="${esc(placeholder)}" value="${esc(defaultValue)}" step="any" />
            <div class="atlas-modal-actions">
              <button type="button" class="atlas-modal-btn btn-variant-secondary" data-cancel>Cancelar</button>
              <button type="submit" class="atlas-modal-btn btn-variant-primary">${esc(confirmLabel)}</button>
            </div>
          </form>
        </div>
      `;

      modalRoot.appendChild(backdrop);
      requestAnimationFrame(() => backdrop.classList.add("visible"));

      const input = backdrop.querySelector(".atlas-modal-input");
      setTimeout(() => {
        input.focus();
        input.select();
      }, 30);

      const close = (value) => {
        document.removeEventListener("keydown", onKey);
        backdrop.classList.remove("visible");
        setTimeout(() => backdrop.remove(), 180);
        resolve(value);
      };

      const onKey = (e) => {
        if (e.key === "Escape") close(null);
      };
      document.addEventListener("keydown", onKey);

      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop || e.target.hasAttribute("data-cancel")) {
          close(null);
        }
      });

      backdrop.querySelector(".atlas-modal-form").addEventListener("submit", (e) => {
        e.preventDefault();
        close(input.value);
      });
    });
  }

  function deleteWithUndo({
    label = "Item será excluído",
    cardEl = null,
    duration = 4500,
    onCommit,
  }) {
    if (cardEl) cardEl.classList.add("is-deleting");
    let cancelled = false;

    const timer = setTimeout(async () => {
      if (cancelled) return;
      try {
        await onCommit();
        toast("Registro excluído.", { type: "success", duration: 2200 });
      } catch (err) {
        if (cardEl) cardEl.classList.remove("is-deleting");
        toast(err.message || "Erro ao excluir.", { type: "danger", duration: 3500 });
      }
    }, duration);

    toast(label, {
      type: "danger",
      duration,
      showProgress: true,
      actionLabel: "Cancelar exclusão",
      onAction: () => {
        cancelled = true;
        clearTimeout(timer);
        if (cardEl) cardEl.classList.remove("is-deleting");
        toast("Exclusão cancelada.", { type: "info", duration: 2000 });
      },
    });
  }

  window.atlasUI = { toast, confirm, prompt, deleteWithUndo };
})();