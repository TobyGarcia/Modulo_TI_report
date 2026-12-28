import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck, FileSpreadsheet, FileText, Save, Search, X
} from 'lucide-react';
import { computeProgramaSummary, formatPlanCellDisplay, TAREAS_R1PTI1 } from '../utils/programaAnualCalendar';
import { generarProgramaAnualPDF } from '../utils/pdfGenerator';
import ProgramaAnualCellModal from './ProgramaAnualCellModal';
import { MODAL_BTN_PRIMARY, MODAL_BTN_SECONDARY, MODAL_FIELD } from './ui/Modal';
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
      {/* Barra de control SGI R1PTI1 */}
      <div className="flex flex-col gap-3 rounded-lg border border-stone-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between dark:border-neutral-800 dark:bg-[#141416]">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-stone-950 dark:text-white">
                Programa anual de mantenimiento TI
              </h2>
              <span className="font-mono text-[11px] font-medium text-stone-500 dark:text-[#FEC926]">
                R1PTI1 · v02
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500 dark:text-neutral-400">
              <CalendarCheck className="h-3.5 w-3.5 text-amber-700 dark:text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
              <span>Cumplimiento {base} {anio}:</span>
              <span className="font-mono font-semibold text-stone-950 dark:text-white">{summary.cumplimientoAnual}%</span>
              <span className="font-mono text-[11px]">({summary.annualCumplido}/{summary.annualPlan})</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              id="programa-anio"
              aria-label="Año del programa anual"
              value={anio}
              onChange={(e) => setAnio(Number(e.target.value))}
              className="rounded-md border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs font-semibold text-stone-900 outline-none focus:border-stone-950 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:focus:border-[#FEC926]"
            >
              {YEARS.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>

            <div className="inline-flex rounded-md border border-stone-300 bg-[#FAFAF8] p-0.5 dark:border-neutral-700 dark:bg-[#111113]" role="group" aria-label="Seleccionar base del programa anual">
              {baseOptions.map((b) => {
                const active = base === b;
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBase(b)}
                    className={`cursor-pointer rounded px-2.5 py-1 font-mono text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#111112] text-white dark:bg-[#FEC926] dark:text-neutral-950'
                        : 'text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
                    }`}
                  >
                    {b}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-52 sm:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400 dark:text-neutral-500" strokeWidth={1.75} aria-hidden="true" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filtrar categoría…"
              className="w-full rounded-md border border-stone-300 bg-white py-1.5 pl-8 pr-7 text-xs text-stone-950 outline-none placeholder:text-stone-400 focus:border-stone-950 dark:border-neutral-700 dark:bg-[#1b1b1e] dark:text-white dark:placeholder:text-neutral-500 dark:focus:border-[#FEC926]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Limpiar filtro"
                className="absolute right-1.5 top-1/2 inline-flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-stone-400 hover:text-stone-900 dark:text-neutral-500 dark:hover:text-white"
              >
                <X className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={loading}
            className="inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 text-xs font-medium text-stone-800 transition-colors hover:bg-stone-100 disabled:opacity-50 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-white/[0.06]"
          >
            <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>PDF R1PTI1</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadExcel}
            disabled={loading || exportingExcel}
            className="inline-flex h-[34px] cursor-pointer items-center gap-1.5 rounded-md bg-[#FEC926] px-3 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#eab515] disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{exportingExcel ? 'Exportando…' : 'Excel R1PTI1'}</span>
          </button>
        </div>
      </div>

      {/* Tabla Matriz Anual */}
      <div className="overflow-hidden rounded-lg border border-stone-200 bg-white dark:border-neutral-800 dark:bg-[#141416]">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-xs text-stone-500 dark:text-neutral-400">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-[#FEC926] dark:border-neutral-700 dark:border-t-[#FEC926]" />
            <span>Cargando programa anual {anio}…</span>
          </div>
        ) : (
          /* El año completo se ajusta al ancho; en pantallas angostas se desplaza con barra visible. */
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] table-fixed border-collapse text-xs">
              <colgroup>
                <col className="w-[44px]" />
                <col className="w-[140px]" />
                <col className="w-[80px]" />
                <col className="w-[22px]" />
                {summary.grid.flatMap((m) => m.semanas.map((w) => <col key={`col-${m.mes}-${w.semana}`} />))}
              </colgroup>
              <thead>
                <tr className="bg-[#111112] text-white">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 border-b border-r border-neutral-800 bg-[#111112] px-1 py-2.5 text-center font-semibold"
                  >
                    Cód.
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[44px] z-20 border-b border-r border-neutral-800 bg-[#111112] px-3 py-2.5 text-left font-semibold"
                  >
                    Máquina / Equipos / Instalaciones
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[184px] z-20 border-b border-r border-neutral-800 bg-[#111112] px-1 py-2.5 text-center font-semibold"
                  >
                    Frec.
                  </th>
                  <th
                    rowSpan={2}
                    className="sticky left-[264px] z-20 border-b border-r-2 border-[#FEC926] bg-[#111112] px-0 py-2.5 text-center font-semibold"
                  >
                    P/R
                  </th>
                  {summary.grid.map((m) => (
                    <th
                      key={m.mes}
                      colSpan={m.semanas.length}
                      title={m.nombre}
                      className="overflow-hidden border-b border-r border-neutral-800 px-0 py-1.5 text-center text-[11px] font-semibold text-[#FEC926]"
                    >
                      <span className="uppercase 2xl:hidden">{m.shortName}</span>
                      <span className="hidden 2xl:inline">{m.nombre}</span>
                    </th>
                  ))}
                </tr>
                <tr className="bg-[#1b1b1e] text-neutral-300">
                  {summary.grid.map((m) =>
                    m.semanas.map((w, idx) => (
                      <th
                        key={`${m.mes}-${w.semana}`}
                        title={`Semana ${w.semana}: ${w.startDate} a ${w.endDate}`}
                        className={`border-b border-neutral-800 px-0 py-1 text-center font-mono text-[9px] font-medium ${
                          idx === m.semanas.length - 1 ? 'border-r border-neutral-700' : 'border-r border-neutral-800/70'
                        }`}
                      >
                        {w.semana}
                      </th>
                    ))
                  )}
                </tr>
              </thead>

              <tbody>
                {filteredCategorias.length === 0 ? (
                  <tr>
                    <td colSpan={4 + 60} className="p-10 text-center text-stone-500 dark:text-neutral-400">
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
                        <tr className="group">
                          <td
                            rowSpan={2}
                            className="sticky left-0 z-10 border-b border-r border-stone-200 bg-white px-0.5 py-2 text-center font-mono text-[10px] font-semibold text-stone-950 dark:border-neutral-800 dark:bg-[#141416] dark:text-white"
                          >
                            {code}
                          </td>
                          <td
                            rowSpan={2}
                            className="sticky left-[44px] z-10 break-words border-b border-r border-stone-200 bg-white px-2 py-2 text-[11px] font-medium text-stone-900 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-100"
                          >
                            {cat.nombre}
                          </td>
                          <td
                            rowSpan={2}
                            className="sticky left-[184px] z-10 break-words border-b border-r border-stone-200 bg-white px-0.5 py-2 text-center text-[9px] text-stone-500 dark:border-neutral-800 dark:bg-[#141416] dark:text-neutral-400"
                          >
                            {freq}
                          </td>
                          <td className="sticky left-[264px] z-10 border-b border-r-2 border-stone-200 border-r-[#FEC926] bg-[#FAFAF8] px-0 py-1 text-center font-mono text-[10px] font-bold text-amber-700 dark:border-b-neutral-800 dark:bg-[#111113] dark:text-[#FEC926]">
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
                              let cellBgClass = 'bg-white text-stone-400 hover:bg-stone-100 dark:bg-[#141416] dark:text-neutral-600 dark:hover:bg-white/[0.05]';
                              if (planVal) {
                                if (planCount > 0 && hasPending) {
                                  cellBgClass = 'bg-[#FEC926]/35 font-mono font-bold text-stone-950 hover:bg-[#FEC926]/50 dark:bg-[#FEC926]/25 dark:text-[#FEC926] dark:hover:bg-[#FEC926]/35';
                                } else if (planCount > 0 && !hasPending) {
                                  cellBgClass = 'bg-emerald-50 font-mono font-bold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400 dark:hover:bg-emerald-950/60';
                                } else {
                                  cellBgClass = 'bg-[#FEC926]/20 font-mono font-bold text-stone-900 hover:bg-[#FEC926]/35 dark:bg-[#FEC926]/15 dark:text-[#FEC926] dark:hover:bg-[#FEC926]/25';
                                }
                              }
                              return (
                                <td
                                  key={`P-${key}`}
                                  onClick={() => setSelectedCellContext({ categoria: cat, mes: m.mes, weekInfo: w })}
                                  title={`${cat.nombre} · ${m.nombre} S${w.semana} (Plan${planCount > 0 ? `: ${planCount} cita${planCount > 1 ? 's' : ''}` : ''})`}
                                  className={`h-7 cursor-pointer select-none overflow-hidden whitespace-nowrap px-0 text-[9px] tracking-tighter border-b border-stone-200 text-center transition-colors dark:border-neutral-800 ${
                                    isLastWeek ? 'border-r border-stone-300 dark:border-r-neutral-700' : 'border-r border-stone-100 dark:border-r-neutral-800/70'
                                  } ${cellBgClass}`}
                                >
                                  {planVal.includes('×') ? (
                                    // En celdas angostas "2×3" se apila en dos renglones.
                                    <span className="inline-flex flex-col leading-none 2xl:flex-row">
                                      <span>{planVal.split('×')[0]}</span>
                                      <span>×{planVal.split('×')[1]}</span>
                                    </span>
                                  ) : planVal}
                                </td>
                              );
                            })
                          )}
                        </tr>

                        {/* Fila R (Realizado) */}
                        <tr className="group">
                          <td className="sticky left-[264px] z-10 border-b border-r-2 border-stone-300 border-r-[#FEC926] bg-stone-100 px-0 py-1 text-center font-mono text-[10px] font-bold text-stone-700 dark:border-b-neutral-700 dark:bg-[#1b1b1e] dark:text-neutral-200">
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
                                  className={`h-7 cursor-pointer select-none overflow-hidden whitespace-nowrap px-0 text-[9px] tracking-tighter border-b border-stone-300 text-center transition-colors dark:border-b-neutral-700 ${
                                    isLastWeek ? 'border-r border-stone-300 dark:border-r-neutral-700' : 'border-r border-stone-100 dark:border-r-neutral-800/70'
                                  } ${
                                    realDisplay
                                      ? 'bg-[#111112] font-mono font-bold text-[#FEC926] hover:bg-stone-800 dark:bg-[#FEC926] dark:text-neutral-950 dark:hover:bg-[#eab515]'
                                      : 'bg-white text-stone-400 hover:bg-stone-100 dark:bg-[#141416] dark:text-neutral-600 dark:hover:bg-white/[0.05]'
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

                {/* Filas resumen inferiores */}
                <tr className="bg-[#FAFAF8] font-mono font-semibold text-stone-700 dark:bg-[#111113] dark:text-neutral-300">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 border-b border-r-2 border-t-2 border-stone-200 border-r-[#FEC926] border-t-stone-300 bg-[#FAFAF8] px-3 py-1.5 text-right font-sans text-[11px] uppercase tracking-wider dark:border-neutral-800 dark:border-r-[#FEC926] dark:border-t-neutral-700 dark:bg-[#111113]"
                  >
                    Plan
                  </td>
                  {summary.grid.map((m) =>
                    m.semanas.map((w, idx) => {
                      const st = summary.weeklyStats[`${m.mes}-${w.semana}`] || { plan: 0 };
                      return (
                        <td
                          key={`sum-plan-${m.mes}-${w.semana}`}
                          className={`border-b border-t-2 border-stone-200 border-t-stone-300 px-0 py-1.5 text-center text-[9px] dark:border-neutral-800 dark:border-t-neutral-700 ${
                            idx === m.semanas.length - 1 ? 'border-r border-stone-300 dark:border-r-neutral-700' : 'border-r border-stone-100 dark:border-r-neutral-800/70'
                          }`}
                        >
                          {st.plan}
                        </td>
                      );
                    })
                  )}
                </tr>

                <tr className="bg-white font-mono font-semibold text-stone-900 dark:bg-[#141416] dark:text-neutral-100">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 border-b border-r-2 border-stone-200 border-r-[#FEC926] bg-white px-3 py-1.5 text-right font-sans text-[11px] uppercase tracking-wider dark:border-neutral-800 dark:border-r-[#FEC926] dark:bg-[#141416]"
                  >
                    Real
                  </td>
                  {summary.grid.map((m) =>
                    m.semanas.map((w, idx) => {
                      const st = summary.weeklyStats[`${m.mes}-${w.semana}`] || { real: 0 };
                      return (
                        <td
                          key={`sum-real-${m.mes}-${w.semana}`}
                          className={`border-b border-stone-200 px-0 py-1.5 text-center text-[9px] dark:border-neutral-800 ${
                            idx === m.semanas.length - 1 ? 'border-r border-stone-300 dark:border-r-neutral-700' : 'border-r border-stone-100 dark:border-r-neutral-800/70'
                          }`}
                        >
                          {st.real}
                        </td>
                      );
                    })
                  )}
                </tr>

                <tr className="bg-[#FAFAF8] font-mono font-semibold text-stone-800 dark:bg-[#111113] dark:text-neutral-200">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 border-b border-r-2 border-stone-200 border-r-[#FEC926] bg-[#FAFAF8] px-3 py-1.5 text-right font-sans text-[11px] uppercase tracking-wider dark:border-neutral-800 dark:border-r-[#FEC926] dark:bg-[#111113]"
                  >
                    Total plan
                  </td>
                  {summary.grid.map((m) => {
                    const ms = summary.monthlyStats[m.mes] || { plan: 0 };
                    return (
                      <td
                        key={`tot-plan-${m.mes}`}
                        colSpan={m.semanas.length}
                        className="border-b border-r border-stone-200 py-1.5 text-center dark:border-neutral-800"
                      >
                        {ms.plan}
                      </td>
                    );
                  })}
                </tr>

                <tr className="bg-white font-mono font-semibold text-stone-950 dark:bg-[#141416] dark:text-white">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 border-b border-r-2 border-stone-200 border-r-[#FEC926] bg-white px-3 py-1.5 text-right font-sans text-[11px] uppercase tracking-wider dark:border-neutral-800 dark:border-r-[#FEC926] dark:bg-[#141416]"
                  >
                    Total real
                  </td>
                  {summary.grid.map((m) => {
                    const ms = summary.monthlyStats[m.mes] || { real: 0 };
                    return (
                      <td
                        key={`tot-real-${m.mes}`}
                        colSpan={m.semanas.length}
                        className="border-b border-r border-stone-200 py-1.5 text-center dark:border-neutral-800"
                      >
                        {ms.real}
                      </td>
                    );
                  })}
                </tr>

                <tr className="bg-[#111112] font-mono font-semibold text-[#FEC926]">
                  <td
                    colSpan={4}
                    className="sticky left-0 z-10 border-r-2 border-[#FEC926] bg-[#111112] px-3 py-2 text-right font-sans text-[11px] uppercase tracking-wider"
                  >
                    Cumplimiento (%)
                  </td>
                  {summary.grid.map((m) => {
                    const ms = summary.monthlyStats[m.mes] || { cumplimiento: null };
                    return (
                      <td
                        key={`cumpl-${m.mes}`}
                        colSpan={m.semanas.length}
                        className="border-r border-neutral-800 py-2 text-center"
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

      {/* Leyenda SGI y Notas editables */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-stone-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#141416]">
          <h3 className="border-b border-stone-200 pb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-neutral-800 dark:text-neutral-400">
            Leyenda de tareas (SGI R1PTI1) y simbología
          </h3>
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            {TAREAS_R1PTI1.map((t) => (
              <div key={t.codigo} className="flex items-center gap-2.5 rounded-md border border-stone-200 bg-[#FAFAF8] px-3 py-2 dark:border-neutral-800 dark:bg-[#111113]">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#FEC926] font-mono text-[11px] font-bold text-neutral-950">
                  {t.codigo}
                </span>
                <span className="font-medium text-stone-700 dark:text-neutral-200">{t.label.replace(/^\d+:\s*/, '')}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-stone-600 dark:text-neutral-400">
            <span className="inline-flex items-center gap-2 font-medium">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#FEC926]/60 bg-[#FEC926]/20 font-mono text-[11px] font-bold text-amber-800 dark:text-[#FEC926]">P</span>
              Programado / planeado
            </span>
            <span className="inline-flex items-center gap-2 font-medium">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded bg-[#111112] font-mono text-[11px] font-bold text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950">R</span>
              Realizado / ejecutado
            </span>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 rounded-lg border border-stone-200 bg-white p-4 dark:border-neutral-800 dark:bg-[#141416]">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2 dark:border-neutral-800">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                Notas del programa ({anio})
              </h3>
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={savingNotes}
                className={`${MODAL_BTN_SECONDARY} min-h-[32px] px-3 py-1 text-xs`}
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>{savingNotes ? 'Guardando…' : 'Guardar notas'}</span>
              </button>
            </div>
            <textarea
              rows={4}
              value={notasDraft}
              onChange={(e) => setNotasDraft(e.target.value)}
              placeholder="Escribe observaciones generales, acuerdos o reprogramaciones del Programa Anual TI…"
              className={`${MODAL_FIELD} resize-none text-xs`}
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
