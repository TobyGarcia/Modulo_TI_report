import React, { useState } from 'react';
import { Upload, FileSpreadsheet, CheckCircle2, AlertCircle, ShieldCheck, Loader2 } from 'lucide-react';
import Modal, {
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_PANEL,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

export default function ExcelImportModal({ isOpen, onClose, onImportSuccess, token }) {
  const [file, setFile] = useState(null);
  const [modoDuplicados, setModoDuplicados] = useState('omitir');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setError(null);
      setResult(null);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      setError('Por favor selecciona un archivo Excel o CSV (.xlsx, .xls, .csv)');
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append('file', file);
    formData.append('modoDuplicados', modoDuplicados);

    try {
      const response = await fetch('/api/equipos/import', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`
        },
        body: formData,
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Error al importar archivo');
      }

      setResult(data);
      if (onImportSuccess) {
        onImportSuccess();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setFile(null);
    setResult(null);
    setError(null);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="excel-import-modal-title"
      className={`${MODAL_PANEL} max-w-lg`}
    >
      <ModalHeader
        title="Importar equipos desde Excel"
        titleId="excel-import-modal-title"
        subtitle="Soporta formatos .xlsx, .xls y .csv"
        icon={FileSpreadsheet}
        onClose={onClose}
      />

      {!result ? (
        <>
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            <p className="text-sm leading-relaxed text-stone-600 dark:text-neutral-400">
              Selecciona tu archivo para cargar equipos. Se validan seriales, MAC y hostnames antes de guardar.
            </p>

            <div className="relative cursor-pointer rounded-md border border-dashed border-stone-300 bg-[#FAFAF8] p-7 text-center transition-colors hover:border-stone-500 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:hover:border-[#FEC926]/60">
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileChange}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              <Upload className="mx-auto mb-2.5 h-7 w-7 text-stone-400 dark:text-neutral-500" strokeWidth={1.5} aria-hidden="true" />
              <p className="text-sm font-medium text-stone-900 dark:text-white">
                {file ? file.name : 'Haz clic o arrastra tu archivo Excel o CSV aquí'}
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-neutral-400">.xlsx, .xls o .csv</p>
            </div>

            <div className="space-y-2.5 border-t border-stone-200 pt-4 text-xs dark:border-neutral-800">
              <div className="inline-flex items-center gap-1.5 font-semibold text-stone-900 dark:text-white">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                <span>Escudo anti-duplicados</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-stone-700 dark:text-neutral-300">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="modoDuplicados"
                    value="omitir"
                    disabled={loading}
                    checked={modoDuplicados === 'omitir'}
                    onChange={() => setModoDuplicados('omitir')}
                  />
                  <span>Omitir duplicados (solo nuevos)</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="modoDuplicados"
                    value="actualizar"
                    disabled={loading}
                    checked={modoDuplicados === 'actualizar'}
                    onChange={() => setModoDuplicados('actualizar')}
                  />
                  <span>Actualizar existentes</span>
                </label>
              </div>
            </div>

            {loading && (
              <div className="flex items-center gap-3 border-t border-stone-200 pt-4 text-xs text-stone-600 dark:border-neutral-800 dark:text-neutral-400">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#FEC926]" aria-hidden="true" />
                <span>
                  {modoDuplicados === 'actualizar'
                    ? 'Actualizando inventario sin duplicar registros…'
                    : 'Validando archivo y bloqueando duplicados…'}
                </span>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <ModalFooter>
            <button type="button" onClick={onClose} disabled={loading} className={MODAL_BTN_SECONDARY}>
              Cancelar
            </button>
            <button type="button" onClick={handleUpload} disabled={loading || !file} className={MODAL_BTN_PRIMARY}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Procesando…</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Cargar e importar</span>
                </>
              )}
            </button>
          </ModalFooter>
        </>
      ) : (
        <>
          <div className="flex-1 space-y-5 overflow-y-auto p-5">
            <div className="text-center space-y-1.5">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" strokeWidth={1.5} aria-hidden="true" />
              <h3 className="text-base font-semibold text-stone-950 dark:text-white">{result.message}</h3>
            </div>

            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-stone-200 bg-stone-200 text-center sm:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-800">
              <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Leídos</span>
                <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-stone-950 dark:text-white">{result.totalProcesados}</span>
              </div>
              <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Nuevos</span>
                <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{result.insertados}</span>
              </div>
              <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Omitidos</span>
                <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-red-700 dark:text-red-400">{result.omitidosDuplicados ?? 0}</span>
              </div>
              <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Actualizados</span>
                <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-stone-950 dark:text-white">{result.actualizados}</span>
              </div>
            </div>

            {result.clasificacion && (
              <div className="grid grid-cols-2 gap-4 border-y border-stone-200 py-3 text-xs dark:border-neutral-800">
                <div>
                  <span className="block text-stone-500 dark:text-neutral-400">Cómputo</span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-white">{result.clasificacion.computo ?? 0}</span>
                </div>
                <div>
                  <span className="block text-stone-500 dark:text-neutral-400">Misceláneos</span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-white">{result.clasificacion.miscelaneos ?? 0}</span>
                </div>
              </div>
            )}

            {Array.isArray(result.duplicadosDetalle) && result.duplicadosDetalle.length > 0 && (
              <div className="max-h-40 divide-y divide-stone-100 overflow-y-auto border-t border-stone-200 pt-3 text-xs dark:divide-neutral-800/80 dark:border-neutral-800">
                <p className="pb-2 font-semibold text-stone-800 dark:text-neutral-200">
                  Registros omitidos ({result.omitidosDuplicados})
                </p>
                {result.duplicadosDetalle.map((dup, index) => (
                  <div key={`${dup.fila}-${index}`} className="py-1.5 text-stone-600 dark:text-neutral-400">
                    <span className="font-mono font-semibold text-stone-900 dark:text-white">Fila {dup.fila}:</span> {dup.motivo}
                  </div>
                ))}
              </div>
            )}
          </div>

          <ModalFooter>
            <button type="button" onClick={handleReset} className={MODAL_BTN_SECONDARY}>
              Subir otro archivo
            </button>
            <button type="button" onClick={onClose} className={MODAL_BTN_PRIMARY}>
              Finalizar
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
