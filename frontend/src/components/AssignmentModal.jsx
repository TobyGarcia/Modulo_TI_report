import React, { useState, useEffect } from 'react';
import { UserPlus, UserCheck, CheckCircle2, Laptop, AlertCircle } from 'lucide-react';
import SignatureCanvas from './SignatureCanvas';
import Modal, {
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_FIELD,
  MODAL_LABEL,
  MODAL_PANEL,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';

export default function AssignmentModal({ isOpen, onClose, equipment, token, onAssignmentSuccess }) {
  const [employees, setEmployees] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [isNewEmployee, setIsNewEmployee] = useState(false);

  const [newEmployeeData, setNewEmployeeData] = useState({
    nombre: '',
    area: equipment?.area || 'General',
    empresa: equipment?.empresa || 'ITZ OIL & GAS'
  });

  const [observaciones, setObservaciones] = useState('Entrega de equipo de cómputo y accesorios');
  const [firmaEmpleado, setFirmaEmpleado] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isOpen) {
      fetchEmployees();
      fetch('/api/catalogos', { headers: { Authorization: `Bearer ${token}` } })
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          const registeredCompanies = Array.isArray(data?.empresas) ? data.empresas : [];
          setCompanies(registeredCompanies);
          const matchingCompany = registeredCompanies.find(company => company.acronimo === equipment?.empresa);
          if (matchingCompany) {
            setNewEmployeeData(current => ({ ...current, empresa: matchingCompany.nombre }));
          }
        })
        .catch(err => console.error('Error al cargar empresas:', err));
      setSelectedEmployeeId('');
      setIsNewEmployee(false);
      setNewEmployeeData({
        nombre: '',
        area: equipment?.area || 'General',
        empresa: equipment?.empresa || 'ITZ OIL & GAS'
      });
      setObservaciones('Entrega de equipo de cómputo y accesorios');
      setFirmaEmpleado(null);
      setError(null);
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
      let targetEmployeeId = selectedEmployeeId;

      if (isNewEmployee) {
        if (!newEmployeeData.nombre.trim()) {
          throw new Error('El nombre del nuevo empleado es obligatorio');
        }

        const resEmp = await fetch('/api/empleados', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(newEmployeeData)
        });

        if (!resEmp.ok) {
          const errEmp = await resEmp.json();
          throw new Error(errEmp.error || 'Error al registrar nuevo empleado');
        }

        const createdEmp = await resEmp.json();
        targetEmployeeId = createdEmp.id;
      }

      if (!targetEmployeeId) {
        throw new Error('Debe seleccionar un empleado para realizar la asignación');
      }

      const resAsig = await fetch(`/api/asignaciones/equipos/${equipment.id}/asignar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          empleado_id: targetEmployeeId,
          observaciones,
          firma_empleado: firmaEmpleado
        })
      });

      if (!resAsig.ok) {
        const errAsig = await resAsig.json();
        throw new Error(errAsig.error || 'Error al procesar asignación');
      }

      const resultData = await resAsig.json();
      onAssignmentSuccess(resultData);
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
      titleId="assignment-modal-title"
      className={`${MODAL_PANEL} max-w-md`}
    >
      <ModalHeader
        title="Asignación de equipo"
        titleId="assignment-modal-title"
        subtitle={`${equipment.hostname || 'Sin hostname'} · ${equipment.serial || 'Sin serie'}`}
        subtitleMono
        icon={Laptop}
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

          {/* Pestañas subrayadas limpias (sin pastillas) */}
          <div className="grid grid-cols-2 border-b border-stone-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setIsNewEmployee(false)}
              className={`relative inline-flex cursor-pointer items-center justify-center gap-1.5 pb-2.5 text-xs transition-colors ${
                !isNewEmployee
                  ? 'font-semibold text-stone-950 dark:text-white'
                  : 'font-normal text-stone-500 hover:text-stone-800 dark:text-neutral-400'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Personal existente</span>
              {!isNewEmployee && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setIsNewEmployee(true)}
              className={`relative inline-flex cursor-pointer items-center justify-center gap-1.5 pb-2.5 text-xs transition-colors ${
                isNewEmployee
                  ? 'font-semibold text-stone-950 dark:text-white'
                  : 'font-normal text-stone-500 hover:text-stone-800 dark:text-neutral-400'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Nuevo ingreso</span>
              {isNewEmployee && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
              )}
            </button>
          </div>

          {!isNewEmployee ? (
            <div>
              <label htmlFor="assign-emp-select" className={MODAL_LABEL}>
                Empleado responsable *
              </label>
              <select
                id="assign-emp-select"
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                required={!isNewEmployee}
                className={MODAL_FIELD}
              >
                <option value="">Selecciona de la lista</option>
                {employees.map(emp => (
                  <option key={emp.id} value={emp.id}>
                    {emp.nombre} ({emp.area || 'Sin área'} - {emp.empresa || 'ITZ'})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="assign-new-name" className={MODAL_LABEL}>
                  Nombre completo del empleado *
                </label>
                <input
                  id="assign-new-name"
                  type="text"
                  value={newEmployeeData.nombre}
                  onChange={(e) => setNewEmployeeData({ ...newEmployeeData, nombre: e.target.value })}
                  placeholder="Ej. Juan Pérez García"
                  required={isNewEmployee}
                  className={MODAL_FIELD}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="assign-new-area" className={MODAL_LABEL}>
                    Área / Departamento
                  </label>
                  <input
                    id="assign-new-area"
                    type="text"
                    value={newEmployeeData.area}
                    onChange={(e) => setNewEmployeeData({ ...newEmployeeData, area: e.target.value })}
                    placeholder="Ej. Operaciones"
                    className={MODAL_FIELD}
                  />
                </div>

                <div>
                  <label htmlFor="assign-new-company" className={MODAL_LABEL}>
                    Empresa
                  </label>
                  <input
                    id="assign-new-company"
                    type="text"
                    list="assignment-companies-list"
                    value={newEmployeeData.empresa}
                    onChange={(e) => setNewEmployeeData({ ...newEmployeeData, empresa: e.target.value })}
                    placeholder="Ej. ITZ OIL & GAS"
                    className={MODAL_FIELD}
                  />
                  <datalist id="assignment-companies-list">
                    {companies.map(company => <option key={company.id} value={company.nombre} />)}
                  </datalist>
                </div>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="assign-obs" className={MODAL_LABEL}>
              Observaciones / Accesorios entregados
            </label>
            <textarea
              id="assign-obs"
              rows={2}
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              placeholder="Ej. Se entrega con cargador original, funda y mouse."
              className={`${MODAL_FIELD} resize-y`}
            />
          </div>

          <div className="border-t border-stone-200 pt-4 dark:border-neutral-800">
            <SignatureCanvas
              label="Firma de conformidad del empleado"
              onSave={(dataUrl) => setFirmaEmpleado(dataUrl)}
            />
          </div>
        </div>

        <ModalFooter>
          <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
            Cancelar
          </button>
          <button type="submit" disabled={submitting} className={MODAL_BTN_PRIMARY}>
            <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{submitting ? 'Procesando…' : 'Asignar y generar PDF'}</span>
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
