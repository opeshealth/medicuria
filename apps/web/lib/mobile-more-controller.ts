export function attachMobileMoreDisclosure(
  button: HTMLElement,
  panel: HTMLElement,
  onClose: (restoreFocus: boolean) => void
): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") onClose(true);
  };
  const onPointerDown = (e: Event) => {
    const target = e.target as Node | null;
    if (target && !panel.contains(target) && !button.contains(target)) {
      onClose(false);
    }
  };
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("pointerdown", onPointerDown);
  return () => {
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("pointerdown", onPointerDown);
  };
}
