import React, { useState, useEffect } from 'react';
import { X, Upload, AlertTriangle, CheckCircle2, ShieldAlert, Image as ImageIcon } from 'lucide-react';
import SignatureCanvas from './SignatureCanvas';
import { generarFormatoBajaPDF } from '../utils/pdfGenerator';
import Modal, {
  MODAL_BTN_DANGER,
  MODAL_BTN_SECONDARY,
  MODAL_FIELD,
  MODAL_LABEL,
  MODAL_PANEL,
  MODAL_SECTION_TITLE,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';
import { useDialog } from './ui/DialogProvider';

export default function BajaModal({ isOpen, onClose, equipment, token, currentUser, onBajaSuccess }) {
  const dialog = useDialog();
  const [motivo, setMotivo] = useState('Obsolescencia tecnológica');
  const [motivoPersonalizado, setMotivoPersonalizado] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [imagenesEvidencia, setImagenesEvidencia] = useState([]);

  const [solicitanteNombre, setSolicitanteNombre] = useState(currentUser?.nombre || '');
  const [solicitanteCargo, setSolicitanteCargo] = useState('Soporte Técnico TI');
  const [firmaSolicita, setFirmaSolicita] = useState(null);

  const [autorizaNombre, setAutorizaNombre] = useState('Alejandro del Carmen Huchin Aban');
  const [autorizaCargo, setAutorizaCargo] = useState('Jefe de TI');
  const [firmaAutoriza, setFirmaAutoriza] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setMotivo('Obsolescencia tecnológica');
      setMotivoPersonalizado('');
      setObservaciones('');
      setImagenesEvidencia([]);
      setSolicitanteNombre(currentUser?.nombre || '');
      setSolicitanteCargo('Soporte Técnico TI');
      setFirmaSolicita(null);
      setAutorizaNombre('Alejandro del Carmen Huchin Aban');
      setAutorizaCargo('Jefe de TI');
      setFirmaAutoriza(null);
      setError(null);
    }
  }, [isOpen, equipment, currentUser]);

  if (!isOpen || !equipment) return null;

  const handleImageUpload = (e) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    if (imagenesEvidencia.length + files.length > 4) {
      dialog.alert('Solo se pueden adjuntar un máximo de 4 fotografías de evidencia para el Reporte Fotográfico R3PTI1.', { variant: 'warning' });
    }

    files.slice(0, 4 - imagenesEvidencia.length).forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagenesEvidencia(prev => [...prev, reader.result]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleRemoveImage = (index) => {
    setImagenesEvidencia(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const motivoFinal = motivo === 'Otro' ? motivoPersonalizado.trim() : motivo;

    if (!motivoFinal) {
      setError('Debe especificar el motivo de la baja.');
      setSubmitting(false);
      return;
    }

    if (!firmaAutoriza) {
      setError('La firma digital del Jefe de TI es obligatoria para autorizar la baja del activo.');
      setSubmitting(false);
      return;
    }

    try {
      const bajaPayload = {
        motivo: motivoFinal,
        observaciones,
        imagenes_evidencia: imagenesEvidencia,
        solicitante_nombre: solicitanteNombre || 'Técnico de TI',
        solicitante_cargo: solicitanteCargo || 'Soporte Técnico TI',
        firma_solicita: firmaSolicita,
        autoriza_nombre: autorizaNombre || 'Alejandro del Carmen Huchin Aban',
        autoriza_cargo: autorizaCargo || 'Jefe de TI',
        firma_autoriza: firmaAutoriza
      };

      const res = await fetch(`/api/bajas/equipos/${equipment.id}/baja`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(bajaPayload)
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Error al procesar la baja');
      }

      const data = await res.json();

      try {
        generarFormatoBajaPDF(data.baja, data.equipo);
      } catch (pdfErr) {
        console.error('Error al generar el PDF de Baja:', pdfErr);
      }

      if (onBajaSuccess) {
        onBajaSuccess(data);
      }

      onClose();
      dialog.alert('Equipo dado de baja correctamente y Acta Oficial R3PTI1 generada.', { variant: 'success' });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="baja-modal-title"
      className={`${MODAL_PANEL} max-w-xl`}
    >
      <ModalHeader
        title="Acta de Baja de Activos TI (R3PTI1)"
        titleId="baja-modal-title"
        subtitle={`${equipment.hostname || 'SIN HOSTNAME'} · S/N: ${equipment.serial || 'N/A'}`}
        subtitleMono
        icon={ShieldAlert}
        tone="danger"
        onClose={onClose}
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Resumen plano del equipo */}
          <dl className="grid grid-cols-1 gap-4 border-y border-stone-200 py-3 sm:grid-cols-2 dark:border-neutral-800">
            <div>
              <dt className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Equipo / Modelo</dt>
              <dd className="mt-0.5 text-sm font-semibold text-stone-950 dark:text-white">
                {[equipment.marca, equipment.modelo].filter(Boolean).join(' ') || 'Sin especificar'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Ubicación / Área</dt>
              <dd className="mt-0.5 text-sm font-semibold text-stone-950 dark:text-white">
                {equipment.ciudad || 'Campeche'} ({equipment.area || 'General'})
              </dd>
            </div>
          </dl>

          {/* Motivo de la baja */}
          <div className="space-y-3">
            <div>
              <label htmlFor="baja-motivo" className={MODAL_LABEL}>
                Motivo principal de la baja *
              </label>
              <select
                id="baja-motivo"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className={MODAL_FIELD}
              >
                <option value="Obsolescencia tecnológica">Obsolescencia tecnológica</option>
                <option value="Daño físico o falla de tarjeta madre irrecuperable">Daño físico o falla de tarjeta madre irrecuperable</option>
                <option value="Extravío / Robo documentado">Extravío / Robo documentado</option>
                <option value="Sustitución por renovación de inventario">Sustitución por renovación de inventario</option>
                <option value="Equipo descontinuado / Incompatible">Equipo descontinuado / Incompatible</option>
                <option value="Otro">Otro motivo (Especificar)</option>
              </select>

              {motivo === 'Otro' && (
                <input
                  type="text"
                  value={motivoPersonalizado}
                  onChange={(e) => setMotivoPersonalizado(e.target.value)}
                  placeholder="Especifica detalladamente la causa de baja..."
                  required
                  className={`${MODAL_FIELD} mt-2.5`}
                />
              )}
            </div>

            <div>
              <label htmlFor="baja-obs" className={MODAL_LABEL}>
                Observaciones técnicas adicionales
              </label>
              <textarea
                id="baja-obs"
                rows={2}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Detalles sobre el estado final, dictamen técnico o piezas recuperadas..."
                className={`${MODAL_FIELD} resize-y`}
              />
            </div>
          </div>

          {/* Evidencia fotográfica */}
          <section className="space-y-2.5 border-t border-stone-200 pt-5 dark:border-neutral-800">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-neutral-200">
                <ImageIcon className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                <span>Evidencia fotográfica (Reporte R3PTI1)</span>
              </span>
              <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">
                {imagenesEvidencia.length} / 4
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2.5">
              {imagenesEvidencia.map((img, idx) => (
                <div key={idx} className="group relative aspect-square overflow-hidden rounded-md border border-stone-300 bg-black dark:border-neutral-700">
                  <img src={img} alt={`Evidencia ${idx + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(idx)}
                    aria-label={`Eliminar evidencia ${idx + 1}`}
                    className="absolute right-1 top-1 inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md bg-black/75 text-white transition-colors hover:bg-red-600"
                    title="Eliminar foto"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
              ))}

              {imagenesEvidencia.length < 4 && (
                <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-stone-300 bg-[#FAFAF8] text-stone-500 transition-colors hover:border-stone-500 hover:text-stone-900 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-neutral-400 dark:hover:border-[#FEC926]/60 dark:hover:text-white">
                  <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span className="text-[11px] font-medium">Subir foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </section>

          {/* Solicitante */}
          <section className="space-y-3 border-t border-stone-200 pt-5 dark:border-neutral-800">
            <h3 className={MODAL_SECTION_TITLE}>1. Quien solicita la baja</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="baja-sol-nombre" className={MODAL_LABEL}>Nombre solicitante</label>
                <input
                  id="baja-sol-nombre"
                  type="text"
                  value={solicitanteNombre}
                  onChange={(e) => setSolicitanteNombre(e.target.value)}
                  placeholder="Nombre de quien solicita"
                  className={MODAL_FIELD}
                />
              </div>
              <div>
                <label htmlFor="baja-sol-cargo" className={MODAL_LABEL}>Cargo</label>
                <input
                  id="baja-sol-cargo"
                  type="text"
                  value={solicitanteCargo}
                  onChange={(e) => setSolicitanteCargo(e.target.value)}
                  placeholder="Cargo"
                  className={MODAL_FIELD}
                />
              </div>
            </div>

            <SignatureCanvas
              label="Firma de quien solicita"
              onSave={(dataUrl) => setFirmaSolicita(dataUrl)}
            />
          </section>

          {/* Autorización del Jefe de TI */}
          <section className="space-y-3 border-t border-stone-200 pt-5 dark:border-neutral-800">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-900 dark:text-white">
              <ShieldAlert className="h-3.5 w-3.5 text-[#855C00] dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
              <span>2. Autorización del Jefe de TI (obligatoria)</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="baja-aut-nombre" className={MODAL_LABEL}>Nombre del Jefe de TI *</label>
                <input
                  id="baja-aut-nombre"
                  type="text"
                  value={autorizaNombre}
                  onChange={(e) => setAutorizaNombre(e.target.value)}
                  required
                  placeholder="Nombre del Jefe de TI"
                  className={MODAL_FIELD}
                />
              </div>
              <div>
                <label htmlFor="baja-aut-cargo" className={MODAL_LABEL}>Cargo *</label>
                <input
                  id="baja-aut-cargo"
                  type="text"
                  value={autorizaCargo}
                  onChange={(e) => setAutorizaCargo(e.target.value)}
                  required
                  placeholder="Jefe de TI"
                  className={MODAL_FIELD}
                />
              </div>
            </div>

            <SignatureCanvas
              label="Firma digital de autorización (Jefe de TI) *"
              onSave={(dataUrl) => setFirmaAutoriza(dataUrl)}
            />
          </section>
        </div>

        <ModalFooter>
          <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
            Cancelar
          </button>
          <button type="submit" disabled={submitting} className={MODAL_BTN_DANGER}>
            <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{submitting ? 'Procesando baja…' : 'Autorizar baja y generar PDF'}</span>
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
