import React, { useState, useEffect } from 'react';
import {
  Calendar,
  CheckCircle2,
  Edit3,
  FileText,
  Laptop,
  Package,
  Save,
  User,
  Wrench,
  X,
} from 'lucide-react';
import Modal, {
  MODAL_BTN_DARK,
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_FIELD,
  MODAL_LABEL,
  MODAL_PANEL,
  MODAL_SECTION_TITLE,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

const formatDateInput = (rawDate) => {
  if (!rawDate) return '';
  return String(rawDate).replace(' ', 'T').split('T')[0];
};

const formatDateDisplay = (rawDate) => {
  const clean = formatDateInput(rawDate);
  const parts = clean.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return clean || 'N/A';
};

const parseImages = (value) => {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  return [];
};

const parseChecklist = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
};

export default function MaintenanceSummaryModal({
  isOpen,
  onClose,
  maintenance,
  equipment,
  canEdit = true,
  onDownloadPdf,
  onSaveEdit,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({});

  useEffect(() => {
    if (!isOpen || !maintenance) {
      setIsEditing(false);
      setError('');
      return;
    }
    setIsEditing(false);
    setError('');
    setForm({
      tipo_mantenimiento: String(maintenance.tipo_mantenimiento || 'preventivo').trim().toLowerCase(),
      fecha_realizado: formatDateInput(maintenance.fecha_realizado),
      turno: maintenance.turno || 'Matutino',
      empleado_responsable: maintenance.empleado_responsable || equipment?.personal_asignado || '',
      area_responsable: maintenance.area_responsable || equipment?.area || '',
      tecnico_nombre: maintenance.tecnico_nombre || '',
      tecnico_no_empleado: maintenance.tecnico_no_empleado || '',
      obs_procesador: maintenance.obs_procesador || '',
      obs_ram: maintenance.obs_ram || '',
      obs_storage: maintenance.obs_storage || '',
      obs_cargador: maintenance.obs_cargador || '',
      trabajo_realizado: maintenance.trabajo_realizado || '',
      material_utilizado: maintenance.material_utilizado || '',
      observaciones_equipo: maintenance.observaciones_equipo || '',
    });
  }, [isOpen, maintenance, equipment]);

  if (!isOpen || !maintenance) return null;

  const images = parseImages(maintenance.imagenes_evidencia);
  const checklist = parseChecklist(maintenance.checklist_estado);
  const checklistEntries = Object.entries(checklist).filter(([, v]) => v !== null && v !== undefined && v !== '');

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.trabajo_realizado?.trim()) {
      setError('Describe el trabajo realizado antes de guardar.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const { receta_version_id: _omitReceta, ...restMaintenance } = maintenance;
      await onSaveEdit({
        ...restMaintenance,
        ...form,
        imagenes_evidencia: images,
        checklist_estado: checklist,
      });
      setIsEditing(false);
    } catch (err) {
      setError(err?.message || 'No se pudo actualizar el reporte.');
    } finally {
      setSaving(false);
    }
  };

  const tipoLabel = (maintenance.tipo_mantenimiento || 'preventivo').toUpperCase();
  const hostname = maintenance.hostname || equipment?.hostname || 'Equipo';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="maintenance-summary-modal-title"
      className={`${MODAL_PANEL} max-w-3xl`}
    >
      <ModalHeader
        title={isEditing ? `Editar reporte — ${hostname}` : `Resumen del reporte — ${hostname}`}
        titleId="maintenance-summary-modal-title"
        subtitle={`${tipoLabel} · ${formatDateDisplay(maintenance.fecha_realizado)}${equipment?.serial ? ` · Serie ${equipment.serial}` : ''}`}
        subtitleMono
        icon={isEditing ? Edit3 : Wrench}
        onClose={onClose}
      />

      {isEditing ? (
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
            {error && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className={MODAL_LABEL}>Tipo de mantenimiento</label>
                <select name="tipo_mantenimiento" value={form.tipo_mantenimiento} onChange={handleChange} className={MODAL_FIELD}>
                  <option value="preventivo">Preventivo</option>
                  <option value="correctivo">Correctivo</option>
                </select>
              </div>
              <div>
                <label className={MODAL_LABEL}>Fecha realizado</label>
                <input type="date" name="fecha_realizado" value={form.fecha_realizado} onChange={handleChange} className={MODAL_FIELD} required />
              </div>
              <div>
                <label className={MODAL_LABEL}>Turno</label>
                <select name="turno" value={form.turno} onChange={handleChange} className={MODAL_FIELD}>
                  <option value="Matutino">Matutino</option>
                  <option value="Vespertino">Vespertino</option>
                  <option value="Nocturno">Nocturno</option>
                  <option value="Mixto">Mixto</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className={MODAL_LABEL}>Responsable del equipo</label>
                <input type="text" name="empleado_responsable" value={form.empleado_responsable} onChange={handleChange} className={MODAL_FIELD} />
              </div>
              <div>
                <label className={MODAL_LABEL}>Área / Departamento</label>
                <input type="text" name="area_responsable" value={form.area_responsable} onChange={handleChange} className={MODAL_FIELD} />
              </div>
              <div>
                <label className={MODAL_LABEL}>Técnico</label>
                <input type="text" name="tecnico_nombre" value={form.tecnico_nombre} onChange={handleChange} className={MODAL_FIELD} />
              </div>
              <div>
                <label className={MODAL_LABEL}>No. Empleado Técnico</label>
                <input type="text" name="tecnico_no_empleado" value={form.tecnico_no_empleado} onChange={handleChange} className={MODAL_FIELD} />
              </div>
            </div>

            <div>
              <h3 className={`${MODAL_SECTION_TITLE} mb-2.5 border-b border-stone-200 pb-1.5 dark:border-neutral-800`}>
                Revisión operativa (R2PTI1)
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className={MODAL_LABEL}>Procesador</label>
                  <input type="text" name="obs_procesador" value={form.obs_procesador} onChange={handleChange} className={MODAL_FIELD} />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Memoria RAM</label>
                  <input type="text" name="obs_ram" value={form.obs_ram} onChange={handleChange} className={MODAL_FIELD} />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Almacenamiento</label>
                  <input type="text" name="obs_storage" value={form.obs_storage} onChange={handleChange} className={MODAL_FIELD} />
                </div>
                <div>
                  <label className={MODAL_LABEL}>Cargador / Adaptador</label>
                  <input type="text" name="obs_cargador" value={form.obs_cargador} onChange={handleChange} className={MODAL_FIELD} />
                </div>
              </div>
            </div>

            <div>
              <label className={MODAL_LABEL}>Trabajo realizado *</label>
              <textarea
                name="trabajo_realizado"
                rows={4}
                required
                value={form.trabajo_realizado}
                onChange={handleChange}
                className={`${MODAL_FIELD} resize-y`}
              />
            </div>

            <div>
              <label className={MODAL_LABEL}>Material / Insumos utilizados</label>
              <textarea
                name="material_utilizado"
                rows={2}
                value={form.material_utilizado}
                onChange={handleChange}
                className={`${MODAL_FIELD} resize-y`}
              />
            </div>

            <div>
              <label className={MODAL_LABEL}>Observaciones del equipo</label>
              <textarea
                name="observaciones_equipo"
                rows={2}
                value={form.observaciones_equipo}
                onChange={handleChange}
                className={`${MODAL_FIELD} resize-y`}
              />
            </div>
          </div>

          <ModalFooter>
            <button type="button" onClick={() => setIsEditing(false)} disabled={saving} className={MODAL_BTN_SECONDARY}>
              Cancelar edición
            </button>
            <button type="submit" disabled={saving} className={MODAL_BTN_PRIMARY}>
              <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{saving ? 'Guardando…' : 'Guardar cambios'}</span>
            </button>
          </ModalFooter>
        </form>
      ) : (
        <>
          <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs sm:p-6">
            {/* Datos principales */}
            <div className="grid grid-cols-1 gap-3 rounded-lg border border-stone-200 bg-[#FAFAF8] p-4 sm:grid-cols-2 dark:border-neutral-800 dark:bg-[#111113]">
              <div className="flex items-start gap-2">
                <Laptop className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Equipo</p>
                  <p className="font-mono font-semibold text-stone-950 dark:text-white">{hostname}</p>
                  <p className="text-[11px] text-stone-500 dark:text-neutral-400">
                    {[equipment?.marca || maintenance.marca, equipment?.modelo || maintenance.modelo].filter(Boolean).join(' ') || 'Sin modelo'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Fecha y turno</p>
                  <p className="font-semibold text-stone-950 dark:text-white">
                    {formatDateDisplay(maintenance.fecha_realizado)} · {maintenance.turno || 'Matutino'}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-neutral-400">Tipo: {tipoLabel}</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <User className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Responsable / Área</p>
                  <p className="font-semibold text-stone-950 dark:text-white">
                    {maintenance.empleado_responsable || equipment?.personal_asignado || 'Sin asignar'}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-neutral-400">
                    {maintenance.area_responsable || equipment?.area || 'General'}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <p className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Técnico ejecutor</p>
                  <p className="font-semibold text-stone-950 dark:text-white">{maintenance.tecnico_nombre || 'Sin registrar'}</p>
                  {maintenance.tecnico_no_empleado && (
                    <p className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">No. Emp: {maintenance.tecnico_no_empleado}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Trabajo realizado */}
            <div>
              <h3 className={`${MODAL_SECTION_TITLE} mb-2 border-b border-stone-200 pb-1.5 dark:border-neutral-800`}>
                Trabajo realizado
              </h3>
              <p className="whitespace-pre-line leading-relaxed text-stone-800 dark:text-neutral-200">
                {maintenance.trabajo_realizado || 'Sin descripción registrada.'}
              </p>
            </div>

            {/* Material utilizado */}
            {maintenance.material_utilizado && (
              <div>
                <h3 className={`${MODAL_SECTION_TITLE} mb-2 flex items-center gap-1.5 border-b border-stone-200 pb-1.5 dark:border-neutral-800`}>
                  <Package className="h-3.5 w-3.5 text-[#8A6500] dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Material / Insumos utilizados</span>
                </h3>
                <p className="whitespace-pre-line rounded-md border-l-2 border-[#FEC926] bg-stone-50 px-3 py-2 text-stone-700 dark:bg-white/[0.03] dark:text-neutral-300">
                  {maintenance.material_utilizado}
                </p>
              </div>
            )}

            {/* Revisión operativa */}
            <div>
              <h3 className={`${MODAL_SECTION_TITLE} mb-2 border-b border-stone-200 pb-1.5 dark:border-neutral-800`}>
                Revisión operativa y física
              </h3>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  ['Procesador', maintenance.obs_procesador],
                  ['RAM', maintenance.obs_ram],
                  ['Almacenamiento', maintenance.obs_storage],
                  ['Cargador', maintenance.obs_cargador],
                ].map(([label, val]) => (
                  <div key={label} className="rounded-md border border-stone-200 px-3 py-2 dark:border-neutral-800">
                    <p className="text-[10px] font-medium uppercase tracking-wider text-stone-400 dark:text-neutral-500">{label}</p>
                    <p className="mt-0.5 font-medium text-stone-900 dark:text-neutral-200">{val || 'N/A'}</p>
                  </div>
                ))}
              </div>
              {checklistEntries.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {checklistEntries.map(([key, val]) => (
                    <span
                      key={key}
                      className="rounded-md border border-stone-200 bg-[#FAFAF8] px-2.5 py-1 text-[11px] text-stone-700 dark:border-neutral-800 dark:bg-[#111113] dark:text-neutral-300"
                    >
                      <strong className="font-semibold">{key}:</strong> {String(val)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Observaciones */}
            {maintenance.observaciones_equipo && (
              <div>
                <h3 className={`${MODAL_SECTION_TITLE} mb-1.5 border-b border-stone-200 pb-1.5 dark:border-neutral-800`}>
                  Observaciones del equipo
                </h3>
                <p className="whitespace-pre-line text-stone-700 dark:text-neutral-300">{maintenance.observaciones_equipo}</p>
              </div>
            )}

            {/* Evidencias */}
            {images.length > 0 && (
              <div>
                <h3 className={`${MODAL_SECTION_TITLE} mb-2 border-b border-stone-200 pb-1.5 dark:border-neutral-800`}>
                  Evidencias ({images.length})
                </h3>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {images.map((src, idx) => (
                    <img
                      key={idx}
                      src={src}
                      alt={`Evidencia ${idx + 1}`}
                      className="h-24 w-full rounded-md border border-stone-200 object-cover dark:border-neutral-800"
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <ModalFooter>
            <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
              Cerrar
            </button>
            <button type="button" onClick={() => onDownloadPdf?.(maintenance)} className={MODAL_BTN_DARK}>
              <FileText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>PDF R2PTI1</span>
            </button>
            {canEdit && (
              <button type="button" onClick={() => setIsEditing(true)} className={MODAL_BTN_PRIMARY}>
                <Edit3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Editar reporte</span>
              </button>
            )}
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
