import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Mail,
  RefreshCw,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import Modal from './ui/Modal';

const ACTION_BADGES = {
  crear: {
    label: 'Nuevo',
    className: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  },
  actualizar_correo: {
    label: 'Actualiza correo',
    className: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
  sin_cambios: {
    label: 'Sin cambios',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
  duplicado_csv: {
    label: 'Duplicado CSV',
    className: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700',
  },
  conflicto_correo: {
    label: 'Conflicto correo',
    className: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800',
  },
  ambiguo: {
    label: 'Ambiguo',
    className: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800',
  },
  invalido: {
    label: 'Inválido',
    className: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800',
  },
  sin_registro_local: {
    label: 'Sin registro local',
    className: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700',
  },
  cuentas_multiples: {
    label: 'Múltiples cuentas',
    className: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800',
  },
  correo_duplicado_en_directorio: {
    label: 'Correo duplicado',
    className: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800',
  },
  conflicto_identidad: {
    label: 'Conflicto identidad',
    className: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800',
  },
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
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      className="bg-white dark:bg-neutral-900 text-gray-900 dark:text-neutral-100 border border-gray-200 dark:border-neutral-800 rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden"
    >
      <div className="flex justify-between items-center bg-black px-6 py-4 text-white border-b border-amber-900/40">
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="w-5 h-5 text-[#e6b520]" />
          <h2 id="employee-import-title" className="text-base sm:text-lg font-bold">
            Importar Personal y Actualizar Correos (CSV)
          </h2>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar"
          className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-neutral-800 transition"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
        {!result ? (
          <>
            <p className="text-sm text-gray-600 dark:text-neutral-400">
              Arrastra un archivo <code className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-neutral-800 text-xs font-mono">.csv</code> con columnas{' '}
              <strong className="text-gray-800 dark:text-neutral-200">Nombre / Usuario</strong> y{' '}
              <strong className="text-gray-800 dark:text-neutral-200">Correo / Correo institucional / Email</strong>. Si la persona ya existe (por No. Empleado o nombre),{' '}
              <span className="font-semibold text-amber-700 dark:text-amber-400">se evitarán duplicados y solo se actualizará su correo</span>.
            </p>

            {/* Zona Drag & Drop */}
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
              className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-[#e6b520] bg-amber-50/70 dark:bg-amber-950/30 scale-[1.01]'
                  : 'border-gray-300 dark:border-neutral-700 hover:border-[#c68a1d] dark:hover:border-[#e6b520] bg-gray-50/50 dark:bg-neutral-950/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => selectFile(e.target.files?.[0])}
              />
              <Upload
                className={`w-10 h-10 mx-auto mb-2 transition-colors ${
                  isDragging ? 'text-[#c68a1d] dark:text-[#e6b520]' : 'text-amber-700 dark:text-[#e6b520]'
                }`}
              />
              {file ? (
                <div className="space-y-1">
                  <p className="text-sm font-bold text-gray-900 dark:text-neutral-100">{file.name}</p>
                  <p className="text-xs text-gray-500 dark:text-neutral-400">
                    {(file.size / 1024).toFixed(1)} KB · Haz clic o arrastra otro archivo para reemplazar
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-gray-800 dark:text-neutral-200">
                    Arrastra tu archivo CSV aquí o haz clic para seleccionarlo
                  </p>
                  <p className="text-xs text-gray-500 dark:text-neutral-400">
                    Columnas opcionales: Número de empleado, Base, Área, Empresa, Puesto
                  </p>
                </div>
              )}
            </div>

            {preview && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 p-3">
                    <strong className="block text-xl text-blue-700 dark:text-blue-300">{preview.creados}</strong>
                    <span className="text-blue-800 dark:text-blue-200 font-medium">Nuevos</span>
                  </div>
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3">
                    <strong className="block text-xl text-amber-800 dark:text-amber-300">{preview.actualizados}</strong>
                    <span className="text-amber-900 dark:text-amber-200 font-medium">Actualizan correo</span>
                  </div>
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3">
                    <strong className="block text-xl text-emerald-700 dark:text-emerald-300">{preview.sin_cambios}</strong>
                    <span className="text-emerald-800 dark:text-emerald-200 font-medium">Sin cambios</span>
                  </div>
                  <div className="rounded-xl bg-gray-100 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 p-3">
                    <strong className="block text-xl text-gray-700 dark:text-neutral-200">{preview.omitidos}</strong>
                    <span className="text-gray-600 dark:text-neutral-400 font-medium">Omitidos</span>
                  </div>
                </div>

                <div className="border border-gray-200 dark:border-neutral-800 rounded-xl divide-y divide-gray-200 dark:divide-neutral-800 max-h-64 overflow-y-auto">
                  {preview.registros.map((row) => {
                    const badge = ACTION_BADGES[row.accion] || ACTION_BADGES.invalido;
                    return (
                      <div
                        key={`${row.linea}-${row.nombre}-${row.email}`}
                        className="p-3 text-xs flex items-center justify-between gap-3 hover:bg-gray-50 dark:hover:bg-neutral-800/50"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-neutral-100 truncate">
                            Fila {row.linea}: {row.nombre}
                            {row.no_empleado ? ` · ID ${row.no_empleado}` : ''}
                          </div>
                          <div className="text-gray-500 dark:text-neutral-400 truncate mt-0.5">{row.detalle}</div>
                        </div>
                        <span className={`shrink-0 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${badge.className}`}>
                          {badge.label}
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
                className="flex gap-2 items-center rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 p-3 text-xs font-medium text-red-700 dark:text-red-300"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex justify-end gap-2.5 border-t border-gray-200 dark:border-neutral-800 pt-4">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-700 dark:text-neutral-200 text-xs font-semibold transition"
              >
                Cancelar
              </button>
              {!preview ? (
                <button
                  type="button"
                  onClick={() => sendImport('preview')}
                  disabled={loading || !file}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-[#e6b520] border border-amber-900/40 text-xs font-bold disabled:opacity-50 transition"
                >
                  {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                  <span>{loading ? 'Analizando...' : 'Analizar CSV'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => sendImport('commit')}
                  disabled={loading || !canCommit}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 transition"
                >
                  {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
                  <span>{loading ? 'Aplicando...' : 'Confirmar cambios'}</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="space-y-4">
            <div className="text-center space-y-1.5 py-2">
              <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-lg font-bold text-gray-900 dark:text-neutral-100">Importación completada</h3>
              <p className="text-xs text-gray-600 dark:text-neutral-400">
                Nuevos: <strong>{result.creados}</strong> · Correos actualizados: <strong>{result.actualizados}</strong> · Sin cambios:{' '}
                <strong>{result.sin_cambios}</strong> · Omitidos: <strong>{result.omitidos}</strong>
                {(result.duplicados_eliminados > 0 || result.empresas_duplicadas_eliminadas > 0) && (
                  <>
                    {' '}· Duplicados fusionados: <strong>{result.duplicados_eliminados || 0}</strong> · Empresas 3 letras eliminadas:{' '}
                    <strong>{result.empresas_duplicadas_eliminadas || 0}</strong>
                  </>
                )}
              </p>
            </div>

            <div className="border border-gray-200 dark:border-neutral-800 rounded-xl divide-y divide-gray-200 dark:divide-neutral-800 max-h-60 overflow-y-auto">
              {result.registros?.map((row) => {
                const badge = ACTION_BADGES[row.accion] || ACTION_BADGES.invalido;
                return (
                  <div key={`${row.linea}-${row.nombre}`} className="p-2.5 text-xs flex justify-between items-center gap-3">
                    <span className="truncate font-medium text-gray-800 dark:text-neutral-200">
                      {row.nombre} <span className="text-gray-400">· {row.detalle}</span>
                    </span>
                    <span className={`shrink-0 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${badge.className}`}>
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={reset}
                className="px-4 py-2 rounded-xl bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-xs font-semibold"
              >
                Cargar otro archivo
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 text-[#e6b520] border border-amber-900/40 text-xs font-bold"
              >
                Listo
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
