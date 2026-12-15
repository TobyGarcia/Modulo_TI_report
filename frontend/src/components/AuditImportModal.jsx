import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, FileJson, Upload, X } from 'lucide-react';
import Modal from './ui/Modal';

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
    <Modal isOpen={isOpen} onClose={close} titleId="audit-import-title" overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" className="bg-white rounded-xl shadow-2xl max-w-3xl w-full overflow-hidden">
      <div className="flex justify-between items-center bg-black px-6 py-4 text-white border-b-[3px] border-[#FEC926]">
        <div className="flex items-center gap-2"><FileJson className="w-6 h-6" /><h2 id="audit-import-title" className="text-lg font-bold">Importar auditorías ITZ</h2></div>
        <button type="button" onClick={close} aria-label="Cerrar" className="p-1 rounded hover:bg-neutral-800"><X className="w-5 h-5" /></button>
      </div>
      <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
        {!result && <>
          <p className="text-sm text-gray-600">Carga archivos Inventario.json. La vista previa cruza serie, UUID y hostname. Las coincidencias sólo completan campos técnicos vacíos; los nuevos quedan con estado “Por validar”.</p>
          <label className="block border-2 border-dashed border-gray-300 rounded-xl p-6 text-center cursor-pointer hover:border-[#FEC926]">
            <input type="file" accept=".json,application/json" multiple className="hidden" onChange={event => { setFiles(Array.from(event.target.files || [])); setPreview(null); setResult(null); setError(''); }} />
            <Upload className="w-9 h-9 mx-auto text-[#8A6500] mb-2" />
            <span className="text-sm font-semibold">{files.length ? `${files.length} archivo(s) seleccionados` : 'Seleccionar uno o varios archivos JSON'}</span>
            {files.length > 0 && <span className="block mt-2 text-xs text-gray-500">{files.map(file => file.name).join(', ')}</span>}
          </label>
          {preview && <>
            <div className="grid grid-cols-4 gap-2 text-center text-sm">
              <div className="rounded-lg bg-slate-50 p-3"><strong className="block text-xl">{preview.total}</strong>Total</div>
              <div className="rounded-lg bg-emerald-50 p-3"><strong className="block text-xl">{preview.coincidencias}</strong>Coincidencias</div>
              <div className="rounded-lg bg-blue-50 p-3"><strong className="block text-xl">{preview.nuevos}</strong>Nuevos</div>
              <div className="rounded-lg bg-amber-50 p-3"><strong className="block text-xl">{preview.ambiguos}</strong>Ambiguos</div>
            </div>
            <div className="border rounded-lg divide-y max-h-64 overflow-y-auto">
              {preview.registros.map(row => <div key={row.hash} className="p-3 text-sm flex justify-between gap-4">
                <div className="min-w-0"><div className="font-semibold truncate">{row.equipo} · S/N {row.serie}</div><div className="text-xs text-gray-500">{row.archivo} · {new Date(row.fecha).toLocaleString('es-MX')}</div></div>
                <span className="text-right text-xs shrink-0">{names[row.coincidencia]}</span>
              </div>)}
            </div>
            <label className="flex gap-2 items-start text-sm text-gray-700"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} className="mt-1" />Revisé el cruce. Los equipos nuevos se crearán como “Por validar”; las coincidencias ambiguas se omitirán.</label>
          </>}
          {error && <div role="alert" className="flex gap-2 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700"><AlertCircle className="w-5 h-5 shrink-0" />{error}</div>}
          <div className="flex justify-end gap-3 border-t pt-4">
            <button type="button" onClick={close} className="px-4 py-2 rounded-lg bg-gray-100 text-sm">Cancelar</button>
            {!preview ? <button type="button" onClick={() => send('preview')} disabled={loading || !files.length} className="px-4 py-2 rounded-lg bg-[#FEC926] text-black font-bold text-sm disabled:opacity-50">{loading ? 'Analizando…' : 'Ver vista previa'}</button> : <button type="button" onClick={() => send('commit')} disabled={loading || !confirmed} className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm disabled:opacity-50">{loading ? 'Importando…' : 'Confirmar importación'}</button>}
          </div>
        </>}
        {result && <div className="space-y-4"><div className="text-center"><CheckCircle2 className="w-14 h-14 mx-auto text-emerald-600" /><h3 className="text-lg font-bold">Auditorías procesadas</h3><p className="text-sm text-gray-600">Nuevos: {result.resultados.filter(row => row.resultado === 'nuevo').length} · Enriquecidos: {result.resultados.filter(row => row.resultado === 'enriquecido').length} · Duplicados: {result.resultados.filter(row => row.resultado === 'duplicado').length} · Ambiguos omitidos: {result.resultados.filter(row => row.resultado === 'ambiguo').length}</p></div><div className="border rounded-lg divide-y max-h-64 overflow-y-auto">{result.resultados.map(row => <div key={row.archivo} className="p-3 text-sm flex justify-between"><span>{row.equipo}</span><span>{row.resultado}</span></div>)}</div><div className="flex justify-end gap-2"><button type="button" onClick={reset} className="px-4 py-2 rounded-lg bg-gray-100 text-sm">Cargar otro lote</button><button type="button" onClick={close} className="px-4 py-2 rounded-lg bg-[#FEC926] text-black font-bold text-sm">Listo</button></div></div>}
      </div>
    </Modal>
  );
}
