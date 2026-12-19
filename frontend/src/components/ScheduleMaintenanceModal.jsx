import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, Clock, FileText, Laptop, Layers, Search, User } from 'lucide-react';
import Modal, {
  MODAL_BTN_PRIMARY,
  MODAL_BTN_SECONDARY,
  MODAL_FIELD,
  MODAL_LABEL,
  MODAL_PANEL,
  MODAL_SECTION_TITLE,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';
import { useDialog } from './ui/DialogProvider';
import { TAREAS_R1PTI1 } from '../utils/programaAnualCalendar';

const TIME_SLOTS = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'];

const UNASSIGNED_LABELS = new Set(['sin asignar', 'no asignado', 'no asignado (resguardo)', 'resguardo']);

const normalizeText = (value) => String(value || '').trim().toLowerCase();

const getEquipmentEmployeeName = (item) => {
  const name = (item?.empleado_nombre || item?.personal_asignado || '').trim();
  if (!name || UNASSIGNED_LABELS.has(name.toLowerCase())) return '';
  return name;
};

const getEquipmentTypeName = (item) => (item?.tipo_equipo_nombre || item?.categoria || '').trim() || 'Sin tipo';

const formatEquipmentLabel = (item) => {
  const host = item.hostname || 'Sin hostname';
  const serial = item.serial || 'Sin serie';
  const model = [item.marca, item.modelo].filter(Boolean).join(' ');
  const owner = getEquipmentEmployeeName(item);
  const location = owner ? owner : `Área: ${item.area || 'Sin área'}`;
  return model ? `${host} · ${model} · ${serial} (${location})` : `${host} · ${serial} (${location})`;
};

export default function ScheduleMaintenanceModal({
  isOpen,
  onClose,
  onSave,
  equipment,
  equiposList = [],
  employees = [],
  technicians = [],
  currentUser,
  initialDate = null,
  initialType = '',
  existingSchedule = null,
}) {
  const dialog = useDialog();
  const [selectedType, setSelectedType] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [selectedEq, setSelectedEq] = useState(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [formData, setFormData] = useState({
    id: null,
    equipo_id: '',
    tipo_mantenimiento: 'preventivo',
    fecha_programada: '',
    hora_programada: '09:00',
    turno: 'Horario laboral',
    tecnico_nombre: '',
    observaciones_equipo: '',
    tarea_r1pti1: '2',
    enviar_correo: false,
  });

  const hasAssignedEmployee = Boolean(getEquipmentEmployeeName(selectedEq));
  const isDateFromCalendar = Boolean(initialDate) && !existingSchedule;

  const employeeIdByName = useMemo(() => {
    const map = new Map();
    employees.forEach((emp) => {
      const name = emp?.nombre?.trim();
      if (name && emp?.id != null) {
        map.set(normalizeText(name), Number(emp.id));
      }
    });
    return map;
  }, [employees]);

  const equipmentTypes = useMemo(() => {
    const types = new Set();
    equiposList.forEach((item) => {
      const typeName = getEquipmentTypeName(item);
      if (typeName) types.add(typeName);
    });
    return [...types].sort((a, b) => a.localeCompare(b, 'es'));
  }, [equiposList]);

  const matchesType = (item, typeName) => {
    if (!typeName) return true;
    return normalizeText(getEquipmentTypeName(item)) === normalizeText(typeName);
  };

  const matchesEmployee = (item, empName) => {
    if (!empName) return true;
    const targetName = normalizeText(empName);
    const targetId = employeeIdByName.get(targetName);
    if (targetId != null && item?.empleado_id != null && Number(item.empleado_id) === targetId) {
      return true;
    }
    return normalizeText(getEquipmentEmployeeName(item)) === targetName;
  };

  const availableEmployees = useMemo(() => {
    const names = new Map();
    equiposList.forEach((item) => {
      if (!matchesType(item, selectedType)) return;
      const name = getEquipmentEmployeeName(item);
      if (name) names.set(normalizeText(name), name);
    });
    if (!selectedType) {
      employees.forEach((emp) => {
        const name = emp?.nombre?.trim();
        if (name && !names.has(normalizeText(name))) {
          names.set(normalizeText(name), name);
        }
      });
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'es'));
  }, [equiposList, employees, selectedType]);

  const filteredEquipment = useMemo(() => {
    const term = searchFilter.trim().toLowerCase();
    return equiposList.filter((item) => {
      if (!matchesType(item, selectedType)) return false;
      if (!matchesEmployee(item, selectedEmployee)) return false;
      if (!term) return true;
      return [
        item.hostname,
        item.serial,
        item.marca,
        item.modelo,
        item.area,
        getEquipmentTypeName(item),
        getEquipmentEmployeeName(item),
      ].some((value) => String(value || '').toLowerCase().includes(term));
    });
  }, [equiposList, selectedType, selectedEmployee, searchFilter, employeeIdByName]);

  useEffect(() => {
    if (!isOpen) return;
    const initialEquipment = existingSchedule
      ? equiposList.find((item) => Number(item.id) === Number(existingSchedule.equipo_id)) || equipment || null
      : equipment || null;
    const date = existingSchedule?.fecha_programada
      ? String(existingSchedule.fecha_programada).split('T')[0]
      : initialDate || new Date().toISOString().split('T')[0];
    const technicianName =
      existingSchedule?.tecnico_nombre ||
      (technicians.some((technician) => technician.nombre === currentUser?.nombre)
        ? currentUser?.nombre
        : technicians[0]?.nombre || currentUser?.nombre || '');

    setSelectedType(initialEquipment ? getEquipmentTypeName(initialEquipment) : (initialType || ''));
    setSelectedEmployee(initialEquipment ? getEquipmentEmployeeName(initialEquipment) : '');
    setSelectedEq(initialEquipment);
    setSearchFilter('');
    setFormData({
      id: existingSchedule?.id || null,
      equipo_id: initialEquipment?.id || '',
      tipo_mantenimiento: 'preventivo',
      fecha_programada: date,
      hora_programada: TIME_SLOTS.includes(existingSchedule?.hora_programada) ? existingSchedule.hora_programada : '09:00',
      turno: 'Horario laboral',
      tecnico_nombre: technicianName,
      observaciones_equipo: existingSchedule?.observaciones_equipo || '',
      tarea_r1pti1: existingSchedule?.tarea_r1pti1 != null ? String(existingSchedule.tarea_r1pti1) : '2',
      enviar_correo: Boolean(getEquipmentEmployeeName(initialEquipment)),
    });
  }, [isOpen, equipment?.id, existingSchedule?.id, initialDate, initialType, equiposList, technicians, currentUser?.nombre]);

  const handleTypeChange = (nextType) => {
    setSelectedType(nextType);
    setSearchFilter('');
    if (selectedEq && !matchesType(selectedEq, nextType)) {
      setSelectedEq(null);
      setSelectedEmployee('');
      setFormData((current) => ({ ...current, equipo_id: '', enviar_correo: false }));
    }
  };

  const handleEmployeeChange = (name) => {
    setSelectedEmployee(name);
    setSearchFilter('');
    if (!name) {
      if (selectedEq && getEquipmentEmployeeName(selectedEq)) {
        setSelectedEq(null);
        setFormData((current) => ({ ...current, equipo_id: '', enviar_correo: false }));
      }
      return;
    }
    const matching = equiposList.filter((item) => matchesType(item, selectedType) && matchesEmployee(item, name));
    const nextEq = matching[0] || null;
    setSelectedEq(nextEq);
    setFormData((current) => ({
      ...current,
      equipo_id: nextEq?.id || '',
      enviar_correo: Boolean(getEquipmentEmployeeName(nextEq)),
    }));
  };

  const handleEquipmentChange = (id) => {
    const nextEq = equiposList.find((item) => Number(item.id) === Number(id)) || null;
    setSelectedEq(nextEq);
    if (nextEq) {
      if (!selectedType) setSelectedType(getEquipmentTypeName(nextEq));
      setSelectedEmployee(getEquipmentEmployeeName(nextEq));
    }
    setFormData((current) => ({
      ...current,
      equipo_id: nextEq?.id || '',
      enviar_correo: Boolean(getEquipmentEmployeeName(nextEq)),
    }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!formData.equipo_id) {
      return dialog.alert('Selecciona el equipo al que se le dará mantenimiento.', { variant: 'warning' });
    }
    onSave(formData);
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      titleId="schedule-modal-title"
      className={`${MODAL_PANEL} max-w-2xl`}
    >
      <ModalHeader
        title={existingSchedule ? 'Reprogramar mantenimiento' : 'Agendar mantenimiento'}
        titleId="schedule-modal-title"
        subtitle="Horario disponible de 09:00 a 16:00 h"
        icon={Calendar}
        onClose={onClose}
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
          {/* Selección de equipo */}
          <section className="space-y-3.5">
            <h3 className={MODAL_SECTION_TITLE}>Equipo y asignación</h3>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="sched-type" className={MODAL_LABEL}>
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Tipo de equipo</span>
                  </span>
                </label>
                <select
                  id="sched-type"
                  value={selectedType}
                  onChange={(event) => handleTypeChange(event.target.value)}
                  className={MODAL_FIELD}
                >
                  <option value="">Todos los tipos</option>
                  {equipmentTypes.map((typeName) => (
                    <option key={typeName} value={typeName}>
                      {typeName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sched-emp" className={MODAL_LABEL}>
                  <span className="inline-flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Personal (si aplica)</span>
                  </span>
                </label>
                <select
                  id="sched-emp"
                  value={selectedEmployee}
                  onChange={(event) => handleEmployeeChange(event.target.value)}
                  className={MODAL_FIELD}
                >
                  <option value="">Todos / Solo por área</option>
                  {availableEmployees.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {equiposList.length > 0 && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(event) => setSearchFilter(event.target.value)}
                  placeholder="Filtrar por hostname, serie, marca, modelo o área..."
                  className={`${MODAL_FIELD} pl-9`}
                />
              </div>
            )}

            {equiposList.length > 0 && (
              <div>
                <label htmlFor="sched-eq" className={MODAL_LABEL}>
                  <span className="inline-flex items-center gap-1.5">
                    <Laptop className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Equipo a dar mantenimiento *</span>
                  </span>
                </label>
                <select
                  id="sched-eq"
                  required
                  disabled={!filteredEquipment.length}
                  value={selectedEq?.id || ''}
                  onChange={(event) => handleEquipmentChange(event.target.value)}
                  className={MODAL_FIELD}
                >
                  <option value="">
                    {filteredEquipment.length ? `Selecciona un equipo (${filteredEquipment.length})` : 'Sin equipos con ese filtro'}
                  </option>
                  {filteredEquipment.map((item) => (
                    <option key={item.id} value={item.id}>
                      {formatEquipmentLabel(item)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedEq && (
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 border-y border-stone-200 py-2.5 text-xs text-stone-600 dark:border-neutral-800 dark:text-neutral-400">
                <span className="font-mono font-semibold text-stone-950 dark:text-white">
                  {selectedEq.hostname || 'Sin hostname'}
                </span>
                <span>·</span>
                <span>{[selectedEq.marca, selectedEq.modelo].filter(Boolean).join(' ') || 'Sin modelo'}</span>
                <span>·</span>
                <span className="font-mono">Serie: {selectedEq.serial || 'N/A'}</span>
                <span>·</span>
                <span>{selectedEq.area || 'Sin área'}</span>
                <span>·</span>
                <span>{getEquipmentEmployeeName(selectedEq) || 'Solo área'}</span>
              </div>
            )}
          </section>

          {/* Fecha y horario */}
          <section className="space-y-3.5 border-t border-stone-200 pt-5 dark:border-neutral-800">
            <h3 className={MODAL_SECTION_TITLE}>Fecha y horario</h3>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="sched-date" className={MODAL_LABEL}>
                  Fecha seleccionada {isDateFromCalendar ? '(calendario)' : '*'}
                </label>
                <input
                  id="sched-date"
                  type="date"
                  required
                  readOnly={isDateFromCalendar}
                  value={formData.fecha_programada}
                  onChange={(event) => {
                    if (isDateFromCalendar) return;
                    setFormData({ ...formData, fecha_programada: event.target.value });
                  }}
                  className={`${MODAL_FIELD} ${isDateFromCalendar ? 'cursor-not-allowed bg-stone-100 text-stone-500 dark:bg-neutral-900' : ''}`}
                />
              </div>

              <div>
                <label htmlFor="sched-time" className={MODAL_LABEL}>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                    <span>Hora *</span>
                  </span>
                </label>
                <select
                  id="sched-time"
                  value={formData.hora_programada}
                  onChange={(event) => setFormData({ ...formData, hora_programada: event.target.value })}
                  className={MODAL_FIELD}
                >
                  {TIME_SLOTS.map((time) => (
                    <option key={time} value={time}>
                      {time} h
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Técnico y trabajo */}
          <section className="space-y-3.5 border-t border-stone-200 pt-5 dark:border-neutral-800">
            <h3 className={MODAL_SECTION_TITLE}>Técnico y actividad SGI</h3>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label htmlFor="sched-tech" className={MODAL_LABEL}>
                  Técnico asignado *
                </label>
                {technicians.length > 0 ? (
                  <select
                    id="sched-tech"
                    required
                    value={formData.tecnico_nombre}
                    onChange={(event) => setFormData({ ...formData, tecnico_nombre: event.target.value })}
                    className={MODAL_FIELD}
                  >
                    <option value="">Selecciona un técnico</option>
                    {technicians.map((technician) => (
                      <option key={technician.id || technician.nombre} value={technician.nombre}>
                        {technician.nombre}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="sched-tech"
                    required
                    value={formData.tecnico_nombre}
                    onChange={(event) => setFormData({ ...formData, tecnico_nombre: event.target.value })}
                    placeholder="Nombre del técnico responsable"
                    className={MODAL_FIELD}
                  />
                )}
              </div>

              <div>
                <label htmlFor="sched-task" className={MODAL_LABEL}>
                  Tarea SGI (R1PTI1) *
                </label>
                <select
                  id="sched-task"
                  value={formData.tarea_r1pti1}
                  onChange={(event) => setFormData({ ...formData, tarea_r1pti1: event.target.value })}
                  className={MODAL_FIELD}
                >
                  {TAREAS_R1PTI1.map((t) => (
                    <option key={t.codigo} value={t.codigo}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="sched-notes" className={MODAL_LABEL}>
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                  <span>Notas de lo que se va a realizar</span>
                </span>
              </label>
              <textarea
                id="sched-notes"
                rows={2}
                value={formData.observaciones_equipo}
                onChange={(event) => setFormData({ ...formData, observaciones_equipo: event.target.value })}
                placeholder="Ej. Limpieza interna, cambio de pasta térmica, revisión de disco..."
                className={`${MODAL_FIELD} resize-y`}
              />
            </div>

            {/* Interruptor limpio de notificación por correo */}
            <div className="border-t border-stone-200 pt-4 dark:border-neutral-800">
              <label className={`flex items-start gap-3 select-none ${hasAssignedEmployee ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
                <span className="relative mt-0.5 inline-flex shrink-0 items-center">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-checked={hasAssignedEmployee && Boolean(formData.enviar_correo)}
                    checked={hasAssignedEmployee && Boolean(formData.enviar_correo)}
                    disabled={!hasAssignedEmployee}
                    onChange={(event) => setFormData({ ...formData, enviar_correo: event.target.checked })}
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
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-stone-900 dark:text-neutral-100">
                    Enviar correo de confirmación al usuario asignado
                  </span>
                  <span className="mt-0.5 block text-xs text-stone-500 dark:text-neutral-400">
                    {hasAssignedEmployee
                      ? 'Recibirá los detalles de la cita y enlaces para confirmar o solicitar cambio de horario.'
                      : 'Este equipo está asignado solo por área o sin usuario; no se enviará correo.'}
                  </span>
                </span>
              </label>
            </div>
          </section>
        </div>

        <ModalFooter>
          <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
            Cancelar
          </button>
          <button type="submit" className={MODAL_BTN_PRIMARY}>
            <Check className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>{existingSchedule ? 'Guardar cambios' : 'Agendar'}</span>
          </button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
