import React, { useState } from 'react';
import { X, Upload, FileSpreadsheet, CheckCircle2, AlertCircle, ShieldCheck, Loader2 } from 'lucide-react';
import Modal from './ui/Modal';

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
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4 animate-fade-in"
      className="bg-white rounded-xl shadow-2xl max-w-lg w-full overflow-hidden"
    >
        <div className="flex justify-between items-center bg-amber-800 px-6 py-4 text-white">
          <div className="flex items-center space-x-2">
            <FileSpreadsheet className="w-6 h-6" />
            <h2 id="excel-import-modal-title" className="text-xl font-bold">Importar Equipos desde Excel</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="hover:bg-amber-800 p-1 rounded-lg transition">
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {!result ? (
            <>
              <p className="text-sm text-gray-600">
                Selecciona tu archivo Excel o CSV para alimentar la base de datos. El escudo anti-duplicados valida seriales, MAC y hostnames antes de guardar.
              </p>

              <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center hover:border-amber-600 transition cursor-pointer relative bg-gray-50">
                <input
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <Upload className="w-12 h-12 text-amber-800 mx-auto mb-2" />
                <p className="text-sm font-semibold text-gray-700">
                  {file ? file.name : 'Haz clic o arrastra tu archivo Excel o CSV aquí'}
                </p>
                <p className="text-xs text-gray-500 mt-1">Soporta formatos .xlsx, .xls y .csv</p>
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900 space-y-2">
                <div className="flex items-center space-x-2 font-semibold">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 flex-shrink-0" />
                  <span>Escudo anti-duplicados</span>
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="modoDuplicados"
                      value="omitir"
                      disabled={loading}
                      checked={modoDuplicados === 'omitir'}
                      onChange={() => setModoDuplicados('omitir')}
                      className="text-emerald-600"
                    />
                    <span>Omitir duplicados (solo nuevos)</span>
                  </label>
                  <label className="flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="modoDuplicados"
                      value="actualizar"
                      disabled={loading}
                      checked={modoDuplicados === 'actualizar'}
                      onChange={() => setModoDuplicados('actualizar')}
                      className="text-emerald-600"
                    />
                    <span>Actualizar existentes (sin duplicar)</span>
                  </label>
                </div>
              </div>

              {loading && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5 animate-fade-in">
                  <div className="flex items-center space-x-3 text-amber-900">
                    <Loader2 className="w-5 h-5 animate-spin text-amber-700 flex-shrink-0" />
                    <div className="text-xs">
                      <p className="font-bold">
                        {modoDuplicados === 'actualizar'
                          ? 'Actualizando inventario sin duplicar registros...'
                          : 'Validando archivo y bloqueando duplicados...'}
                      </p>
                      <p className="text-amber-700">
                        Esto puede tomar unos segundos según la cantidad de equipos.
                      </p>
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-amber-200 rounded-full overflow-hidden">
                    <div className="h-full w-2/3 bg-amber-700 rounded-full animate-pulse" />
                  </div>
                </div>
              )}

              {error && (
                <div className="flex items-center space-x-2 text-red-600 bg-red-50 p-3 rounded-lg text-sm border border-red-200">
                  <AlertCircle className="w-5 h-5 flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex justify-end space-x-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={loading}
                  className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleUpload}
                  disabled={loading || !file}
                  className={`flex items-center space-x-2 px-5 py-2 text-sm font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg shadow transition ${
                    loading || !file ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Procesando...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>Cargar e Importar</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <div className="text-center py-4 space-y-4">
              <CheckCircle2 className="w-16 h-16 text-amber-800 mx-auto" />
              <h3 className="text-lg font-bold text-gray-800">{result.message}</h3>
              
              <div className="bg-amber-50 rounded-lg p-4 text-sm text-amber-950 grid grid-cols-2 sm:grid-cols-4 gap-2 font-medium">
                <div>
                  <span className="block text-xs text-amber-800">Total Leídos</span>
                  <span className="text-lg font-bold">{result.totalProcesados}</span>
                </div>
                <div>
                  <span className="block text-xs text-amber-800">Nuevos</span>
                  <span className="text-lg font-bold">{result.insertados}</span>
                </div>
                <div>
                  <span className="block text-xs text-red-700">Duplicados Omitidos</span>
                  <span className="text-lg font-bold text-red-700">{result.omitidosDuplicados ?? 0}</span>
                </div>
                <div>
                  <span className="block text-xs text-amber-800">Actualizados</span>
                  <span className="text-lg font-bold">{result.actualizados}</span>
                </div>
              </div>

              {result.clasificacion && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 grid grid-cols-2 gap-2">
                  <div>
                    <span className="block text-slate-500">Tabla Cómputo (Laptops/MiniPC/WS/Server)</span>
                    <span className="text-sm font-bold text-slate-900">{result.clasificacion.computo ?? 0}</span>
                  </div>
                  <div>
                    <span className="block text-slate-500">Tabla Misceláneos</span>
                    <span className="text-sm font-bold text-slate-900">{result.clasificacion.miscelaneos ?? 0}</span>
                  </div>
                </div>
              )}

              {Array.isArray(result.duplicadosDetalle) && result.duplicadosDetalle.length > 0 && (
                <div className="text-left bg-amber-50 border border-amber-200 rounded-lg p-3 max-h-40 overflow-y-auto text-xs text-amber-900 space-y-1">
                  <p className="font-semibold text-amber-800">
                    Registros bloqueados por el escudo ({result.omitidosDuplicados}):
                  </p>
                  {result.duplicadosDetalle.map((dup, index) => (
                    <div key={`${dup.fila}-${index}`} className="border-t border-amber-100 pt-1">
                      <span className="font-semibold">Fila {dup.fila}:</span> {dup.motivo}
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t flex justify-center space-x-3">
                <button
                  onClick={handleReset}
                  className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
                >
                  Subir otro archivo
                </button>
                <button
                  onClick={onClose}
                  className="px-5 py-2 text-sm font-semibold text-white bg-amber-800 hover:bg-amber-800 rounded-lg shadow transition"
                >
                  Finalizar
                </button>
              </div>
            </div>
          )}
        </div>
    </Modal>
  );
}
