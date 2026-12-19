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

export const MODAL_OVERLAY =
  'fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm sm:p-4 overflow-y-auto';

export const MODAL_PANEL =
  'w-full overflow-hidden flex flex-col bg-white dark:bg-[#141416] text-stone-900 dark:text-neutral-100 rounded-t-xl sm:rounded-xl border border-stone-200 dark:border-neutral-800 shadow-[0_24px_64px_-20px_rgba(0,0,0,0.45)] max-h-[92dvh]';

export const MODAL_FIELD =
  'w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-950 outline-none transition-colors placeholder:text-stone-400 focus:border-stone-950 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#FEC926] dark:disabled:bg-neutral-900 dark:disabled:text-neutral-500';

export const MODAL_LABEL = 'block text-xs font-medium text-stone-700 dark:text-neutral-300 mb-1.5';

export const MODAL_SECTION_TITLE = 'text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400';

export const MODAL_BTN_SECONDARY =
  'client-action inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-md border border-stone-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]';

export const MODAL_BTN_PRIMARY =
  'client-action inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#FEC926] px-4 py-2 text-xs sm:text-sm font-semibold text-neutral-950 transition-colors hover:bg-[#eab515] disabled:cursor-not-allowed disabled:opacity-50';

export const MODAL_BTN_DARK =
  'client-action inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-md bg-[#111112] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#FEC926] dark:text-neutral-950 dark:hover:bg-[#eab515]';

export const MODAL_BTN_DANGER =
  'client-action inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50';

export function ModalHeader({
  title,
  titleId,
  subtitle,
  subtitleMono = false,
  icon: Icon,
  tone = 'default', // 'default' | 'danger'
  onClose,
}) {
  const accentBar = tone === 'danger' ? 'bg-red-500' : 'bg-[#FEC926]';
  const iconColor = tone === 'danger' ? 'text-red-400' : 'text-[#FEC926]';

  return (
    <div className="shrink-0">
      <div className={`h-[2.5px] w-full ${accentBar}`} aria-hidden="true" />
      <div
        style={{ colorScheme: 'dark' }}
        className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#111112] px-5 py-3.5 text-white"
      >
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <Icon className={`h-5 w-5 shrink-0 ${iconColor}`} strokeWidth={1.75} aria-hidden="true" />
          )}
          <div className="min-w-0">
            <h2 id={titleId} className="truncate text-[15px] font-semibold tracking-tight text-white">
              {title}
            </h2>
            {subtitle && (
              <p className={`truncate text-xs text-neutral-400 ${subtitleMono ? 'font-mono' : ''}`}>
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export function ModalFooter({ children, className = '' }) {
  return (
    <div
      className={`flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-stone-200 bg-[#FAFAF8] px-5 py-3.5 dark:border-neutral-800 dark:bg-[#111113] ${className}`}
    >
      {children}
    </div>
  );
}

/**
 * Reusable accessible dialog modal with focus trap, Escape handling,
 * backdrop dismissal, portal mounting, and focus restoration.
 */
export default function Modal({
  isOpen = true,
  onClose,
  title,
  subtitle,
  subtitleMono = false,
  icon,
  tone = 'default',
  titleId,
  ariaLabel,
  children,
  className = `${MODAL_PANEL} max-w-lg`,
  overlayClassName = MODAL_OVERLAY,
  closeOnBackdrop = true,
  closeOnEscape = true,
  showCloseButton = false,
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
          <ModalHeader
            title={title}
            titleId={resolvedTitleId}
            subtitle={subtitle}
            subtitleMono={subtitleMono}
            icon={icon}
            tone={tone}
            onClose={showCloseButton ? onClose : undefined}
          />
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
