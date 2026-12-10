import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck, Download, FileSpreadsheet, FileText, RefreshCw, Save, Search
} from 'lucide-react';
import { computeProgramaSummary, formatPlanCellDisplay, TAREAS_R1PTI1 } from '../utils/programaAnualCalendar';
import { generarProgramaAnualPDF } from '../utils/pdfGenerator';
import ProgramaAnualCellModal from './ProgramaAnualCellModal';
import { useDialog } from './ui/DialogProvider';

const YEARS = [2024, 2025, 2026, 2027, 2028];

export default function ProgramaAnualView({ token, onScheduleFromProgram, onEditMaintenance, refreshKey = 0 }) {
  const dialog = useDialog();
  const [anio, setAnio] = useState(() => {
    const current = new Date().getFullYear();
    return YEARS.includes(current) ? current : 2026;
  });
  const [base, setBase] = useState('PERU');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingCell, setSavingCell] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [programaData, setProgramaData] = useState({
    anio: 2026,
    base: 'PERU',
    basesDisponibles: ['PERU', 'YL'],
    categorias: [],
    celdas: [],
    planPorCelda: {},
    realPorCelda: {},
    notas: ''
  });
  const [notasDraft, setNotasDraft] = useState('');
  const [selectedCellContext, setSelectedCellContext] = useState(null);

  const fetchPrograma = useCallback(async (targetYear = anio, targetBase = base) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/mantenimientos/programa-anual?anio=${targetYear}&base=${encodeURIComponent(targetBase)}`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      );
      if (!res.ok) throw new Error('No se pudo cargar el programa anual');
      const data = await res.json();
      setProgramaData(data);
      setNotasDraft(data?.notas || '');
    } catch (err) {
      console.error(err);
      dialog.alert(err.message || 'Error al cargar el programa anual R1PTI1.', { variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [token, anio, base, dialog]);

  useEffect(() => {
    fetchPrograma(anio, base);
  }, [anio, base, refreshKey, fetchPrograma]);

  const filteredCategorias = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const list = programaData.categorias || [];
    if (!term) return list;
    return list.filter((c) => {
      const code = (c.codigo_r1pti1 || `TI-${String(c.id).padStart(2, '0')}`).toLowerCase();
      return (
        code.includes(term) ||
        String(c.nombre || '').toLowerCase().includes(term) ||
        String(c.frecuencia || '').toLowerCase().includes(term)
      );
    });
  }, [programaData.categorias, searchTerm]);

  const summary = useMemo(() => computeProgramaSummary({
    anio,
    categorias: filteredCategorias,
    celdas: programaData.celdas || [],
    planPorCelda: programaData.planPorCelda || {},
    realPorCelda: programaData.realPorCelda || {}
  }), [anio, filteredCategorias, programaData.celdas, programaData.planPorCelda, programaData.realPorCelda]);

  const handleSaveCell = async (payload) => {
    setSavingCell(true);
    try {
      const res = await fetch('/api/mantenimientos/programa-anual/celda', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ ...payload, base })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la celda');

      setProgramaData((prev) => {
        const updated = data.celda;
        const others = (prev.celdas || []).filter(
          (c) => !(
            Number(c.tipo_equipo_id) === Number(updated.tipo_equipo_id) &&
            Number(c.mes) === Number(updated.mes) &&
            Number(c.semana) === Number(updated.semana)
          )
        );
        return { ...prev, celdas: [...others, updated] };
      });
      setSelectedCellContext(null);
    } catch (err) {
      dialog.alert(err.message || 'Error al guardar la celda.', { variant: 'error' });
    } finally {
      setSavingCell(false);
    }
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      const res = await fetch('/api/mantenimientos/programa-anual/notas', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ anio, base, notas: notasDraft })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudieron guardar las notas');
      setProgramaData((prev) => ({ ...prev, notas: data.meta?.notas ?? notasDraft }));
      dialog.alert('Notas del programa anual guardadas correctamente.', { variant: 'success' });
    } catch (err) {
      dialog.alert(err.message || 'Error al guardar las notas.', { variant: 'error' });
    } finally {
      setSavingNotes(false);
    }
  };

  const handleDownloadExcel = async () => {
    setExportingExcel(true);
    try {
      const res = await fetch(`/api/mantenimientos/programa-anual/excel?anio=${anio}&base=${encodeURIComponent(base)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('No fue posible generar el archivo Excel');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Programa_Anual_R1PTI1_${base}_${anio}.xlsx`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      dialog.alert(err.message || 'Error al exportar Excel R1PTI1.', { variant: 'error' });
    } finally {
      setExportingExcel(false);
    }
  };

  const handleDownloadPDF = () => {
    generarProgramaAnualPDF({ ...programaData, base, notas: notasDraft }, anio);
  };

  const baseOptions = useMemo(() => {
    const list = Array.isArray(programaData.basesDisponibles) && programaData.basesDisponibles.length
      ? programaData.basesDisponibles
      : ['PERU', 'YL'];
    return list.includes(base) ? list : [...list, base];
  }, [programaData.basesDisponibles, base]);

  const selectedKey = selectedCellContext
    ? `${selectedCellContext.categoria.id}-${selectedCellContext.mes}-${selectedCellContext.weekInfo.semana}`
    : null;

  return (
    <div className="space-y-4">
      {/* Barra superior de control SGI R1PTI1 */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-[#1c1917] text-[#e6b520] text-xs font-extrabold tracking-wide">
              R1PTI1 · v02
            </span>
            <h2 className="text-base font-bold text-[#1c1917]">
              Programa Anual de Mantenimiento TI
            </h2>
          </div>

          <div className="flex items-center gap-1.5 bg-stone-100 p-1 rounded-xl border border-stone-200">
            <label htmlFor="programa-anio" className="text-xs font-bold text-stone-600 pl-2">
              Año:
            </label>
            <select
              id="programa-anio"
              value={anio}
              onChange={(e) => setAnio(Number(e.target.value))}
              className="bg-white text-[#1c1917] text-xs font-bold px-2.5 py-1.5 rounded-lg border border-stone-200 outline-none focus:ring-2 focus:ring-[#e6b520]"
            >
              {YEARS.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          {/* Selector de Base (PERU / YL) para planes anuales independientes */}
          <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200" role="group" aria-label="Seleccionar base del programa anual">
            <span className="text-[11px] font-bold text-stone-600 px-2">Base:</span>
            {baseOptions.map((b) => {
              const active = base === b;
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBase(b)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition-colors ${
                    active
                      ? 'bg-[#1c1917] text-[#e6b520] shadow-sm'
                      : 'text-stone-700 hover:bg-amber-100/70'
                  }`}
                >
                  {b}
                </button>
              );
            })}
          </div>

          {/* Indicador de cumplimiento anual global */}
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200">
            <CalendarCheck className="w-4 h-4 text-[#96640e]" />
            <div className="text-xs">
              <span className="text-stone-600 font-semibold">Cumplimiento {base} {anio}: </span>
              <span className="font-extrabold text-[#1c1917]">{summary.cumplimientoAnual}%</span>
              <span className="text-stone-500 ml-1.5">
                ({summary.annualCumplido}/{summary.annualPlan})
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filtrar categoría..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-stone-200 rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-[#e6b520] focus:border-[#1c1917] outline-none text-[#1c1917]"
            />
          </div>

          <button
            type="button"
            onClick={() => fetchPrograma(anio, base)}
            className="p-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-[#e6b520] text-stone-700 hover:text-[#1c1917] transition-colors"
            title="Recargar programa anual"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl bg-[#1c1917] hover:bg-stone-800 text-[#e6b520] text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <FileText className="w-4 h-4" />
            <span>PDF R1PTI1</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={loading || exportingExcel}
            className="px-3.5 py-2 rounded-xl bg-[#e6b520] hover:bg-[#c68a1d] text-[#1c1917] border border-[#c68a1d] text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exportingExcel ? 'Exportando...' : 'Excel R1PTI1'}</span>
          </button>
        </div>
      </div>

      {/* Tabla Matriz Anual */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-stone-500">
            Cargando Programa Anual de Mantenimiento {anio}...
          </div>
        ) : (
          <div className="overflow-x-auto no-scrollbar">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                {/* Nivel 1: Columnas fijas + Meses */}
                <tr className="bg-[#1c1917] text-white">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 bg-[#1c1917] w-[68px] min-w-[68px] px-2 py-2.5 text-center font-bold border-b border-r border-stone-700"
                  >
                    Cód.
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[68px] z-20 bg-[#1c1917] w-[220px] min-w-[220px] px-3 py-2.5 text-left font-bold border-b border-r border-stone-700"
                  >
                    Máquina / Equipos / Instalaciones
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[288px] z-20 bg-[#1c1917] w-[96px] min-w-[96px] px-2 py-2.5 text-center font-bold border-b border-r border-stone-700"
                  >
                    Frec.
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[384px] z-20 bg-[#1c1917] w-[42px] min-w-[42px] px-1 py-2.5 text-center font-bold border-b border-r-2 border-[#e6b520]"
                  >
                    P/R
                  </th>
                  {summary.grid.map((m) => (
                    <th
                      key={m.mes}
                      colSpan={m.semanas.length}
                      className="px-2 py-1.5 text-center font-extrabold text-[11px] tracking-wider border-b border-r border-stone-700 text-[#e6b520]"
                    >
                      {m.nombre}
                    </th>
                  ))}
                </tr>
                {/* Nivel 2: Semanas del mes (4 o 5 lun-dom) */}
                <tr className="bg-stone-800 text-stone-200">
                  {summary.grid.map((m) =>
                    m.semanas.map((w, idx) => (
                      <th
                        key={`${m.mes}-${w.semana}`}
                        title={`Semana ${w.semana}: ${w.startDate} a ${w.endDate}`}
                        className={`w-[34px] min-w-[34px] py-1 text-center text-[10px] font-bold border-b border-stone-700 ${
                          idx === m.semanas.length - 1 ? 'border-r border-stone-600' : 'border-r border-stone-700/60'
                        }`}
                      >
                        S{w.semana}
                      </th>
                    ))
                  )}
                </tr>
              </thead>

              <tbody>
                {filteredCategorias.length === 0 ? (
                  <tr>
                    <td colSpan={4 + 60} className="p-8 text-center text-stone-500">
                      No se encontraron categorías con ese criterio de búsqueda.
                    </td>
                  </tr>
                ) : (
                  filteredCategorias.map((cat) => {
                    const code = cat.codigo_r1pti1 || `TI-${String(cat.id).padStart(2, '0')}`;
                    const freq = cat.frecuencia || 'Semestral';

                    return (
                      <React.Fragment key={cat.id}>
                        {/* Fila P (Planificado) */}
                        <tr className="group hover:bg-amber-50/40">
                          <td
                            rowSpan={2}
                            className="sticky left-0 z-10 bg-white group-hover:bg-stone-50 px-2 py-2 text-center font-mono font-bold text-[#1c1917] border-b border-r border-stone-200"
                          >
                            {code}
                          </td>
                          <td
                            rowSpan={2}
                            className="sticky left-[68px] z-10 bg-white group-hover:bg-stone-50 px-3 py-2 font-semibold text-[#1c1917] border-b border-r border-stone-200"
                          >
                            {cat.nombre}
                          </td>
                          <td
                            rowSpan={2}
                            className="sticky left-[288px] z-10 bg-white group-hover:bg-stone-50 px-2 py-2 text-center text-[11px] text-stone-600 border-b border-r border-stone-200"
                          >
                            {freq}
                          </td>
                          <td className="sticky left-[384px] z-10 bg-amber-50 px-1 py-1 text-center font-extrabold text-[10px] text-[#96640e] border-b border-r-2 border-[#e6b520]">
                            P
                          </td>
                          {summary.grid.map((m) =>
                            m.semanas.map((w, idx) => {
                              const key = `${cat.id}-${m.mes}-${w.semana}`;
                              const cell = summary.cellMap.get(key);
                              const planEntry = programaData.planPorCelda?.[key];
                              const planVal = formatPlanCellDisplay(cell, planEntry);
                              const planCount = Number(planEntry?.count || 0);
                              const hasPending = (planEntry?.mantenimientos || []).some(
                                (item) => String(item.estado || '').toLowerCase() === 'programado'
                              );
                              const isLastWeek = idx === m.semanas.length - 1;
                              let cellBgClass = 'hover:bg-amber-50 text-stone-400';
                              if (planVal) {
                                if (planCount > 0 && hasPending) {
                                  cellBgClass = 'bg-amber-200/80 text-[#1c1917] font-extrabold hover:bg-amber-300/80';
                                } else if (planCount > 0 && !hasPending) {
                                  cellBgClass = 'bg-emerald-50 text-emerald-900 font-extrabold hover:bg-emerald-100';
                                } else {
                                  cellBgClass = 'bg-[#e6b520]/30 text-[#1c1917] font-extrabold hover:bg-[#e6b520]/50';
                                }
                              }
                              return (
                                <td
                                  key={`P-${key}`}
                                  onClick={() => setSelectedCellContext({ categoria: cat, mes: m.mes, weekInfo: w })}
                                  title={`${cat.nombre} · ${m.nombre} S${w.semana} (Plan${planCount > 0 ? `: ${planCount} cita${planCount > 1 ? 's' : ''}` : ''})`}
                                  className={`h-7 text-center cursor-pointer select-none transition-colors border-b border-stone-200 ${
                                    isLastWeek ? 'border-r border-stone-300' : 'border-r border-stone-100'
                                  } ${cellBgClass}`}
                                >
                                  {planVal}
                                </td>
                              );
                            })
                          )}
                        </tr>

                        {/* Fila R (Realizado) */}
                        <tr className="group hover:bg-stone-50/60">
                          <td className="sticky left-[384px] z-10 bg-stone-100 px-1 py-1 text-center font-extrabold text-[10px] text-[#1c1917] border-b border-r-2 border-[#e6b520]">
                            R
                          </td>
                          {summary.grid.map((m) =>
                            m.semanas.map((w, idx) => {
                              const key = `${cat.id}-${m.mes}-${w.semana}`;
                              const cell = summary.cellMap.get(key);
                              const realManual = cell?.real_tarea_manual || '';
                              const autoCount = Number(programaData.realPorCelda?.[key]?.count || 0);
                              const realDisplay = realManual || (autoCount > 0 ? String(autoCount) : '');
                              const isLastWeek = idx === m.semanas.length - 1;
                              return (
                                <td
                                  key={`R-${key}`}
                                  onClick={() => setSelectedCellContext({ categoria: cat, mes: m.mes, weekInfo: w })}
                                  title={`${cat.nombre} · ${m.nombre} S${w.semana} (Real: ${autoCount} auto)`}
                                  className={`h-7 text-center cursor-pointer select-none transition-colors border-b border-stone-300 ${
                                    isLastWeek ? 'border-r border-stone-300' : 'border-r border-stone-100'
                                  } ${
                                    realDisplay
                                      ? 'bg-[#1c1917] text-[#e6b520] font-extrabold hover:bg-stone-800'
                                      : 'hover:bg-stone-100 text-stone-400'
                                  }`}
                                >
                                  {realDisplay}
                                </td>
                              );
                            })
                          )}
                        </tr>
                      </React.Fragment>
                    );
                  })
                )}

                {/* Filas resumen inferiores: PLAN, REAL, TOTAL PLAN, TOTAL REAL, CUMPLIMIENTO */}
                <tr className="bg-amber-50/70 font-bold text-[#96640e]">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 bg-amber-50 px-3 py-1.5 text-right border-t-2 border-b border-r-2 border-[#e6b520]"
                  >
                    PLAN
                  </td>
                  {summary.grid.map((m) =>
                    m.semanas.map((w, idx) => {
                      const st = summary.weeklyStats[`${m.mes}-${w.semana}`] || { plan: 0 };
                      return (
                        <td
                          key={`sum-plan-${m.mes}-${w.semana}`}
                          className={`py-1.5 text-center border-t-2 border-b border-stone-200 ${
                            idx === m.semanas.length - 1 ? 'border-r border-stone-300' : 'border-r border-stone-100'
                          }`}
                        >
                          {st.plan}
                        </td>
                      );
                    })
                  )}
                </tr>

                <tr className="bg-stone-100 font-bold text-[#1c1917]">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 bg-stone-100 px-3 py-1.5 text-right border-b border-r-2 border-[#e6b520]"
                  >
                    REAL
                  </td>
                  {summary.grid.map((m) =>
                    m.semanas.map((w, idx) => {
                      const st = summary.weeklyStats[`${m.mes}-${w.semana}`] || { real: 0 };
                      return (
                        <td
                          key={`sum-real-${m.mes}-${w.semana}`}
                          className={`py-1.5 text-center border-b border-stone-200 ${
                            idx === m.semanas.length - 1 ? 'border-r border-stone-300' : 'border-r border-stone-100'
                          }`}
                        >
                          {st.real}
                        </td>
                      );
                    })
                  )}
                </tr>

                <tr className="bg-amber-100/70 font-extrabold text-[#1c1917]">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 bg-amber-100 px-3 py-1.5 text-right border-b border-r-2 border-[#e6b520]"
                  >
                    TOTAL PLAN
                  </td>
                  {summary.grid.map((m) => {
                    const ms = summary.monthlyStats[m.mes] || { plan: 0 };
                    return (
                      <td
                        key={`tot-plan-${m.mes}`}
                        colSpan={m.semanas.length}
                        className="py-1.5 text-center border-b border-r border-stone-300"
                      >
                        {ms.plan}
                      </td>
                    );
                  })}
                </tr>

                <tr className="bg-stone-200/80 font-extrabold text-[#1c1917]">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 bg-stone-200 px-3 py-1.5 text-right border-b border-r-2 border-[#e6b520]"
                  >
                    TOTAL REAL
                  </td>
                  {summary.grid.map((m) => {
                    const ms = summary.monthlyStats[m.mes] || { real: 0 };
                    return (
                      <td
                        key={`tot-real-${m.mes}`}
                        colSpan={m.semanas.length}
                        className="py-1.5 text-center border-b border-r border-stone-300"
                      >
                        {ms.real}
                      </td>
                    );
                  })}
                </tr>

                <tr className="bg-[#1c1917] text-[#e6b520] font-extrabold">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 bg-[#1c1917] px-3 py-2 text-right border-r-2 border-[#e6b520]"
                  >
                    CUMPLIMIENTO (%)
                  </td>
                  {summary.grid.map((m) => {
                    const ms = summary.monthlyStats[m.mes] || { cumplimiento: null };
                    return (
                      <td
                        key={`cumpl-${m.mes}`}
                        colSpan={m.semanas.length}
                        className="py-2 text-center border-r border-stone-700"
                      >
                        {ms.cumplimiento !== null ? `${ms.cumplimiento}%` : '—'}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Leyenda SGI, Simbología y Notas editables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4 space-y-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1c1917] border-b border-stone-200 pb-2">
            Leyenda de Tareas (SGI R1PTI1) y Simbología
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {TAREAS_R1PTI1.map((t) => (
              <div key={t.codigo} className="flex items-center gap-2 bg-stone-50 px-3 py-2 rounded-xl border border-stone-200">
                <span className="w-5 h-5 rounded-md bg-[#e6b520] text-[#1c1917] font-extrabold flex items-center justify-center shrink-0">
                  {t.codigo}
                </span>
                <span className="text-stone-700 font-medium">{t.label.replace(/^\d+:\s*/, '')}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#96640e]">
              <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 font-extrabold">P</span>
              Programado / Planeado
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#1c1917]">
              <span className="px-2 py-0.5 rounded bg-[#1c1917] text-[#e6b520] font-extrabold">R</span>
              Realizado / Ejecutado
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between border-b border-stone-200 pb-2 mb-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#1c1917]">
                NOTAS DEL PROGRAMA ({anio})
              </h3>
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={savingNotes}
                className="px-3 py-1.5 rounded-xl bg-[#1c1917] hover:bg-stone-800 text-[#e6b520] text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingNotes ? 'Guardando...' : 'Guardar Notas'}</span>
              </button>
            </div>
            <textarea
              rows={4}
              value={notasDraft}
              onChange={(e) => setNotasDraft(e.target.value)}
              placeholder="Escribe observaciones generales, acuerdos o reprogramaciones del Programa Anual TI..."
              className="w-full px-3 py-2 text-xs border border-stone-200 rounded-xl bg-stone-50 focus:bg-white focus:ring-2 focus:ring-[#e6b520] focus:border-[#1c1917] outline-none text-[#1c1917] resize-none"
            />
          </div>
        </div>
      </div>

      {/* Modal de edición de celda */}
      <ProgramaAnualCellModal
        isOpen={Boolean(selectedCellContext)}
        onClose={() => setSelectedCellContext(null)}
        anio={anio}
        base={base}
        categoria={selectedCellContext?.categoria}
        mes={selectedCellContext?.mes}
        weekInfo={selectedCellContext?.weekInfo}
        cellData={selectedKey ? summary.cellMap.get(selectedKey) : null}
        planData={selectedKey ? programaData.planPorCelda?.[selectedKey] : null}
        realData={selectedKey ? programaData.realPorCelda?.[selectedKey] : null}
        onSaveCell={handleSaveCell}
        onScheduleInCalendar={(cat, startDate) => {
          setSelectedCellContext(null);
          onScheduleFromProgram?.(cat, startDate);
        }}
        onEditMaintenance={(maint) => {
          setSelectedCellContext(null);
          onEditMaintenance?.(maint);
        }}
        saving={savingCell}
      />
    </div>
  );
}
