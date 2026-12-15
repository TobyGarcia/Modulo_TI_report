import React, { useEffect, useState } from 'react';
import { Calendar, CalendarPlus, CheckCircle2, Edit3, Save, X } from 'lucide-react';
import Modal from './ui/Modal';
import { MONTH_NAMES, TAREAS_R1PTI1 } from '../utils/programaAnualCalendar';

function formatDisplayDate(iso) {
  if (!iso) return 'N/A';
  const [y, m, d] = String(iso).split('T')[0].split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

export default function ProgramaAnualCellModal({
  isOpen,
  onClose,
  anio,
  base = 'PERU',
  categoria,
  mes,
  weekInfo,
  cellData,
  planData,
  realData,
  onSaveCell,
  onScheduleInCalendar,
  onEditMaintenance,
  saving = false
}) {
  const [planTarea, setPlanTarea] = useState('');
  const [realManual, setRealManual] = useState('');
  const [notas, setNotas] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setPlanTarea(cellData?.plan_tarea ? String(cellData.plan_tarea) : '');
    setRealManual(cellData?.real_tarea_manual ? String(cellData.real_tarea_manual) : '');
    setNotas(cellData?.notas ? String(cellData.notas) : '');
  }, [isOpen, cellData, categoria?.id, mes, weekInfo?.semana]);

  if (!isOpen || !categoria || !weekInfo) return null;

  const plannedList = planData?.mantenimientos || [];
  const completedList = realData?.mantenimientos || [];
  const monthLabel = MONTH_NAMES[(mes || 1) - 1] || `Mes ${mes}`;
  const catCode = categoria.codigo_r1pti1 || `TI-${String(categoria.id).padStart(2, '0')}`;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSaveCell({
      anio,
      base,
      tipo_equipo_id: categoria.id,
      mes,
      semana: weekInfo.semana,
      plan_tarea: planTarea || null,
      real_tarea_manual: realManual.trim() || null,
      notas: notas.trim() || null
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel={`Celda ${categoria.nombre} ${monthLabel} Semana ${weekInfo.semana}`}
      className="w-full max-w-xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-stone-200"
    >
      {/* Header */}
      <div className="bg-black text-white px-5 py-4 flex items-center justify-between border-b-2 border-[#FEC926]">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-[#FEC926] text-black text-[11px] font-extrabold font-mono">
              {catCode}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-stone-800 text-amber-300 border border-amber-500/40 text-[10px] font-extrabold uppercase">
              Base {base}
            </span>
            <h3 className="text-sm font-bold text-white">{categoria.nombre}</h3>
          </div>
          <p className="text-xs text-stone-300 mt-1">
            {monthLabel} {anio} · Semana {weekInfo.semana} ({formatDisplayDate(weekInfo.startDate)} – {formatDisplayDate(weekInfo.endDate)})
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition-colors"
          aria-label="Cerrar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto no-scrollbar">
        {/* Selector de Tarea Planificada (P) */}
        <div>
          <label className="block text-xs font-bold text-black mb-2">
            Tarea Planificada (P) — SGI R1PTI1
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPlanTarea('')}
              className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-all ${
                planTarea === ''
                  ? 'bg-black text-[#FEC926] border-black shadow-sm'
                  : 'bg-stone-50 text-stone-600 border-stone-200 hover:border-stone-400'
              }`}
            >
              Sin planificar (vacío)
            </button>
            {TAREAS_R1PTI1.map((t) => (
              <button
                key={t.codigo}
                type="button"
                onClick={() => setPlanTarea(t.codigo)}
                className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-all ${
                  planTarea === t.codigo
                    ? 'bg-[#FEC926] text-black border-[#E5B217] font-bold shadow-sm'
                    : 'bg-white text-stone-700 border-stone-200 hover:border-[#E5B217]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Override manual de R */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-black mb-1">
              Real manual (R) <span className="font-normal text-stone-500">(opcional)</span>
            </label>
            <input
              type="text"
              maxLength={20}
              value={realManual}
              onChange={(e) => setRealManual(e.target.value)}
              placeholder={completedList.length > 0 ? `Auto: ${completedList.length}` : 'Ej. 1, 2, OK'}
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-[#FEC926] focus:border-black outline-none text-black"
            />
            <p className="text-[10px] text-stone-500 mt-1">
              Si se deja vacío, se calcula automáticamente de mantenimientos completados.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-black mb-1">
              Notas de celda
            </label>
            <textarea
              rows={2}
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              placeholder="Observaciones de la semana..."
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-[#FEC926] focus:border-black outline-none text-black resize-none"
            />
          </div>
        </div>

        {/* Citas programadas en esta semana (Plan derivado del Calendario) */}
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-black flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#8A6500]" />
              Citas programadas en esta semana ({plannedList.length})
            </span>
          </div>
          {plannedList.length === 0 ? (
            <p className="text-xs text-stone-500 italic">
              No hay citas agendadas en el calendario para esta categoría en esta semana.
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-40 overflow-y-auto no-scrollbar">
              {plannedList.map((m) => {
                const isPending = String(m.estado || '').toLowerCase() === 'programado';
                return (
                  <li key={`plan-${m.id}`} className="text-xs bg-white p-2 rounded-lg border border-amber-200 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold font-mono text-black">{m.hostname || 'Equipo'}</span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                            isPending
                              ? 'bg-amber-100 text-[#8A6500]'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isPending ? 'Pendiente' : 'Completado'}
                        </span>
                        {m.tarea_r1pti1 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                            T{m.tarea_r1pti1}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-stone-600 mt-0.5">
                        {formatDisplayDate(m.fecha_programada)}
                        {m.hora_programada ? ` · ${m.hora_programada}` : ''}
                        {m.tecnico_nombre ? ` · ${m.tecnico_nombre}` : ''}
                      </p>
                    </div>
                    {onEditMaintenance && (
                      <button
                        type="button"
                        onClick={() => onEditMaintenance(m)}
                        className="px-2.5 py-1.5 rounded-lg bg-black hover:bg-stone-800 text-[#FEC926] text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Editar / Reprogramar</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Mantenimientos completados en esa semana */}
        <div className="bg-stone-50 border border-stone-200 rounded-xl p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-black flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#8A6500]" />
              Mantenimientos completados esta semana ({completedList.length})
            </span>
          </div>
          {completedList.length === 0 ? (
            <p className="text-xs text-stone-500 italic">
              No hay mantenimientos completados registrados en esta categoría para esta semana.
            </p>
          ) : (
            <ul className="space-y-1.5 max-h-32 overflow-y-auto no-scrollbar">
              {completedList.map((m) => (
                <li key={m.id} className="text-xs bg-white p-2 rounded-lg border border-stone-200 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-bold font-mono text-black">{m.hostname || 'Equipo'}</span>
                    <span className="text-stone-500 ml-1.5">· {m.tecnico_nombre || 'TI'}</span>
                    {m.trabajo_realizado && (
                      <p className="text-[11px] text-stone-600 truncate">{m.trabajo_realizado}</p>
                    )}
                  </div>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-[#8A6500] shrink-0">
                    {formatDisplayDate(m.fecha_realizado || m.fecha_programada)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
          <button
            type="button"
            onClick={() => onScheduleInCalendar(categoria, weekInfo.startDate)}
            className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-[#FEC926] text-[#8A6500] hover:text-black border border-amber-300 text-xs font-bold flex items-center gap-1.5 transition-colors"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Agendar en Calendario</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-100 text-xs font-bold transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-black hover:bg-stone-800 text-[#FEC926] text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Guardando...' : 'Guardar Celda'}</span>
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
