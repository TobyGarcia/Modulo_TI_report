import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, FileJson, Upload } from 'lucide-react';
import Modal, {
  MODAL_BTN_DARK,
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_PANEL,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

export default function AuditImportModal({ isOpen, onClose, onImportSuccess, token }) {
  const [files, setFiles] = useState([]);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  if (!isOpen) return null;

  const send = async (mode) => {
    if (!files.length) return setError('Selecciona al menos un archivo Inventario.json.');
    if (mode === 'commit' && !confirmed) return setError('Confirma que revisaste la vista previa.');
    setLoading(true);
    setError('');
    const body = new FormData();
    files.forEach(file => body.append('files', file));
    body.append('mode', mode);
    try {
      const response = await fetch('/api/auditorias/importar', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'No se pudieron procesar las auditorías.');
      if (mode === 'preview') {
        setPreview(data);
        setResult(null);
        setConfirmed(false);
      } else {
        setResult(data);
        onImportSuccess?.();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const reset = () => { setFiles([]); setPreview(null); setResult(null); setError(''); setConfirmed(false); };
  const close = () => { reset(); onClose(); };
  const names = { serie: 'Coincidió por serie', uuid: 'Coincidió por UUID', hostname: 'Coincidió por hostname', nuevo: 'Equipo nuevo: quedará por validar', ambiguo: 'Ambiguo: se omitirá para revisión' };

  return (
    <Modal isOpen={isOpen} onClose={close} titleId="audit-import-title" className={`${MODAL_PANEL} max-w-3xl`}>
      <ModalHeader
        title="Importar auditorías ITZ"
        titleId="audit-import-title"
        subtitle="Archivos Inventario.json · Cruce por serie, UUID y hostname"
        icon={FileJson}
        onClose={close}
      />

      {!result ? (
        <>
          <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
            <p className="text-sm leading-relaxed text-stone-600 dark:text-neutral-400">
              Las coincidencias solo completan campos técnicos vacíos; los equipos nuevos quedan con estado “Por validar”.
            </p>

            <label className="block cursor-pointer rounded-md border border-dashed border-stone-300 bg-[#FAFAF8] p-6 text-center transition-colors hover:border-stone-500 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:hover:border-[#FEC926]/60">
              <input
                type="file"
                accept=".json,application/json"
                multiple
                className="hidden"
                onChange={event => { setFiles(Array.from(event.target.files || [])); setPreview(null); setResult(null); setError(''); }}
              />
              <Upload className="mx-auto mb-2 h-7 w-7 text-stone-400 dark:text-neutral-500" strokeWidth={1.5} aria-hidden="true" />
              <span className="block text-sm font-medium text-stone-900 dark:text-white">
                {files.length ? `${files.length} archivo(s) seleccionados` : 'Seleccionar uno o varios archivos JSON'}
              </span>
              {files.length > 0 && (
                <span className="mt-1.5 block font-mono text-xs text-stone-500 dark:text-neutral-400">
                  {files.map(file => file.name).join(', ')}
                </span>
              )}
            </label>

            {preview && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-stone-200 bg-stone-200 text-center sm:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-800">
                  <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                    <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Total</span>
                    <strong className="mt-1 block font-mono text-lg font-semibold tabular-nums text-stone-950 dark:text-white">{preview.total}</strong>
                  </div>
                  <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                    <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Coincidencias</span>
                    <strong className="mt-1 block font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{preview.coincidencias}</strong>
                  </div>
                  <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                    <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Nuevos</span>
                    <strong className="mt-1 block font-mono text-lg font-semibold tabular-nums text-blue-700 dark:text-blue-400">{preview.nuevos}</strong>
                  </div>
                  <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                    <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Ambiguos</span>
                    <strong className="mt-1 block font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">{preview.ambiguos}</strong>
                  </div>
                </div>

                <div className="max-h-64 divide-y divide-stone-100 overflow-y-auto rounded-md border border-stone-200 dark:divide-neutral-800/80 dark:border-neutral-800">
                  {preview.registros.map(row => (
                    <div key={row.hash} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-stone-950 dark:text-white">{row.equipo} · S/N {row.serie}</div>
                        <div className="truncate text-[11px] text-stone-500 dark:text-neutral-400">{row.archivo} · {new Date(row.fecha).toLocaleString('es-MX')}</div>
                      </div>
                      <span className="shrink-0 text-right font-medium text-stone-600 dark:text-neutral-300">{names[row.coincidencia]}</span>
                    </div>
                  ))}
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs text-stone-700 dark:text-neutral-300">
                  <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-stone-300" />
                  <span>Revisé el cruce. Los equipos nuevos se crearán como “Por validar” y las coincidencias ambiguas se omitirán.</span>
                </label>
              </div>
            )}

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <ModalFooter>
            <button type="button" onClick={close} className={MODAL_BTN_SECONDARY}>Cancelar</button>
            {!preview ? (
              <button type="button" onClick={() => send('preview')} disabled={loading || !files.length} className={MODAL_BTN_DARK}>
                {loading ? 'Analizando…' : 'Ver vista previa'}
              </button>
            ) : (
              <button type="button" onClick={() => send('commit')} disabled={loading || !confirmed} className={MODAL_BTN_PRIMARY}>
                {loading ? 'Importando…' : 'Confirmar importación'}
              </button>
            )}
          </ModalFooter>
        </>
      ) : (
        <>
          <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
            <div className="text-center space-y-1.5">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" strokeWidth={1.5} aria-hidden="true" />
              <h3 className="text-base font-semibold text-stone-950 dark:text-white">Auditorías procesadas</h3>
              <p className="text-xs text-stone-500 dark:text-neutral-400">
                Nuevos: <strong className="font-mono text-stone-900 dark:text-white">{result.resultados.filter(row => row.resultado === 'nuevo').length}</strong> · Enriquecidos: <strong className="font-mono text-stone-900 dark:text-white">{result.resultados.filter(row => row.resultado === 'enriquecido').length}</strong> · Duplicados: <strong className="font-mono text-stone-900 dark:text-white">{result.resultados.filter(row => row.resultado === 'duplicado').length}</strong> · Ambiguos: <strong className="font-mono text-stone-900 dark:text-white">{result.resultados.filter(row => row.resultado === 'ambiguo').length}</strong>
              </p>
            </div>
            <div className="max-h-64 divide-y divide-stone-100 overflow-y-auto rounded-md border border-stone-200 dark:divide-neutral-800/80 dark:border-neutral-800">
              {result.resultados.map(row => (
                <div key={row.archivo} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <span className="font-medium text-stone-900 dark:text-white">{row.equipo}</span>
                  <span className="capitalize text-stone-500 dark:text-neutral-400">{row.resultado}</span>
                </div>
              ))}
            </div>
          </div>
          <ModalFooter>
            <button type="button" onClick={reset} className={MODAL_BTN_SECONDARY}>Cargar otro lote</button>
            <button type="button" onClick={close} className={MODAL_BTN_PRIMARY}>Listo</button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
