export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, text?: string, cls?: string
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

export function qs<T extends HTMLElement>(root: ParentNode, sel: string): T {
  const node = root.querySelector<T>(sel);
  if (!node) throw new Error(`Missing element: ${sel}`);
  return node;
}

export function clear(node: Element): void { node.replaceChildren(); }

export function showError(container: Element, error: unknown): void {
  clear(container);
  const msg = friendlyError(error);
  const dataMissing = /snapshot data is not installed|data_missing|refresh_catalog\.py/i.test(msg);
  const wrap = el("div", undefined, dataMissing ? "error-box info-box" : "error-box");
  wrap.setAttribute("role", "alert");
  wrap.append(el("strong", dataMissing ? "Catalogue data not available" : "Something went wrong"));
  wrap.append(el("p", msg));
  container.append(wrap);
}

function friendlyError(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    const msg = String((error as { message?: unknown }).message || "").trim();
    if (msg) {
      // keep our own friendly messages; map obvious technical ones
      if (/Expected application\/json/i.test(msg)) return "The app could not send the screening request in the expected format. Please refresh the page and try again.";
      if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return "Could not connect to the ExoHabitAI-Vision server. Please check that the server is running and try again.";
      return msg;
    }
  }
  return "Something went wrong while loading this information. Please try again.";
}
