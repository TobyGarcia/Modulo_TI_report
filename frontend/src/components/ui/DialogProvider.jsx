import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import Modal from './Modal';

const DialogContext = createContext(null);

const VARIANT_STYLES = {
  info: {
    icon: Info,
    iconWrap: 'bg-[#FFF9E6] text-[#8A6500] border border-[#FCE48D]',
    confirmBtn: 'bg-black hover:bg-neutral-800 text-white',
    defaultTitle: 'Aviso',
  },
  success: {
    icon: CheckCircle2,
    iconWrap: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    confirmBtn: 'bg-emerald-600 hover:bg-emerald-700 text-white',
    defaultTitle: 'Operación exitosa',
  },
  warning: {
    icon: AlertTriangle,
    iconWrap: 'bg-[#FFF9E6] text-[#8A6500] border border-[#FCE48D]',
    confirmBtn: 'bg-[#FEC926] hover:bg-[#E5B217] text-black',
    defaultTitle: 'Atención',
  },
  danger: {
    icon: AlertTriangle,
    iconWrap: 'bg-red-50 text-red-700 border border-red-200',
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
      overlayClassName="fixed inset-0 z-[80] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 animate-fade-in"
      className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-[#E5E5E2] border-t-[3px] border-t-[#FEC926] p-6 animate-scale-up"
    >
      <button
        type="button"
        onClick={mode === 'confirm' ? onCancel : onConfirm}
        aria-label="Cerrar"
        className="absolute top-4 right-4 p-1.5 rounded-lg text-neutral-400 hover:text-black hover:bg-neutral-100 transition-colors"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="flex items-start gap-3.5 pr-6">
        <div className={`p-2.5 rounded-xl shrink-0 ${style.iconWrap}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="space-y-1.5 min-w-0">
          <h2 className="text-base font-bold text-black">{heading}</h2>
          <p className="text-sm text-neutral-600 whitespace-pre-line break-words leading-relaxed">{message}</p>
        </div>
      </div>

      <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        {mode === 'confirm' && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-white border border-neutral-300 hover:border-black hover:bg-neutral-50 text-black text-sm font-semibold transition-colors"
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
