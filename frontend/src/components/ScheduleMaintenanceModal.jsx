import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Check, Clock, FileText, Laptop, Search, User, X } from 'lucide-react';
import Modal from './ui/Modal';
import { useDialog } from './ui/DialogProvider';

const TIME_SLOTS = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'];

const UNASSIGNED_LABELS = new Set(['sin asignar', 'no asignado', 'no asignado (resguardo)', 'resguardo']);

const normalizeText = (value) => String(value || '').trim().toLowerCase();

const getEquipmentEmployeeName = (item) => {
  const name = (item?.empleado_nombre || item?.personal_asignado || '').trim();
  if (!name || UNASSIGNED_LABELS.has(name.toLowerCase())) return '';
  return name;
};

const formatEquipmentLabel = (item) => {
  const host = item.hostname || 'Sin hostname';
  const serial = item.serial || 'Sin serie';
  const model = [item.marca, item.modelo].filter(Boolean).join(' ');
  return model ? `${host} · ${model} · ${serial}` : `${host} · ${serial}`;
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
  existingSchedule = null,
}) {
  const dialog = useDialog();
  const [selectedEq, setSelectedEq] = useState(null);
  const [selectedEmployee, setSelectedEmployee] = useState('');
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
  });

  // Mapa de empleados por nombre normalizado e ID para emparejar equipos de forma fiable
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

  const assignedEmployees = useMemo(() => {
    const names = new Map();
    employees.forEach((emp) => {
      const name = emp?.nombre?.trim();
      if (name) names.set(normalizeText(name), name);
    });
    equiposList.forEach((item) => {
      const name = getEquipmentEmployeeName(item);
      if (name && !names.has(normalizeText(name))) {
        names.set(normalizeText(name), name);
      }
    });
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'es'));
  }, [employees, equiposList]);

  const matchesSelectedEmployee = (item, empName) => {
    if (!empName) return false;
    const targetName = normalizeText(empName);
    const targetId = employeeIdByName.get(targetName);
    if (targetId != null && item?.empleado_id != null && Number(item.empleado_id) === targetId) {
      return true;
    }
    return normalizeText(getEquipmentEmployeeName(item)) === targetName;
  };

  const employeeEquipment = useMemo(() => {
    if (!selectedEmployee) return [];
    return equiposList.filter((item) => matchesSelectedEmployee(item, selectedEmployee));
  }, [equiposList, selectedEmployee, employeeIdByName]);

  const otherEquipment = useMemo(() => {
    if (!selectedEmployee) return equiposList;
    const assignedIds = new Set(employeeEquipment.map((item) => item.id));
    return equiposList.filter((item) => !assignedIds.has(item.id));
  }, [equiposList, selectedEmployee, employeeEquipment]);

  const filterByTerm = (list) => {
    const term = searchFilter.trim().toLowerCase();
    if (!term) return list;
    return list.filter((item) =>
      [
        item.hostname,
        item.serial,
        item.marca,
        item.modelo,
        item.area,
        getEquipmentEmployeeName(item),
      ].some((value) => String(value || '').toLowerCase().includes(term))
    );
  };

  const filteredEmployeeEquipment = useMemo(() => filterByTerm(employeeEquipment), [employeeEquipment, searchFilter]);
  const filteredOtherEquipment = useMemo(() => filterByTerm(otherEquipment), [otherEquipment, searchFilter]);
  const totalFilteredCount = filteredEmployeeEquipment.length + filteredOtherEquipment.length;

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

    setSelectedEmployee(getEquipmentEmployeeName(initialEquipment));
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
    });
  }, [isOpen, equipment?.id, existingSchedule?.id, initialDate, equiposList, technicians, currentUser?.nombre]);

  const selectEmployee = (name) => {
    setSelectedEmployee(name);
    setSearchFilter('');
    if (!name) {
      return;
    }
    const nextEquipment = equiposList.find((item) => matchesSelectedEmployee(item, name)) || null;
    setSelectedEq(nextEquipment);
    setFormData((current) => ({ ...current, equipo_id: nextEquipment?.id || '' }));
  };

  const selectEquipment = (id) => {
    const nextEquipment = equiposList.find((item) => Number(item.id) === Number(id)) || null;
    setSelectedEq(nextEquipment);
    if (nextEquipment) {
      const owner = getEquipmentEmployeeName(nextEquipment);
      setSelectedEmployee(owner);
    }
    setFormData((current) => ({ ...current, equipo_id: nextEquipment?.id || '' }));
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
      overlayClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4 animate-fade-in"
      className="w-full sm:max-w-2xl max-h-[94vh] overflow-hidden bg-white shadow-2xl sm:rounded-2xl border border-amber-200/70 flex flex-col rounded-t-3xl"
    >
      <div className="bg-[#1c1917] px-4 py-4 text-white flex justify-between items-center shrink-0 border-b border-amber-900/40">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-[#e6b520] text-black">
            <Calendar className="w-4 h-4 stroke-[2.5]" />
          </div>
          <div>
            <h2 id="schedule-modal-title" className="font-bold text-base">
              {existingSchedule ? 'Reprogramar mantenimiento preventivo' : 'Programar mantenimiento preventivo'}
            </h2>
            <p className="text-[11px] text-amber-200">Disponible de 09:00 a 16:00 h</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 -mr-1 rounded-lg text-amber-200 hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-[#e6b520] outline-none"
          aria-label="Cerrar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="overflow-y-auto p-4 sm:p-6 space-y-5">
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 sm:p-4 space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-amber-950">
            1. Persona y equipo para mantenimiento
          </p>

          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-amber-700" />
            <input
              type="text"
              value={searchFilter}
              onChange={(event) => setSearchFilter(event.target.value)}
              placeholder="Buscar equipo por hostname, serie, marca, modelo, área o persona..."
              className="w-full rounded-xl border border-amber-200 bg-white py-2 pl-8 pr-3 text-xs text-stone-900 focus:ring-2 focus:ring-amber-600 outline-none"
            />
            {searchFilter && (
              <div className="mt-1 text-[11px] text-amber-900">
                {totalFilteredCount} equipo(s) encontrado(s)
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-800">
                <User className="inline w-3.5 h-3.5 mr-1 text-amber-800" />
                Persona asignada (opcional)
              </label>
              <select
                value={selectedEmployee}
                onChange={(event) => selectEmployee(event.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-white p-2.5 text-sm text-stone-900 focus:ring-2 focus:ring-amber-600 outline-none"
              >
                <option value="">Todos los equipos / Sin filtro</option>
                {assignedEmployees.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-800">
                <Laptop className="inline w-3.5 h-3.5 mr-1 text-amber-800" />
                Equipo a dar mantenimiento *
              </label>
              <select
                required
                disabled={!equiposList.length}
                value={selectedEq?.id || ''}
                onChange={(event) => selectEquipment(event.target.value)}
                className="w-full rounded-xl border border-amber-200 bg-white p-2.5 text-sm text-stone-900 disabled:cursor-not-allowed disabled:bg-stone-100 focus:ring-2 focus:ring-amber-600 outline-none"
              >
                <option value="">
                  {equiposList.length ? 'Selecciona un equipo' : 'No hay equipos registrados'}
                </option>
                {selectedEmployee && filteredEmployeeEquipment.length > 0 && (
                  <optgroup label={`Equipos asignados a ${selectedEmployee}`}>
                    {filteredEmployeeEquipment.map((item) => (
                      <option key={item.id} value={item.id}>
                        {formatEquipmentLabel(item)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {filteredOtherEquipment.length > 0 && (
                  <optgroup label={selectedEmployee ? 'Otros equipos del inventario' : 'Todos los equipos'}>
                    {filteredOtherEquipment.map((item) => {
                      const owner = getEquipmentEmployeeName(item);
                      return (
                        <option key={item.id} value={item.id}>
                          {formatEquipmentLabel(item)}{owner ? ` (${owner})` : ' (Sin asignar)'}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {selectedEmployee && employeeEquipment.length === 0 && (
            <p className="text-xs text-amber-900">
              {selectedEmployee} no tiene equipos asignados directamente; puedes elegir otro equipo en la lista.
            </p>
          )}
        </div>

        {selectedEq && (
          <div className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700 flex flex-wrap items-center gap-x-2 gap-y-1">
            <b className="text-stone-950">{selectedEq.hostname || 'Equipo sin hostname'}</b>
            <span>·</span>
            <span>{[selectedEq.marca, selectedEq.modelo].filter(Boolean).join(' ') || 'Sin modelo'}</span>
            <span>·</span>
            <span>Serie: {selectedEq.serial || 'N/A'}</span>
            <span>·</span>
            <span>Área: {selectedEq.area || 'Sin área'}</span>
            <span>·</span>
            <span>Persona: {getEquipmentEmployeeName(selectedEq) || 'Sin asignar (Resguardo)'}</span>
          </div>
        )}

        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-stone-700 mb-3">
            2. Fecha y horario
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-800">Día *</label>
              <input
                type="date"
                required
                value={formData.fecha_programada}
                onChange={(event) => setFormData({ ...formData, fecha_programada: event.target.value })}
                className="w-full rounded-xl border border-stone-300 p-2.5 text-sm text-stone-900 focus:ring-2 focus:ring-amber-600 outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-800">
                <Clock className="inline w-3.5 h-3.5 mr-1 text-amber-800" />
                Hora *
              </label>
              <select
                value={formData.hora_programada}
                onChange={(event) => setFormData({ ...formData, hora_programada: event.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white p-2.5 text-sm text-stone-900 focus:ring-2 focus:ring-amber-600 outline-none"
              >
                {TIME_SLOTS.map((time) => (
                  <option key={time} value={time}>
                    {time} h
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-stone-700">
            3. Técnico y trabajo a realizar
          </p>
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-800">Técnico asignado *</label>
            {technicians.length > 0 ? (
              <select
                required
                value={formData.tecnico_nombre}
                onChange={(event) => setFormData({ ...formData, tecnico_nombre: event.target.value })}
                className="w-full rounded-xl border border-stone-300 bg-white p-2.5 text-sm text-stone-900 focus:ring-2 focus:ring-amber-600 outline-none"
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
                required
                value={formData.tecnico_nombre}
                onChange={(event) => setFormData({ ...formData, tecnico_nombre: event.target.value })}
                placeholder="Nombre del técnico responsable"
                className="w-full rounded-xl border border-stone-300 p-2.5 text-sm text-stone-900 focus:ring-2 focus:ring-amber-600 outline-none"
              />
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-800">
              <FileText className="inline w-3.5 h-3.5 mr-1 text-amber-800" />
              Notas de lo que se va a realizar
            </label>
            <textarea
              rows={2}
              value={formData.observaciones_equipo}
              onChange={(event) => setFormData({ ...formData, observaciones_equipo: event.target.value })}
              placeholder="Ej. Limpieza interna, cambio de pasta térmica, revisión de disco, actualización de sistema..."
              className="w-full rounded-xl border border-stone-300 p-2.5 text-sm text-stone-900 focus:ring-2 focus:ring-amber-600 outline-none resize-y"
            />
          </div>
        </div>

        <div className="sticky bottom-0 flex flex-col-reverse gap-2 border-t border-stone-200 bg-white pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-stone-100 px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-200 focus-visible:ring-2 focus-visible:ring-amber-600 outline-none"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1c1917] px-4 py-2.5 text-sm font-bold text-[#e6b520] hover:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-amber-600 outline-none"
          >
            <Check className="w-4 h-4" />
            {existingSchedule ? 'Guardar cambios' : 'Agendar preventivo'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
