export function containDialogFocus(dialog: HTMLElement | null): () => void {
  if (!dialog) return () => {};
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const focusables = Array.from(
      dialog.querySelectorAll<HTMLElement>(
        'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
      )
    );
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  dialog.addEventListener("keydown", onKeyDown);
  return () => dialog.removeEventListener("keydown", onKeyDown);
}

export function focusDialogCancel(dialog: HTMLElement | null): void {
  if (!dialog) return;
  const btn =
    dialog.querySelector<HTMLElement>("[data-dialog-cancel],button[type='button']") ||
    dialog.querySelector<HTMLElement>("button");
  btn?.focus();
}
