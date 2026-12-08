/**
 * Fallback for browsers without native <dialog closedby="any"> support (e.g. Safari).
 * Matches Modern Web Guidance light-dismiss-a-dialog pattern.
 */
export function attachDialogLightDismiss(dialog: HTMLDialogElement | null): () => void {
  if (!dialog || typeof HTMLDialogElement === 'undefined') {
    return () => {};
  }
  if ('closedBy' in HTMLDialogElement.prototype) {
    return () => {};
  }

  const onClick = (event: MouseEvent) => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const insideContent =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (!insideContent) {
      dialog.close();
    }
  };

  dialog.addEventListener('click', onClick);
  return () => dialog.removeEventListener('click', onClick);
}
