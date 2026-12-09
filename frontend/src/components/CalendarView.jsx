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

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden space-y-4 p-4 sm:p-6">
      {/* Barra Superior del Calendario: Mes, Año, Selector y Navegación */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 border-b pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-amber-50 text-amber-800 rounded-xl">
            <CalendarIcon className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">
              {monthNames[month]} <span className="text-amber-800">{year}</span>
            </h2>
            <p className="text-xs text-gray-500">Ciclo de vida y programación de mantenimientos por fecha y hora</p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <select
            value={month}
            onChange={(e) => setCurrentDate(new Date(year, parseInt(e.target.value, 10), 1))}
            className="text-xs p-2 border rounded-xl bg-gray-50 font-semibold text-gray-700 focus:bg-white"
          >
            {monthNames.map((mName, idx) => (
              <option key={idx} value={idx}>{mName}</option>
            ))}
          </select>

          <select
            value={year}
            onChange={(e) => setCurrentDate(new Date(parseInt(e.target.value, 10), month, 1))}
            className="text-xs p-2 border rounded-xl bg-gray-50 font-semibold text-gray-700 focus:bg-white"
          >
            {[year - 1, year, year + 1, year + 2].map((yVal) => (
              <option key={yVal} value={yVal}>{yVal}</option>
            ))}
          </select>

          <button
            onClick={handleToday}
            className="px-3 py-1.5 bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold rounded-xl transition-colors"
          >
            Hoy
          </button>

          <div className="flex items-center space-x-1 border rounded-xl p-1 bg-gray-50">
            <button
              onClick={handlePrevMonth}
              className="p-1 hover:bg-white rounded-lg text-gray-600 transition-colors"
              title="Mes Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={handleNextMonth}
              className="p-1 hover:bg-white rounded-lg text-gray-600 transition-colors"
              title="Mes Siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Filtrador del Calendario: Estado, Equipo, Base y Empresa */}
      <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-stone-700 mr-1">
              <Filter className="w-3.5 h-3.5 text-amber-800" />
              Estado:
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
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[#1c1917] text-[#e6b520] shadow-sm'
                      : 'bg-white text-stone-700 border border-stone-200 hover:bg-amber-100/70'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1c1917] text-[#e6b520]">
              <CheckCircle className="w-3 h-3" />
              {monthStats.hechos} hechos
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200">
              <Clock className="w-3 h-3" />
              {monthStats.pendientes} pendientes
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          <select
            value={equipoFilter}
            onChange={(e) => setEquipoFilter(e.target.value)}
            aria-label="Filtrar por equipo"
            className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-stone-800 focus:ring-2 focus:ring-amber-600 outline-none"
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
            className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-stone-800 focus:ring-2 focus:ring-amber-600 outline-none"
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
            className="w-full rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-medium text-stone-800 focus:ring-2 focus:ring-amber-600 outline-none"
          >
            <option value="">Todas las empresas</option>
            {empresaOptions.map((empresa) => (
              <option key={empresa} value={empresa}>{empresa}</option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Grid del Calendario (Días de la semana y Celdas) */}
      <div className="overflow-x-auto pb-1 no-scrollbar">
        <div className="min-w-[640px] space-y-4">
          <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center text-xs font-bold text-gray-600 uppercase tracking-wider py-2 bg-gray-50 rounded-xl border">
            {dayNames.map((d, idx) => (
              <div key={idx} className={idx >= 5 ? 'text-stone-800' : 'text-gray-700'}>
                {d}
              </div>
            ))}
          </div>

          {/* Celdas de Días del Mes */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {blankDays.map((_, idx) => (
              <div key={`blank-${idx}`} className="h-28 bg-gray-50/40 rounded-xl border border-dashed border-gray-100" />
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
                  className={`h-28 sm:h-32 p-1.5 rounded-xl border flex flex-col justify-between transition-all group hover:border-amber-600 hover:shadow-md ${
                    isCurrentDay ? 'bg-amber-50/40 border-amber-300 ring-2 ring-amber-600/20' : 'bg-white border-gray-200'
                  }`}
                >
                  <div className="flex justify-between items-center text-xs">
                    <span
                      className={`font-bold w-6 h-6 flex items-center justify-center rounded-full ${
                        isCurrentDay ? 'bg-[#1c1917] text-white shadow-sm' : 'text-gray-800'
                      }`}
                    >
                      {dayNum}
                    </span>

                    <button
                      type="button"
                      onClick={() => onSelectDate(dateFormattedStr)}
                      className="opacity-0 group-hover:opacity-100 text-amber-800 hover:bg-amber-100 p-1 rounded-md transition-opacity"
                      title="Agendar en este día"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto space-y-1 my-1 pr-0.5 no-scrollbar">
                    {maintsForDay.map((m) => {
                      const isCancelado = m.estado === 'cancelado';
                      const isProgramado = m.estado === 'programado';
                      const isHecho = ['completado', 'realizado'].includes(m.estado);

                      return (
                        <div
                          key={m.id}
                          onClick={() => onSelectMaintenance(m)}
                          className={`p-1 rounded-lg text-[10px] leading-tight cursor-pointer border transition-all ${
                            isCancelado
                              ? 'bg-red-50/80 border-red-200 text-red-700 line-through opacity-75 hover:bg-red-100'
                              : isHecho
                                ? 'bg-[#1c1917] border-[#1c1917] text-[#e6b520] hover:bg-neutral-800'
                                : 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                          }`}
                        >
                          <div className="font-bold flex justify-between items-center">
                            <span className="truncate max-w-[70px]">{m.hostname || 'Equipo'}</span>
                            <span className="text-[9px] opacity-80 font-mono">{m.hora_programada || 'Pend.'}</span>
                          </div>
                          <div className="flex items-center space-x-0.5 text-[9px] mt-0.5 opacity-90">
                            {isCancelado ? (
                              <X className="w-2.5 h-2.5 text-red-600 shrink-0" />
                            ) : isProgramado ? (
                              <Clock className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <CheckCircle className="w-2.5 h-2.5 text-[#e6b520] shrink-0" />
                            )}
                            <span className="capitalize truncate">
                              {isCancelado ? 'Cancelado' : isHecho ? `Hecho · ${m.tipo_mantenimiento}` : m.tipo_mantenimiento}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {maintsForDay.length === 0 && (
                    <button
                      onClick={() => onSelectDate(dateFormattedStr)}
                      className="w-full py-0.5 text-[10px] text-gray-400 hover:text-amber-800 hover:bg-amber-50 rounded font-medium border border-transparent hover:border-amber-100 transition-colors"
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
