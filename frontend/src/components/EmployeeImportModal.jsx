import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Mail,
  RefreshCw,
  Upload,
  UserPlus,
} from 'lucide-react';
import Modal, {
  MODAL_BTN_DARK,
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_PANEL,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

const ACTION_TONES = {
  crear: { label: 'Nuevo', className: 'text-blue-700 dark:text-blue-400' },
  actualizar_correo: { label: 'Actualiza correo', className: 'text-[#855C00] dark:text-[#FEC926]' },
  sin_cambios: { label: 'Sin cambios', className: 'text-emerald-700 dark:text-emerald-400' },
  duplicado_csv: { label: 'Duplicado CSV', className: 'text-stone-500 dark:text-neutral-400' },
  conflicto_correo: { label: 'Conflicto correo', className: 'text-red-700 dark:text-red-400' },
  ambiguo: { label: 'Ambiguo', className: 'text-orange-700 dark:text-orange-400' },
  invalido: { label: 'Inválido', className: 'text-red-700 dark:text-red-400' },
  sin_registro_local: { label: 'Sin registro local', className: 'text-stone-500 dark:text-neutral-400' },
  cuentas_multiples: { label: 'Múltiples cuentas', className: 'text-orange-700 dark:text-orange-400' },
  correo_duplicado_en_directorio: { label: 'Correo duplicado', className: 'text-red-700 dark:text-red-400' },
  conflicto_identidad: { label: 'Conflicto identidad', className: 'text-red-700 dark:text-red-400' },
};

export default function EmployeeImportModal({ isOpen, onClose, onImportSuccess, token }) {
  const [file, setFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef(null);

  if (!isOpen) return null;

  const reset = () => {
    setFile(null);
    setIsDragging(false);
    setPreview(null);
    setResult(null);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const selectFile = (candidate) => {
    if (!candidate) return;
    if (!candidate.name.toLowerCase().endsWith('.csv')) {
      setError('Solo se permiten archivos con extensión .csv.');
      return;
    }
    setFile(candidate);
    setPreview(null);
    setResult(null);
    setError('');
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const dropped = event.dataTransfer?.files?.[0];
    if (dropped) selectFile(dropped);
  };

  const sendImport = async (mode) => {
    if (!file) {
      setError('Arrastra o selecciona un archivo CSV.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('mode', mode);
      const res = await fetch('/api/empleados/import-csv', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No fue posible procesar el archivo CSV.');

      if (mode === 'preview') {
        setPreview(data);
        setResult(null);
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

  const canCommit = preview && (preview.creados > 0 || preview.actualizados > 0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      titleId="employee-import-title"
      className={`${MODAL_PANEL} max-w-3xl`}
    >
      <ModalHeader
        title="Importar personal y correos (CSV)"
        titleId="employee-import-title"
        subtitle="Evita duplicados y actualiza correos corporativos"
        icon={FileSpreadsheet}
        onClose={handleClose}
      />

      {!result ? (
        <>
          <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
            <p className="text-sm leading-relaxed text-stone-600 dark:text-neutral-400">
              Carga un archivo <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-xs dark:bg-neutral-800">.csv</code> con columnas{' '}
              <strong className="font-semibold text-stone-900 dark:text-white">Nombre</strong> y{' '}
              <strong className="font-semibold text-stone-900 dark:text-white">Correo / Email</strong>. Si la persona ya existe (por No. Empleado o nombre), solo se actualizará su correo y se evitarán duplicados.
            </p>

            <div
              onDragEnter={handleDragOver}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`cursor-pointer rounded-md border border-dashed p-6 text-center transition-colors ${
                isDragging
                  ? 'border-[#FEC926] bg-[#FAF7EA] dark:bg-[#FEC926]/10'
                  : 'border-stone-300 bg-[#FAFAF8] hover:border-stone-500 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:hover:border-[#FEC926]/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => selectFile(e.target.files?.[0])}
              />
              <Upload className="mx-auto mb-2 h-7 w-7 text-stone-400 dark:text-neutral-500" strokeWidth={1.5} aria-hidden="true" />
              {file ? (
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-stone-950 dark:text-white">{file.name}</p>
                  <p className="text-xs text-stone-500 dark:text-neutral-400">
                    {(file.size / 1024).toFixed(1)} KB · Haz clic o arrastra otro archivo para reemplazar
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-medium text-stone-900 dark:text-white">
                    Arrastra tu archivo CSV aquí o haz clic para seleccionarlo
                  </p>
                  <p className="text-xs text-stone-500 dark:text-neutral-400">
                    Columnas opcionales: No. Empleado, Base, Área, Empresa, Puesto
                  </p>
                </div>
              )}
            </div>

            {preview && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-stone-200 bg-stone-200 text-center sm:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-800">
                  <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                    <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Nuevos</span>
                    <strong className="mt-1 block font-mono text-lg font-semibold tabular-nums text-blue-700 dark:text-blue-400">{preview.creados}</strong>
                  </div>
                  <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                    <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Actualizan correo</span>
                    <strong className="mt-1 block font-mono text-lg font-semibold tabular-nums text-[#855C00] dark:text-[#FEC926]">{preview.actualizados}</strong>
                  </div>
                  <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                    <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Sin cambios</span>
                    <strong className="mt-1 block font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{preview.sin_cambios}</strong>
                  </div>
                  <div className="bg-[#FAFAF8] p-3 dark:bg-[#111113]">
                    <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Omitidos</span>
                    <strong className="mt-1 block font-mono text-lg font-semibold tabular-nums text-stone-600 dark:text-neutral-300">{preview.omitidos}</strong>
                  </div>
                </div>

                <div className="max-h-64 divide-y divide-stone-100 overflow-y-auto rounded-md border border-stone-200 dark:divide-neutral-800/80 dark:border-neutral-800">
                  {preview.registros.map((row) => {
                    const tone = ACTION_TONES[row.accion] || ACTION_TONES.invalido;
                    return (
                      <div
                        key={`${row.linea}-${row.nombre}-${row.email}`}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-stone-950 dark:text-white">
                            Fila {row.linea}: {row.nombre}
                            {row.no_empleado ? ` · ID ${row.no_empleado}` : ''}
                          </div>
                          <div className="mt-0.5 truncate text-stone-500 dark:text-neutral-400">{row.detalle}</div>
                        </div>
                        <span className={`shrink-0 text-xs font-medium ${tone.className}`}>
                          {tone.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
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
            <button type="button" onClick={handleClose} className={MODAL_BTN_SECONDARY}>
              Cancelar
            </button>
            {!preview ? (
              <button type="button" onClick={() => sendImport('preview')} disabled={loading || !file} className={MODAL_BTN_DARK}>
                {loading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                <span>{loading ? 'Analizando…' : 'Analizar CSV'}</span>
              </button>
            ) : (
              <button type="button" onClick={() => sendImport('commit')} disabled={loading || !canCommit} className={MODAL_BTN_PRIMARY}>
                {loading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <UserPlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                <span>{loading ? 'Aplicando…' : 'Confirmar cambios'}</span>
              </button>
            )}
          </ModalFooter>
        </>
      ) : (
        <>
          <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
            <div className="space-y-1.5 py-2 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" strokeWidth={1.5} aria-hidden="true" />
              <h3 className="text-base font-semibold text-stone-950 dark:text-white">Importación completada</h3>
              <p className="text-xs text-stone-500 dark:text-neutral-400">
                Nuevos: <strong className="font-mono text-stone-900 dark:text-white">{result.creados}</strong> · Correos actualizados:{' '}
                <strong className="font-mono text-stone-900 dark:text-white">{result.actualizados}</strong> · Sin cambios:{' '}
                <strong className="font-mono text-stone-900 dark:text-white">{result.sin_cambios}</strong> · Omitidos:{' '}
                <strong className="font-mono text-stone-900 dark:text-white">{result.omitidos}</strong>
                {(result.duplicados_eliminados > 0 || result.empresas_duplicadas_eliminadas > 0) && (
                  <>
                    {' '}· Duplicados fusionados:{' '}
                    <strong className="font-mono text-stone-900 dark:text-white">{result.duplicados_eliminados || 0}</strong> · Empresas 3 letras eliminadas:{' '}
                    <strong className="font-mono text-stone-900 dark:text-white">{result.empresas_duplicadas_eliminadas || 0}</strong>
                  </>
                )}
              </p>
            </div>

            <div className="max-h-60 divide-y divide-stone-100 overflow-y-auto rounded-md border border-stone-200 dark:divide-neutral-800/80 dark:border-neutral-800">
              {result.registros?.map((row) => {
                const tone = ACTION_TONES[row.accion] || ACTION_TONES.invalido;
                return (
                  <div key={`${row.linea}-${row.nombre}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                    <span className="truncate font-medium text-stone-900 dark:text-neutral-200">
                      {row.nombre} <span className="text-stone-400">· {row.detalle}</span>
                    </span>
                    <span className={`shrink-0 font-medium ${tone.className}`}>
                      {tone.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <ModalFooter>
            <button type="button" onClick={reset} className={MODAL_BTN_SECONDARY}>
              Cargar otro archivo
            </button>
            <button type="button" onClick={handleClose} className={MODAL_BTN_PRIMARY}>
              Listo
            </button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
