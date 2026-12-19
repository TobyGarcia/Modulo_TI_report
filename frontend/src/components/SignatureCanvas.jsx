import React, { useRef, useState, useEffect } from 'react';
import { RotateCcw, Check, PenTool } from 'lucide-react';
import Modal, {
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_PANEL,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

export default function SignatureCanvas({
  label = 'Firma',
  onSave,
  initialDataUrl = null,
  savedSignature = null
}) {
  const canvasRef = useRef(null);
  const activeSignature = savedSignature || initialDataUrl;

  const [isOpenModal, setIsOpenModal] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [currentSignature, setCurrentSignature] = useState(activeSignature);

  useEffect(() => {
    setCurrentSignature(savedSignature || initialDataUrl);
  }, [savedSignature, initialDataUrl]);

  useEffect(() => {
    if (!isOpenModal) return;
    setHasDrawn(false);
    const timer = setTimeout(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');

      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width || 450;
      canvas.height = rect.height || 200;

      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111112';

      if (currentSignature) {
        const img = new Image();
        img.onload = () => {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setHasDrawn(true);
        };
        img.src = currentSignature;
      }
    }, 50);

    return () => clearTimeout(timer);
  }, [isOpenModal, currentSignature]);

  const getCoordinates = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top
    };
  };

  const startDrawing = (e) => {
    e.preventDefault();
    setIsDrawing(true);
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e) => {
    if (!isDrawing) return;
    e.preventDefault();
    const ctx = canvasRef.current.getContext('2d');
    const { x, y } = getCoordinates(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawn(true);
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleSaveSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawn) {
      setCurrentSignature(null);
      if (onSave) onSave(null);
      setIsOpenModal(false);
      return;
    }

    const dataUrl = canvas.toDataURL('image/png');
    setCurrentSignature(dataUrl);
    if (onSave) onSave(dataUrl);
    setIsOpenModal(false);
  };

  const handleRemoveSignature = () => {
    setCurrentSignature(null);
    if (onSave) onSave(null);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-stone-700 dark:text-neutral-300">
        <span className="inline-flex items-center gap-1.5">
          <PenTool className="h-3.5 w-3.5 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
          <span>{label}</span>
        </span>
        {currentSignature ? (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsOpenModal(true)}
              className="cursor-pointer text-xs font-medium text-stone-600 transition-colors hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white"
            >
              Modificar
            </button>
            <button
              type="button"
              onClick={handleRemoveSignature}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-red-600 transition-colors hover:text-red-700 dark:text-red-400"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              <span>Borrar</span>
            </button>
          </div>
        ) : null}
      </div>

      {currentSignature ? (
        <button
          type="button"
          onClick={() => setIsOpenModal(true)}
          className="group relative flex w-full cursor-pointer items-center justify-center rounded-md border border-stone-300 bg-white p-2.5 transition-colors hover:border-stone-500 dark:border-neutral-700"
        >
          <img src={currentSignature} alt={label} className="max-h-20 object-contain" />
          <span className="absolute inset-0 flex items-center justify-center rounded-md bg-white/85 text-xs font-semibold text-stone-950 opacity-0 transition-opacity group-hover:opacity-100">
            Clic para editar firma
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setIsOpenModal(true)}
          className="group flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-md border border-dashed border-stone-300 bg-[#FAFAF8] px-4 py-4 text-left transition-colors hover:border-stone-500 hover:bg-stone-50 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:hover:border-[#FEC926]/60 dark:hover:bg-white/[0.04]"
        >
          <PenTool className="h-4 w-4 shrink-0 text-stone-400 transition-colors group-hover:text-stone-900 dark:text-neutral-500 dark:group-hover:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-stone-800 dark:text-neutral-200">
              Capturar firma manuscrita
            </span>
            <span className="block text-[11px] text-stone-500 dark:text-neutral-500">
              Abrir lienzo para dibujar firma
            </span>
          </div>
        </button>
      )}

      {/* Modal Canvas de Captura de Firma */}
      {isOpenModal && (
        <Modal
          isOpen={isOpenModal}
          onClose={() => setIsOpenModal(false)}
          titleId="signature-modal-title"
          overlayClassName="fixed inset-0 z-[85] flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4"
          className={`${MODAL_PANEL} max-w-lg rounded-xl`}
        >
          <ModalHeader
            title={label}
            titleId="signature-modal-title"
            subtitle="Dibuja tu firma con el mouse o dedo dentro del recuadro"
            icon={PenTool}
            onClose={() => setIsOpenModal(false)}
          />

          <div className="p-5">
            <div className="relative overflow-hidden rounded-md border border-dashed border-stone-300 bg-white touch-none dark:border-neutral-600">
              <canvas
                ref={canvasRef}
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
                className="h-48 w-full cursor-crosshair bg-white"
              />
              {!hasDrawn && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center select-none text-xs text-stone-400">
                  <span className="font-medium">Firma aquí</span>
                  <span className="mt-0.5 text-[11px] text-stone-400">Pantalla táctil o mouse</span>
                </div>
              )}
            </div>
          </div>

          <ModalFooter className="justify-between">
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Limpiar</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsOpenModal(false)}
                className={MODAL_BTN_SECONDARY}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveSignature}
                className={MODAL_BTN_PRIMARY}
              >
                <Check className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                <span>Guardar firma</span>
              </button>
            </div>
          </ModalFooter>
        </Modal>
      )}
    </div>
  );
}
