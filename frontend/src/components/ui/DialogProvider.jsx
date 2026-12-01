import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import Modal from './Modal';

const DialogContext = createContext(null);

const VARIANT_STYLES = {
  info: {
    icon: Info,
    iconWrap: 'bg-blue-100 text-blue-700',
    confirmBtn: 'bg-blue-600 hover:bg-blue-700 text-white',
    defaultTitle: 'Aviso',
  },
  success: {
    icon: CheckCircle2,
    iconWrap: 'bg-emerald-100 text-emerald-700',
    confirmBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    defaultTitle: 'Operación exitosa',
  },
  warning: {
    icon: AlertTriangle,
    iconWrap: 'bg-amber-100 text-amber-700',
    confirmBtn: 'bg-amber-600 hover:bg-amber-700 text-white',
    defaultTitle: 'Atención',
  },
  danger: {
    icon: AlertTriangle,
    iconWrap: 'bg-red-100 text-red-700',
    confirmBtn: 'bg-red-600 hover:bg-red-700 text-white',
    defaultTitle: 'Confirmar acción',
  },
};

/**
 * Accessible replacement for native window.alert and window.confirm dialogs.
 */
export function AlertConfirmModal({
  isOpen,
  mode = 'alert',
  title,
  message,
  variant = mode === 'confirm' ? 'danger' : 'info',
  confirmText = mode === 'confirm' ? 'Confirmar' : 'Aceptar',
  cancelText = 'Cancelar',
  onConfirm,
  onCancel,
}) {
  const style = VARIANT_STYLES[variant] || VARIANT_STYLES.info;
  const Icon = style.icon;
  const heading = title || style.defaultTitle;

  return (
    <Modal
      isOpen={isOpen}
      onClose={mode === 'confirm' ? onCancel : onConfirm}
      ariaLabel={heading}
      overlayClassName="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in"
      className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 animate-scale-up"
    >
      <button
        type="button"
        onClick={mode === 'confirm' ? onCancel : onConfirm}
        aria-label="Cerrar"
        className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="flex items-start gap-3.5 pr-6">
        <div className={`p-2.5 rounded-xl shrink-0 ${style.iconWrap}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="space-y-1.5 min-w-0">
          <h2 className="text-base font-bold text-slate-900">{heading}</h2>
          <p className="text-sm text-slate-600 whitespace-pre-line break-words">{message}</p>
        </div>
      </div>

      <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        {mode === 'confirm' && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-colors"
          >
            {cancelText}
          </button>
        )}
        <button
          type="button"
          data-autofocus
          onClick={onConfirm}
          className={`px-4 py-2 rounded-xl text-sm font-bold shadow-sm transition-colors ${style.confirmBtn}`}
        >
          {confirmText}
        </button>
      </div>
    </Modal>
  );
}

/**
 * Provides imperative `alert()` and `confirm()` helpers backed by AlertConfirmModal.
 */
export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolverRef = useRef(null);

  const closeWith = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    resolve?.(result);
  }, []);

  const showAlert = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      resolverRef.current = () => resolve();
      setDialog({
        mode: 'alert',
        message: String(message ?? ''),
        ...options,
      });
    });
  }, []);

  const showConfirm = useCallback((message, options = {}) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        mode: 'confirm',
        message: String(message ?? ''),
        ...options,
      });
    });
  }, []);

  return (
    <DialogContext.Provider value={{ alert: showAlert, confirm: showConfirm }}>
      {children}
      <AlertConfirmModal
        isOpen={Boolean(dialog)}
        mode={dialog?.mode}
        title={dialog?.title}
        message={dialog?.message}
        variant={dialog?.variant}
        confirmText={dialog?.confirmText}
        cancelText={dialog?.cancelText}
        onConfirm={() => closeWith(true)}
        onCancel={() => closeWith(false)}
      />
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    return {
      alert: (msg) => {
        window.alert(msg);
        return Promise.resolve();
      },
      confirm: (msg) => Promise.resolve(window.confirm(msg)),
    };
  }
  return ctx;
}

export const useModalDialog = useDialog;
