import { useEffect, useRef } from 'react';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour for a modal dialog while active: Escape closes it, Tab stays
 * inside the topmost [role=dialog], and focus returns to the opener on close.
 */
export function useDialogKeys(active: boolean, onClose: () => void) {
  // Parents pass a fresh arrow each render; read it through a ref so the effect
  // runs only on open/close and never steals focus while the user types.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!active) return;
    const opener = document.activeElement as HTMLElement | null;
    const top = () => {
      const all = document.querySelectorAll<HTMLElement>('[role="dialog"]');
      return all[all.length - 1] ?? null;
    };
    const items = () =>
      [...(top()?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.offsetParent !== null);
    // Start inside the dialog unless something in it already has focus (e.g. autoFocus).
    requestAnimationFrame(() => {
      const d = top();
      if (!d) return;
      // Name the dialog after its heading unless it already has a working name.
      const named = d.getAttribute('aria-label') || document.getElementById(d.getAttribute('aria-labelledby') ?? '');
      const h = d.querySelector<HTMLElement>('h1, h2, h3');
      if (!named && h) {
        h.id ||= `dlg-title-${Math.random().toString(36).slice(2, 8)}`;
        d.setAttribute('aria-labelledby', h.id);
      }
      if (!d.contains(document.activeElement)) items()[0]?.focus();
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab') return;
      const f = items();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      const inside = top()?.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, [active]);
}
