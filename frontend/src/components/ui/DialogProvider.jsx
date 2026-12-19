import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import Modal, {
  MODAL_BTN_DANGER,
  MODAL_BTN_DARK,
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_PANEL,
  ModalFooter,
  ModalHeader,
} from './Modal';

const DialogContext = createContext(null);

const VARIANT_STYLES = {
  info: {
    icon: Info,
    tone: 'default',
    confirmBtn: MODAL_BTN_DARK,
    defaultTitle: 'Aviso',
  },
  success: {
    icon: CheckCircle2,
    tone: 'default',
    confirmBtn: MODAL_BTN_PRIMARY,
    defaultTitle: 'Operación exitosa',
  },
  warning: {
    icon: AlertTriangle,
    tone: 'default',
    confirmBtn: MODAL_BTN_PRIMARY,
    defaultTitle: 'Atención',
  },
  danger: {
    icon: AlertTriangle,
    tone: 'danger',
    confirmBtn: MODAL_BTN_DANGER,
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
  const heading = title || style.defaultTitle;

  return (
    <Modal
      isOpen={isOpen}
      onClose={mode === 'confirm' ? onCancel : onConfirm}
      titleId="dialog-provider-title"
      overlayClassName="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      className={`${MODAL_PANEL} max-w-md rounded-xl`}
    >
      <ModalHeader
        title={heading}
        titleId="dialog-provider-title"
        icon={style.icon}
        tone={style.tone}
        onClose={mode === 'confirm' ? onCancel : onConfirm}
      />

      <div className="px-5 py-5">
        <p className="whitespace-pre-line break-words text-sm leading-relaxed text-stone-700 dark:text-neutral-300">
          {message}
        </p>
      </div>

      <ModalFooter>
        {mode === 'confirm' && (
          <button type="button" onClick={onCancel} className={MODAL_BTN_SECONDARY}>
            {cancelText}
          </button>
        )}
        <button
          type="button"
          data-autofocus
          onClick={onConfirm}
          className={style.confirmBtn}
        >
          {confirmText}
        </button>
      </ModalFooter>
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
