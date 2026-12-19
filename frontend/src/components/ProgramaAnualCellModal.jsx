import React, { useEffect, useState } from 'react';
import { Calendar, CalendarPlus, CheckCircle2, Edit3, Save } from 'lucide-react';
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
      titleId="programa-anual-cell-title"
      className={`${MODAL_PANEL} max-w-xl`}
    >
      <ModalHeader
        title={`${catCode} · ${categoria.nombre}`}
        titleId="programa-anual-cell-title"
        subtitle={`Base ${base} · ${monthLabel} ${anio} · Semana ${weekInfo.semana} (${formatDisplayDate(weekInfo.startDate)} – ${formatDisplayDate(weekInfo.endDate)})`}
        icon={Calendar}
        onClose={onClose}
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Selector de Tarea Planificada (P) */}
          <section className="space-y-2.5">
            <h3 className={MODAL_SECTION_TITLE}>Tarea planificada (P) — SGI R1PTI1</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPlanTarea('')}
                className={`cursor-pointer rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                  planTarea === ''
                    ? 'border-stone-950 bg-[#111112] font-semibold text-white dark:border-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                    : 'border-stone-200 bg-white font-medium text-stone-700 hover:border-stone-400 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-300 dark:hover:border-neutral-600'
                }`}
              >
                Sin planificar (vacío)
              </button>
              {TAREAS_R1PTI1.map((t) => (
                <button
                  key={t.codigo}
                  type="button"
                  onClick={() => setPlanTarea(t.codigo)}
                  className={`cursor-pointer rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                    planTarea === t.codigo
                      ? 'border-[#FEC926] bg-[#FAF7EA] font-semibold text-stone-950 dark:border-[#FEC926] dark:bg-[#FEC926]/15 dark:text-[#FEC926]'
                      : 'border-stone-200 bg-white font-medium text-stone-700 hover:border-stone-400 dark:border-neutral-800 dark:bg-[#1b1b1e] dark:text-neutral-300 dark:hover:border-neutral-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </section>

          {/* Override manual de R y notas */}
          <div className="grid grid-cols-1 gap-4 border-t border-stone-200 pt-4 sm:grid-cols-2 dark:border-neutral-800">
            <div>
              <label htmlFor="cell-real-manual" className={MODAL_LABEL}>
                Real manual (R) <span className="font-normal text-stone-400">(opcional)</span>
              </label>
              <input
                id="cell-real-manual"
                type="text"
                maxLength={20}
                value={realManual}
                onChange={(e) => setRealManual(e.target.value)}
                placeholder={completedList.length > 0 ? `Auto: ${completedList.length}` : 'Ej. 1, 2, OK'}
                className={MODAL_FIELD}
              />
              <p className="mt-1 text-[11px] text-stone-500 dark:text-neutral-400">
                Si se deja vacío, se calcula automáticamente con los completados.
              </p>
            </div>

            <div>
              <label htmlFor="cell-notas" className={MODAL_LABEL}>
                Notas de celda
              </label>
              <textarea
                id="cell-notas"
                rows={2}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Observaciones de la semana..."
                className={`${MODAL_FIELD} resize-none`}
              />
            </div>
          </div>

          {/* Citas programadas */}
          <section className="space-y-2 border-t border-stone-200 pt-4 dark:border-neutral-800">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-white">
                <Calendar className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
                <span>Citas programadas esta semana</span>
              </h3>
              <span className="font-mono text-xs tabular-nums text-stone-400">{plannedList.length}</span>
            </div>

            {plannedList.length === 0 ? (
              <p className="py-2 text-xs text-stone-500 dark:text-neutral-400">
                No hay citas agendadas para esta categoría en esta semana.
              </p>
            ) : (
              <ul className="max-h-40 divide-y divide-stone-100 overflow-y-auto dark:divide-neutral-800/80">
                {plannedList.map((m) => {
                  const isPending = String(m.estado || '').toLowerCase() === 'programado';
                  return (
                    <li key={`plan-${m.id}`} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono font-semibold text-stone-950 dark:text-white">{m.hostname || 'Equipo'}</span>
                          <span className={`font-medium ${isPending ? 'text-[#855C00] dark:text-[#FEC926]' : 'text-emerald-700 dark:text-emerald-400'}`}>
                            · {isPending ? 'Pendiente' : 'Completado'}
                          </span>
                          {m.tarea_r1pti1 && (
                            <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
                              · T{m.tarea_r1pti1}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] tabular-nums text-stone-500 dark:text-neutral-400">
                          {formatDisplayDate(m.fecha_programada)}
                          {m.hora_programada ? ` · ${m.hora_programada}` : ''}
                          {m.tecnico_nombre ? ` · ${m.tecnico_nombre}` : ''}
                        </p>
                      </div>
                      {onEditMaintenance && (
                        <button
                          type="button"
                          onClick={() => onEditMaintenance(m)}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-stone-300 px-2.5 py-1.5 text-[11px] font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-white/[0.06]"
                        >
                          <Edit3 className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Mantenimientos completados */}
          <section className="space-y-2 border-t border-stone-200 pt-4 dark:border-neutral-800">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-white">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} aria-hidden="true" />
                <span>Completados esta semana</span>
              </h3>
              <span className="font-mono text-xs tabular-nums text-stone-400">{completedList.length}</span>
            </div>

            {completedList.length === 0 ? (
              <p className="py-2 text-xs text-stone-500 dark:text-neutral-400">
                No hay mantenimientos completados registrados en esta semana.
              </p>
            ) : (
              <ul className="max-h-32 divide-y divide-stone-100 overflow-y-auto dark:divide-neutral-800/80">
                {completedList.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-stone-950 dark:text-white">{m.hostname || 'Equipo'}</span>
                      <span className="ml-1.5 text-stone-500 dark:text-neutral-400">· {m.tecnico_nombre || 'TI'}</span>
                      {m.trabajo_realizado && (
                        <p className="truncate text-[11px] text-stone-500 dark:text-neutral-400">{m.trabajo_realizado}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-stone-500 dark:text-neutral-400">
                      {formatDisplayDate(m.fecha_realizado || m.fecha_programada)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <ModalFooter className="justify-between">
          <button
            type="button"
            onClick={() => onScheduleInCalendar(categoria, weekInfo.startDate)}
            className={MODAL_BTN_SECONDARY}
          >
            <CalendarPlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Agendar en calendario</span>
          </button>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
              Cancelar
            </button>
            <button type="submit" disabled={saving} className={MODAL_BTN_PRIMARY}>
              <Save className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{saving ? 'Guardando…' : 'Guardar celda'}</span>
            </button>
          </div>
        </ModalFooter>
      </form>
    </Modal>
  );
}
