import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Clock,
  Plus,
  CheckCircle,
  X,
  Filter,
  RotateCcw,
} from 'lucide-react';

export default function CalendarView({ mantenimientos, equipos = [], onSelectDate, onSelectMaintenance }) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [statusFilter, setStatusFilter] = useState('todos'); // todos | pendientes | hechos | cancelados
  const [equipoFilter, setEquipoFilter] = useState('');
  const [baseFilter, setBaseFilter] = useState('');
  const [empresaFilter, setEmpresaFilter] = useState('');

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const monthNames = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ];

  const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

  const handlePrevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const handleNextMonth = () => setCurrentDate(new Date(year, month + 1, 1));
  const handleToday = () => setCurrentDate(new Date());

  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);
  const daysInMonth = lastDayOfMonth.getDate();

  let startingDayOfWeek = firstDayOfMonth.getDay() - 1;
  if (startingDayOfWeek === -1) startingDayOfWeek = 6;

  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const blankDays = Array.from({ length: startingDayOfWeek }, (_, i) => i);

  const safeMantenimientos = Array.isArray(mantenimientos) ? mantenimientos : [];
  const safeEquipos = Array.isArray(equipos) ? equipos : [];

  const equipoMap = useMemo(() => {
    const map = new Map();
    safeEquipos.forEach((eq) => {
      if (eq?.id != null) map.set(Number(eq.id), eq);
    });
    return map;
  }, [safeEquipos]);

  const getMaintMeta = (m) => {
    const eq = equipoMap.get(Number(m?.equipo_id));
    const hostname = m?.hostname || eq?.hostname || 'Equipo';
    const serial = m?.serial || eq?.serial || '';
    const empresa = (m?.equipo_empresa || eq?.empresa || '').trim();
    const base = (m?.equipo_base || eq?.base_nombre || eq?.ciudad || '').trim();
    return { eq, hostname, serial, empresa, base };
  };

  const { equipoOptions, baseOptions, empresaOptions } = useMemo(() => {
    const eqMap = new Map();
    const bases = new Set();
    const empresas = new Set();

    safeEquipos.forEach((eq) => {
      if (eq?.id != null) {
        const label = `${eq.hostname || 'Sin hostname'}${eq.serial ? ` · ${eq.serial}` : ''}`;
        eqMap.set(String(eq.id), label);
      }
      const base = (eq?.base_nombre || eq?.ciudad || '').trim();
      if (base) bases.add(base);
      const emp = (eq?.empresa || '').trim();
      if (emp) empresas.add(emp);
    });

    safeMantenimientos.forEach((m) => {
      const meta = getMaintMeta(m);
      if (m?.equipo_id != null && !eqMap.has(String(m.equipo_id))) {
        eqMap.set(String(m.equipo_id), `${meta.hostname}${meta.serial ? ` · ${meta.serial}` : ''}`);
      }
      if (meta.base) bases.add(meta.base);
      if (meta.empresa) empresas.add(meta.empresa);
    });

    return {
      equipoOptions: [...eqMap.entries()].sort((a, b) => a[1].localeCompare(b[1], 'es')),
      baseOptions: [...bases].sort((a, b) => a.localeCompare(b, 'es')),
      empresaOptions: [...empresas].sort((a, b) => a.localeCompare(b, 'es')),
    };
  }, [safeEquipos, safeMantenimientos, equipoMap]);

  const filteredByCriteria = useMemo(() => {
    return safeMantenimientos.filter((m) => {
      if (!m) return false;
      const meta = getMaintMeta(m);

      if (statusFilter === 'pendientes' && m.estado !== 'programado') return false;
      if (statusFilter === 'hechos' && !['completado', 'realizado'].includes(m.estado)) return false;
      if (statusFilter === 'cancelados' && m.estado !== 'cancelado') return false;

      if (equipoFilter && String(m.equipo_id) !== equipoFilter) return false;
      if (baseFilter && meta.base !== baseFilter) return false;
      if (empresaFilter && meta.empresa !== empresaFilter) return false;

      return true;
    });
  }, [safeMantenimientos, equipoMap, statusFilter, equipoFilter, baseFilter, empresaFilter]);

  const monthStats = useMemo(() => {
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
    let hechos = 0;
    let pendientes = 0;

    filteredByCriteria.forEach((m) => {
      const dateStr = String(m.fecha_programada || m.fecha_realizado || '').split('T')[0];
      if (!dateStr.startsWith(monthPrefix)) return;
      if (['completado', 'realizado'].includes(m.estado)) hechos += 1;
      else if (m.estado === 'programado') pendientes += 1;
    });

    return { hechos, pendientes };
  }, [filteredByCriteria, year, month]);

  const hasActiveFilters = Boolean(statusFilter !== 'todos' || equipoFilter || baseFilter || empresaFilter);

  const resetFilters = () => {
    setStatusFilter('todos');
    setEquipoFilter('');
    setBaseFilter('');
    setEmpresaFilter('');
  };

  const getMantenimientosForDay = (dayNum) => {
    const dayStr = String(dayNum).padStart(2, '0');
    const monthStr = String(month + 1).padStart(2, '0');
    const targetDateStr = `${year}-${monthStr}-${dayStr}`;

    return filteredByCriteria.filter((m) => {
      if (m.fecha_programada) {
        return String(m.fecha_programada).split('T')[0] === targetDateStr;
      }
      if (m.fecha_realizado) {
        return String(m.fecha_realizado).split('T')[0] === targetDateStr;
      }
      return false;
    });
  };

  const todayObj = new Date();
  const isToday = (dayNum) =>
    dayNum === todayObj.getDate() &&
    month === todayObj.getMonth() &&
    year === todayObj.getFullYear();

  const selectClass =
    'rounded-md border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-900 outline-none transition-colors focus:border-stone-950 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-100 dark:focus:border-[#FEC926]';

  return (
    <div className="space-y-4 overflow-hidden rounded-lg border border-stone-200 bg-white p-4 sm:p-5 dark:border-neutral-800 dark:bg-[#141416]">
      {/* Barra superior del calendario */}
      <div className="flex flex-col justify-between gap-3 border-b border-stone-200 pb-4 sm:flex-row sm:items-center dark:border-neutral-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-stone-950 dark:text-white">
              {monthNames[month]} <span className="font-mono text-stone-500 dark:text-[#FEC926]">{year}</span>
            </h2>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                <CheckCircle className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono tabular-nums">{monthStats.hechos}</span> hechos
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-[#FEC926]">
                <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-mono tabular-nums">{monthStats.pendientes}</span> pendientes
              </span>
            </div>
          </div>
          <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">
            Haz clic en cualquier día para agendar o en una cita para editarla
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Seleccionar mes"
            value={month}
            onChange={(e) => setCurrentDate(new Date(year, parseInt(e.target.value, 10), 1))}
            className={selectClass}
          >
            {monthNames.map((mName, idx) => (
              <option key={idx} value={idx}>{mName}</option>
            ))}
          </select>

          <select
            aria-label="Seleccionar año"
            value={year}
            onChange={(e) => setCurrentDate(new Date(parseInt(e.target.value, 10), month, 1))}
            className={`${selectClass} font-mono`}
          >
            {[year - 1, year, year + 1, year + 2].map((yVal) => (
              <option key={yVal} value={yVal}>{yVal}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleToday}
            className="inline-flex h-[34px] cursor-pointer items-center rounded-md border border-stone-300 bg-white px-3 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
          >
            Hoy
          </button>

          <div className="inline-flex items-center rounded-md border border-stone-300 bg-white dark:border-neutral-700 dark:bg-transparent">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="inline-flex h-[32px] w-8 cursor-pointer items-center justify-center rounded-l-md text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
              title="Mes anterior"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              className="inline-flex h-[32px] w-8 cursor-pointer items-center justify-center rounded-r-md border-l border-stone-200 text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-white/[0.06] dark:hover:text-white"
              title="Mes siguiente"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Filtros del calendario */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
              <Filter className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Estado</span>
            </span>
            {[
              { id: 'todos', label: 'Todos' },
              { id: 'pendientes', label: 'Pendientes' },
              { id: 'hechos', label: 'Hechos' },
              { id: 'cancelados', label: 'Cancelados' },
            ].map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-[#111112] font-semibold text-white dark:bg-[#FEC926] dark:text-neutral-950'
                      : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-100 hover:text-stone-950 dark:border-neutral-800 dark:bg-transparent dark:text-neutral-400 dark:hover:bg-white/[0.06] dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            value={equipoFilter}
            onChange={(e) => setEquipoFilter(e.target.value)}
            aria-label="Filtrar por equipo"
            className={`w-full ${selectClass}`}
          >
            <option value="">Todos los equipos</option>
            {equipoOptions.map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>

          <select
            value={baseFilter}
            onChange={(e) => setBaseFilter(e.target.value)}
            aria-label="Filtrar por base"
            className={`w-full ${selectClass}`}
          >
            <option value="">Todas las bases</option>
            {baseOptions.map((base) => (
              <option key={base} value={base}>{base}</option>
            ))}
          </select>

          <select
            value={empresaFilter}
            onChange={(e) => setEmpresaFilter(e.target.value)}
            aria-label="Filtrar por empresa"
            className={`w-full ${selectClass}`}
          >
            <option value="">Todas las empresas</option>
            {empresaOptions.map((empresa) => (
              <option key={empresa} value={empresa}>{empresa}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Cuadrícula del calendario */}
      <div className="overflow-x-auto pb-1 no-scrollbar">
        <div className="min-w-[660px] overflow-hidden rounded-lg border border-stone-200 dark:border-neutral-800">
          <div className="grid grid-cols-7 border-b border-stone-200 bg-[#FAFAF8] text-center text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:bg-[#111113] dark:text-neutral-400">
            {dayNames.map((d, idx) => (
              <div key={idx} className={`py-2.5 ${idx >= 5 ? 'text-stone-400 dark:text-neutral-500' : ''}`}>
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-px bg-stone-200 dark:bg-neutral-800">
            {blankDays.map((_, idx) => (
              <div key={`blank-${idx}`} className="h-28 bg-[#FAFAF8]/70 sm:h-32 dark:bg-[#111113]/80" />
            ))}

            {daysArray.map((dayNum) => {
              const maintsForDay = getMantenimientosForDay(dayNum);
              const isCurrentDay = isToday(dayNum);

              const monthStr = String(month + 1).padStart(2, '0');
              const dayStr = String(dayNum).padStart(2, '0');
              const dateFormattedStr = `${year}-${monthStr}-${dayStr}`;

              return (
                <div
                  key={`day-${dayNum}`}
                  className={`group flex h-28 flex-col justify-between p-1.5 transition-colors sm:h-32 ${
                    isCurrentDay
                      ? 'bg-[#FEC926]/[0.08] dark:bg-[#FEC926]/[0.07]'
                      : 'bg-white hover:bg-stone-50/70 dark:bg-[#141416] dark:hover:bg-[#18181b]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-semibold ${
                        isCurrentDay
                          ? 'bg-[#FEC926] text-neutral-950'
                          : 'text-stone-700 dark:text-neutral-300'
                      }`}
                    >
                      {dayNum}
                    </span>

                    <button
                      type="button"
                      onClick={() => onSelectDate(dateFormattedStr)}
                      className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-stone-400 opacity-0 transition-opacity hover:bg-stone-200/70 hover:text-stone-950 group-hover:opacity-100 dark:text-neutral-500 dark:hover:bg-white/[0.08] dark:hover:text-white"
                      title="Agendar en este día"
                      aria-label={`Agendar mantenimiento el ${dateFormattedStr}`}
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>

                  <div className="my-1 flex-1 space-y-1 overflow-y-auto pr-0.5 no-scrollbar">
                    {maintsForDay.map((m) => {
                      const isCancelado = m.estado === 'cancelado';
                      const isProgramado = m.estado === 'programado';
                      const isHecho = ['completado', 'realizado'].includes(m.estado);

                      return (
                        <button
                          type="button"
                          key={m.id}
                          onClick={() => onSelectMaintenance(m)}
                          className={`block w-full cursor-pointer rounded border-l-2 px-1.5 py-1 text-left text-[10px] leading-tight transition-colors ${
                            isCancelado
                              ? 'border-red-500 bg-red-50/70 text-red-700 line-through opacity-75 hover:bg-red-100/80 dark:bg-red-950/30 dark:text-red-400'
                              : isHecho
                                ? 'border-emerald-500 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100/80 dark:bg-emerald-950/30 dark:text-emerald-300'
                                : 'border-[#FEC926] bg-stone-100 text-stone-900 hover:bg-stone-200/70 dark:bg-white/[0.06] dark:text-neutral-100 dark:hover:bg-white/[0.1]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-mono font-semibold">
                            <span className="truncate">{m.hostname || 'Equipo'}</span>
                            <span className="shrink-0 text-[9px] font-normal opacity-75">{m.hora_programada || '—'}</span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 text-[9px] opacity-85">
                            {isCancelado ? (
                              <X className="h-2.5 w-2.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                            ) : isProgramado ? (
                              <Clock className="h-2.5 w-2.5 shrink-0 text-amber-700 dark:text-[#FEC926]" strokeWidth={2} aria-hidden="true" />
                            ) : (
                              <CheckCircle className="h-2.5 w-2.5 shrink-0 text-emerald-600 dark:text-emerald-400" strokeWidth={2} aria-hidden="true" />
                            )}
                            <span className="truncate capitalize">
                              {isCancelado ? 'Cancelado' : isHecho ? `Hecho · ${m.tipo_mantenimiento}` : m.tipo_mantenimiento}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {maintsForDay.length === 0 && (
                    <button
                      type="button"
                      onClick={() => onSelectDate(dateFormattedStr)}
                      className="w-full cursor-pointer rounded py-0.5 text-[10px] font-medium text-stone-400 opacity-0 transition-opacity hover:bg-stone-100 hover:text-stone-800 group-hover:opacity-100 dark:text-neutral-500 dark:hover:bg-white/[0.06] dark:hover:text-neutral-200"
                    >
                      + Agendar
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
