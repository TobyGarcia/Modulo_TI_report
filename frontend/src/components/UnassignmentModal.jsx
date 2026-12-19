import React, { useState, useEffect } from 'react';
import { LogOut, ArrowRightLeft, CheckCircle2, User, AlertCircle } from 'lucide-react';
import SignatureCanvas from './SignatureCanvas';
import Modal, {
  MODAL_BTN_DARK,
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_FIELD,
  MODAL_LABEL,
  MODAL_PANEL,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

export default function UnassignmentModal({ isOpen, onClose, equipment, token, onUnassignmentSuccess }) {
  const [motivo, setMotivo] = useState('Cambio de equipo');
  const [motivoCustom, setMotivoCustom] = useState('');
  const [observaciones, setObservaciones] = useState('Devolución de equipo a resguardo por cambio/baja.');
  const [firmaEmpleado, setFirmaEmpleado] = useState(null);
  const [firmaTi, setFirmaTi] = useState(null);

  const [isReassign, setIsReassign] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [nuevoEmpleadoId, setNuevoEmpleadoId] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setMotivo('Cambio de equipo');
      setMotivoCustom('');
      setObservaciones('Devolución de equipo a resguardo.');
      setFirmaEmpleado(null);
      setFirmaTi(null);
      setIsReassign(false);
      setNuevoEmpleadoId('');
      setError(null);
      fetchEmployees();
    }
  }, [isOpen, equipment]);

  const fetchEmployees = async () => {
    try {
      const res = await fetch('/api/empleados', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setEmployees(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Error al cargar empleados:', err);
    }
  };

  if (!isOpen || !equipment) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const motivoFinal = motivo === 'Otro' ? (motivoCustom.trim() || 'Desasignación de equipo') : motivo;

      if (isReassign) {
        if (!nuevoEmpleadoId) {
          throw new Error('Debe seleccionar el nuevo empleado para la reasignación');
        }

        const resRe = await fetch(`/api/asignaciones/equipos/${equipment.id}/reasignar`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            nuevo_empleado_id: nuevoEmpleadoId,
            motivo_desasignacion: motivoFinal,
            observaciones,
            firma_empleado: firmaEmpleado,
            firma_ti: firmaTi
          })
        });

        if (!resRe.ok) {
          const errRe = await resRe.json();
          throw new Error(errRe.error || 'Error al reasignar equipo');
        }

        const dataRe = await resRe.json();
        onUnassignmentSuccess({ ...dataRe, isReassign: true });
      } else {
        const resDes = await fetch(`/api/asignaciones/equipos/${equipment.id}/desasignar`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            motivo: motivoFinal,
            observaciones,
            firma_empleado: firmaEmpleado,
            firma_ti: firmaTi
          })
        });

        if (!resDes.ok) {
          const errDes = await resDes.json();
          throw new Error(errDes.error || 'Error al desasignar equipo');
        }

        const dataDes = await resDes.json();
        onUnassignmentSuccess({ ...dataDes, isReassign: false });
      }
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
      titleId="unassignment-modal-title"
      className={`${MODAL_PANEL} max-w-lg`}
    >
      <ModalHeader
        title="Desasignación / Reasignación"
        titleId="unassignment-modal-title"
        subtitle={`${equipment.hostname || 'Sin hostname'} · ${equipment.serial || 'Sin serie'}`}
        subtitleMono
        icon={LogOut}
        onClose={onClose}
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-500/30 dark:bg-red-950/30 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Asignado actual en barra editorial plana */}
          <div className="flex items-center gap-2.5 border-y border-stone-200 py-3 text-sm dark:border-neutral-800">
            <User className="h-4 w-4 shrink-0 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-stone-500 dark:text-neutral-400">Asignado actualmente a:</span>
            <span className="truncate font-semibold text-stone-950 dark:text-white">
              {equipment.empleado_nombre || equipment.personal_asignado || 'N/A'}
            </span>
          </div>

          {/* Motivo de Desasignación */}
          <div>
            <label htmlFor="unassign-motivo" className={MODAL_LABEL}>
              Motivo de desasignación *
            </label>
            <select
              id="unassign-motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className={MODAL_FIELD}
            >
              <option value="Cambio de equipo">Cambio de equipo (Por defecto)</option>
              <option value="Baja de empleado">Baja de empleado</option>
              <option value="Mantenimiento / Reparación">Mantenimiento / Reparación</option>
              <option value="Devolución a inventario / Resguardo">Devolución a inventario / Resguardo</option>
              <option value="Otro">Otro motivo (Especificar)</option>
            </select>

            {motivo === 'Otro' && (
              <div className="mt-3">
                <label htmlFor="unassign-motivo-custom" className={MODAL_LABEL}>
                  Especifique el motivo *
                </label>
                <input
                  id="unassign-motivo-custom"
                  type="text"
                  value={motivoCustom}
                  onChange={(e) => setMotivoCustom(e.target.value)}
                  placeholder="Escribe la razón de la desasignación..."
                  required
                  className={MODAL_FIELD}
                />
              </div>
            )}
          </div>

          {/* Reasignación directa con interruptor limpio */}
          <div className="space-y-3 border-t border-stone-200 pt-4 dark:border-neutral-800">
            <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-3 select-none">
              <span className="relative inline-flex shrink-0 items-center">
                <input
                  type="checkbox"
                  role="switch"
                  aria-checked={isReassign}
                  checked={isReassign}
                  onChange={(e) => setIsReassign(e.target.checked)}
                  className="peer sr-only"
                />
                <span
                  aria-hidden="true"
                  className="h-5 w-10 rounded-full bg-stone-300 transition-colors duration-150 peer-checked:bg-[#FEC926] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#c68a1d] dark:bg-neutral-700"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 peer-checked:translate-x-5 peer-checked:bg-neutral-950"
                />
              </span>
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-800 dark:text-neutral-200">
                <ArrowRightLeft className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                <span>Reasignar inmediatamente a otro personal</span>
              </span>
            </label>

            {isReassign && (
              <div>
                <label htmlFor="unassign-new-emp" className={MODAL_LABEL}>
                  Nuevo responsable *
                </label>
                <select
                  id="unassign-new-emp"
                  value={nuevoEmpleadoId}
                  onChange={(e) => setNuevoEmpleadoId(e.target.value)}
                  required={isReassign}
                  className={MODAL_FIELD}
                >
                  <option value="">Selecciona al nuevo empleado</option>
                  {employees
                    .filter(emp => emp.id !== equipment.empleado_id)
                    .map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nombre} ({emp.area || 'Sin área'})
                      </option>
                    ))}
                </select>
              </div>
            )}
          </div>

          {/* Observaciones */}
          <div>
            <label htmlFor="unassign-obs" className={MODAL_LABEL}>
              Observaciones de la devolución
            </label>
            <textarea
              id="unassign-obs"
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej. Se recibe el equipo en buen estado con todos sus accesorios."
              className={`${MODAL_FIELD} resize-y`}
            />
          </div>

          {/* Firmas Digitales */}
          <div className="space-y-4 border-t border-stone-200 pt-4 dark:border-neutral-800">
            <SignatureCanvas
              label="Firma de entrega (Empleado)"
              onSave={(dataUrl) => setFirmaEmpleado(dataUrl)}
            />

            <SignatureCanvas
              label="Firma de recepción (Personal TI)"
              onSave={(dataUrl) => setFirmaTi(dataUrl)}
            />
          </div>
        </div>

        <ModalFooter>
          <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={isReassign ? MODAL_BTN_PRIMARY : MODAL_BTN_DARK}
          >
            <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {submitting
                ? 'Procesando…'
                : isReassign
                  ? 'Reasignar y generar PDFs'
                  : 'Desasignar (Resguardo)'}
            </span>
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
