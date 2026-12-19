import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(', ');

// Stack of open modal IDs so Escape only closes the topmost modal.
const openModalStack = [];

/**
 * Reusable accessible dialog modal with focus trap, Escape handling,
 * backdrop dismissal, and focus restoration.
 */
export default function Modal({
  isOpen = true,
  onClose,
  title,
  titleId,
  ariaLabel,
  children,
  className = 'w-full max-w-lg bg-white dark:bg-neutral-900 dark:text-neutral-100 rounded-2xl border border-[#E5E5E2] dark:border-neutral-800 shadow-2xl overflow-hidden',
  overlayClassName = 'fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 overflow-y-auto animate-fade-in',
  closeOnBackdrop = true,
  closeOnEscape = true,
  showCloseButton = false,
  closeButtonClassName = 'p-1.5 rounded-lg text-neutral-400 hover:text-black hover:bg-neutral-100 dark:hover:text-neutral-200 dark:hover:bg-neutral-800 transition-colors',
}) {
  const generatedTitleId = useId();
  const modalId = useId();
  const panelRef = useRef(null);
  const previousFocusRef = useRef(null);
  const mouseDownOnBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const resolvedTitleId = titleId || (title ? generatedTitleId : undefined);

  useEffect(() => {
    if (!isOpen) return undefined;

    previousFocusRef.current = document.activeElement;
    openModalStack.push(modalId);

    const focusTimer = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (panel.contains(document.activeElement)) return;
      const autoFocusEl = panel.querySelector('[autofocus], [data-autofocus]');
      const focusables = panel.querySelectorAll(FOCUSABLE_SELECTOR);
      const target = autoFocusEl || focusables[0] || panel;
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    });

    const handleKeyDown = (event) => {
      const isTopModal = openModalStack[openModalStack.length - 1] === modalId;
      if (!isTopModal) return;

      if (event.key === 'Escape' && closeOnEscape) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }

      if (event.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = Array.from(panel.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        );
        if (focusables.length === 0) {
          event.preventDefault();
          panel.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey) {
          if (document.activeElement === first || !panel.contains(document.activeElement)) {
            event.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(focusTimer);
      document.removeEventListener('keydown', handleKeyDown, true);
      const idx = openModalStack.lastIndexOf(modalId);
      if (idx !== -1) openModalStack.splice(idx, 1);

      const previous = previousFocusRef.current;
      if (previous && document.contains(previous) && typeof previous.focus === 'function') {
        window.requestAnimationFrame(() => {
          previous.focus();
        });
      }
    };
  }, [isOpen, modalId, closeOnEscape]);

  if (!isOpen) return null;

  const handleBackdropMouseDown = (event) => {
    mouseDownOnBackdropRef.current = event.target === event.currentTarget;
  };

  const handleBackdropClick = (event) => {
    const startedOnBackdrop = mouseDownOnBackdropRef.current;
    mouseDownOnBackdropRef.current = false;
    if (closeOnBackdrop && startedOnBackdrop && event.target === event.currentTarget) {
      onClose?.();
    }
  };

  const modalContent = (
    <div
      data-modal-overlay=""
      className={overlayClassName}
      onMouseDown={handleBackdropMouseDown}
      onClick={handleBackdropClick}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={resolvedTitleId}
        aria-label={!resolvedTitleId ? ariaLabel : undefined}
        tabIndex={-1}
        className={`relative outline-none ${className}`}
      >
        {(title || showCloseButton) && (
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
            {title ? (
              <h2 id={resolvedTitleId} className="text-base font-bold text-slate-900">
                {title}
              </h2>
            ) : (
              <span />
            )}
            {showCloseButton && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className={closeButtonClassName}
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
