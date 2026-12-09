import React, { useMemo, useState } from 'react';
import { aggregateTicketTimeseries, formatDurationMinutes } from '../../utils/ticketStats';

const DEFAULT_PALETTE = [
  '#1c1917',
  '#e6b520',
  '#c68a1d',
  '#96640e',
  '#78350f',
  '#b45309',
  '#451a03',
];

/**
 * Accessible SVG Donut Chart with interactive legend.
 */
export function DonutChart({
  title,
  subtitle,
  data = [],
  centerLabel = 'Total',
  centerValue,
  emptyMessage = 'Sin datos disponibles',
  ariaLabel,
}) {
  const [activeKey, setActiveKey] = useState(null);
  const items = data.filter((d) => (Number(d.value) || 0) > 0);
  const total = items.reduce((sum, item) => sum + (Number(item.value) || 0), 0);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const segments = items.map((item, idx) => {
    const value = Number(item.value) || 0;
    const fraction = total > 0 ? value / total : 0;
    const strokeLength = fraction * circumference;
    const dashOffset = -cumulativeOffset;
    cumulativeOffset += strokeLength;
    return {
      ...item,
      key: item.key ?? item.label ?? idx,
      color: item.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length],
      fraction,
      percentage: total > 0 ? Math.round(fraction * 100) : 0,
      strokeLength,
      dashOffset,
    };
  });

  const activeSegment = segments.find((s) => s.key === activeKey) || null;
  const displayValue = activeSegment ? activeSegment.value : (centerValue ?? total);
  const displayLabel = activeSegment ? activeSegment.label : centerLabel;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
      {(title || subtitle) && (
        <div>
          {title && <h3 className="text-sm font-black text-slate-900">{title}</h3>}
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
      )}

      {total === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
          {emptyMessage}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 160 160"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={ariaLabel || title || 'Gráfica de distribución'}
            >
              <title>{title || 'Gráfica de distribución'}</title>
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="transparent"
                stroke="#f1f5f9"
                strokeWidth="22"
              />
              {segments.map((seg) => {
                const isActive = activeKey === seg.key;
                const isDimmed = activeKey !== null && !isActive;
                return (
                  <circle
                    key={seg.key}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="transparent"
                    stroke={seg.color}
                    strokeWidth={isActive ? 26 : 22}
                    strokeDasharray={`${seg.strokeLength} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.35 : 1}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setActiveKey(seg.key)}
                    onMouseLeave={() => setActiveKey(null)}
                  >
                    <title>{`${seg.label}: ${seg.value} (${seg.percentage}%)`}</title>
                  </circle>
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
              <span className="text-2xl font-black text-slate-900 leading-none">{displayValue}</span>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-1 line-clamp-2">
                {displayLabel}
              </span>
            </div>
          </div>

          <ul className="flex-1 w-full space-y-2" aria-label="Leyenda de gráfica">
            {data.map((item, idx) => {
              const key = item.key ?? item.label ?? idx;
              const value = Number(item.value) || 0;
              const percentage = total > 0 ? Math.round((value / total) * 100) : 0;
              const color = item.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
              const isActive = activeKey === key;

              return (
                <li key={key}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveKey(key)}
                    onMouseLeave={() => setActiveKey(null)}
                    onFocus={() => setActiveKey(key)}
                    onBlur={() => setActiveKey(null)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition text-left outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                      isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <span className="font-semibold text-slate-700 truncate">{item.label}</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900 shrink-0">
                      {value} <span className="text-slate-400 font-normal">({percentage}%)</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Accessible Horizontal Bar Chart for breakdowns (technicians, categories, ratings).
 */
export function HorizontalBarChart({
  title,
  subtitle,
  data = [],
  barColor = '#c68a1d',
  valueSuffix = '',
  renderSubtext,
  emptyMessage = 'Sin datos suficientes',
  maxItems = 8,
}) {
  const visible = data.slice(0, maxItems);
  const maxVal = Math.max(...visible.map((d) => Number(d.value) || 0), 0);
  const total = visible.reduce((sum, d) => sum + (Number(d.value) || 0), 0);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col gap-4">
      {(title || subtitle) && (
        <div>
          {title && <h3 className="text-sm font-black text-slate-900">{title}</h3>}
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
      )}

      {visible.length === 0 || maxVal === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-3" role="list" aria-label={title || 'Gráfica de barras'}>
          {visible.map((item, idx) => {
            const value = Number(item.value) || 0;
            const widthPct = maxVal > 0 ? Math.max(value > 0 ? 6 : 0, Math.round((value / maxVal) * 100)) : 0;
            const sharePct = total > 0 ? Math.round((value / total) * 100) : 0;
            const color = item.color || barColor;

            return (
              <div key={item.key ?? item.label ?? idx} role="listitem" className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-800 truncate">{item.label}</span>
                  <span className="font-mono font-bold text-slate-900 shrink-0">
                    {value}
                    {valueSuffix}{' '}
                    <span className="text-[11px] font-normal text-slate-400">({sharePct}%)</span>
                  </span>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${widthPct}%`, backgroundColor: color }}
                    role="progressbar"
                    aria-valuenow={value}
                    aria-valuemin={0}
                    aria-valuemax={maxVal}
                    aria-label={`${item.label}: ${value}${valueSuffix}`}
                  />
                </div>
                {renderSubtext && (
                  <div className="text-[11px] text-slate-500">{renderSubtext(item)}</div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const TIMESERIES_SERIES = [
  { key: 'respuesta', field: 'respuestaAvg', label: 'Respuesta', color: '#e6b520' },
  { key: 'abiertos', field: 'abiertosAvg', label: 'Abiertos', color: '#c68a1d' },
  { key: 'proceso', field: 'procesoAvg', label: 'Proceso', color: '#78350f' },
  { key: 'finalizados', field: 'finalizadosAvg', label: 'Finalizados', color: '#1c1917' },
];

function computeNiceYMax(rawMax) {
  const minBound = 30;
  const target = Math.max(minBound, rawMax || 0);
  const steps = [30, 60, 120, 180, 240, 360, 480, 720, 960, 1440, 2400, 3600, 4800];
  for (const s of steps) {
    if (target <= s) return s;
  }
  return Math.ceil(target / 1200) * 1200;
}

/**
 * Interactive SVG Dot & Peak Line Histogram for ticket lifecycle times by week or month.
 */
export function TimeSeriesDotChart({
  title = 'Comportamiento de tiempos por etapa',
  subtitle = 'Promedios y picos de duración laboral en Respuesta, Abiertos, Proceso y Finalizados',
  tickets = [],
  emptyMessage = 'Sin tickets con fechas registradas para graficar',
  defaultGranularity = 'week',
}) {
  const [granularity, setGranularity] = useState(defaultGranularity === 'month' ? 'month' : 'week');
  const [activeSeries, setActiveSeries] = useState({
    respuesta: true,
    abiertos: true,
    proceso: true,
    finalizados: true,
  });
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const { buckets } = useMemo(
    () => aggregateTicketTimeseries(tickets, granularity, 12),
    [tickets, granularity]
  );

  const visibleSeries = useMemo(
    () => TIMESERIES_SERIES.filter((s) => activeSeries[s.key]),
    [activeSeries]
  );

  const toggleSeries = (key) => {
    setActiveSeries((prev) => {
      const enabledCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && enabledCount <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  };

  const showAllSeries = () => {
    setActiveSeries({ respuesta: true, abiertos: true, proceso: true, finalizados: true });
  };

  // SVG layout
  const width = 720;
  const height = 280;
  const pad = { left: 62, right: 24, top: 24, bottom: 44 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const rawMax = useMemo(() => {
    let max = 0;
    for (const b of buckets) {
      for (const s of visibleSeries) {
        const val = Number(b[s.field]) || 0;
        if (val > max) max = val;
      }
    }
    return max;
  }, [buckets, visibleSeries]);

  const yMax = computeNiceYMax(rawMax);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const getX = (idx) => {
    if (buckets.length <= 1) return pad.left + plotW / 2;
    return pad.left + (idx / (buckets.length - 1)) * plotW;
  };
  const getY = (val) => pad.top + plotH - (Math.min(Math.max(0, val), yMax) / yMax) * plotH;

  // Identify peak value per active series
  const seriesPeaks = useMemo(() => {
    const peaks = {};
    for (const s of visibleSeries) {
      let maxVal = 0;
      for (const b of buckets) {
        const v = Number(b[s.field]) || 0;
        if (v > maxVal) maxVal = v;
      }
      peaks[s.key] = maxVal;
    }
    return peaks;
  }, [buckets, visibleSeries]);

  const hoveredBucket = hoveredIdx !== null ? buckets[hoveredIdx] || null : null;
  const colWidth = buckets.length > 1 ? plotW / (buckets.length - 1) : plotW;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {title && <h3 className="text-sm font-black text-slate-900">{title}</h3>}
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>

        <div
          className="inline-flex items-center rounded-xl bg-slate-100 p-1 self-start sm:self-auto"
          role="group"
          aria-label="Agrupación temporal"
        >
          <button
            type="button"
            onClick={() => {
              setGranularity('week');
              setHoveredIdx(null);
            }}
            aria-pressed={granularity === 'week'}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              granularity === 'week'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Por Semana
          </button>
          <button
            type="button"
            onClick={() => {
              setGranularity('month');
              setHoveredIdx(null);
            }}
            aria-pressed={granularity === 'month'}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
              granularity === 'month'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Por Mes
          </button>
        </div>
      </div>

      {/* Series Legend Pills */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Etapas visibles">
        {TIMESERIES_SERIES.map((s) => {
          const isOn = activeSeries[s.key];
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => toggleSeries(s.key)}
              aria-pressed={isOn}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition outline-none focus-visible:ring-2 focus-visible:ring-amber-600 ${
                isOn
                  ? 'bg-slate-50 border-slate-300 text-slate-800 shadow-xs'
                  : 'bg-white border-slate-200 text-slate-400 opacity-60 hover:opacity-90'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              <span>{s.label}</span>
            </button>
          );
        })}
        {visibleSeries.length < TIMESERIES_SERIES.length && (
          <button
            type="button"
            onClick={showAllSeries}
            className="text-[11px] font-bold text-amber-800 hover:text-amber-950 px-2 py-1"
          >
            Mostrar todas
          </button>
        )}
      </div>

      {buckets.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed border-slate-200">
          {emptyMessage}
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto overflow-visible select-none"
            role="img"
            aria-label={`${title} (${granularity === 'week' ? 'Por Semana' : 'Por Mes'})`}
          >
            <title>{title}</title>

            {/* Horizontal gridlines & Y-axis labels */}
            {yTicks.map((tick) => {
              const y = getY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    stroke={tick === 0 ? '#cbd5e1' : '#e2e8f0'}
                    strokeDasharray={tick === 0 ? undefined : '4 4'}
                    strokeWidth="1"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {formatDurationMinutes(tick)}
                  </text>
                </g>
              );
            })}

            {/* Active hover vertical guide */}
            {hoveredIdx !== null && buckets[hoveredIdx] && (
              <line
                x1={getX(hoveredIdx)}
                y1={pad.top}
                x2={getX(hoveredIdx)}
                y2={pad.top + plotH}
                stroke="#94a3b8"
                strokeDasharray="3 3"
                strokeWidth="1.5"
              />
            )}

            {/* Series connecting lines */}
            {visibleSeries.map((s) => {
              if (buckets.length < 2) return null;
              const points = buckets
                .map((b, i) => `${getX(i)},${getY(Number(b[s.field]) || 0)}`)
                .join(' ');
              return (
                <polyline
                  key={`line-${s.key}`}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={points}
                  opacity={hoveredIdx !== null ? 0.85 : 0.95}
                />
              );
            })}

            {/* Dots & peak markers */}
            {visibleSeries.map((s) => {
              const peakVal = seriesPeaks[s.key] || 0;
              return buckets.map((b, i) => {
                const val = Number(b[s.field]) || 0;
                const cx = getX(i);
                const cy = getY(val);
                const isPeak = peakVal > 0 && val === peakVal;
                const isHovered = hoveredIdx === i;

                return (
                  <g key={`dot-${s.key}-${b.key}`}>
                    {isPeak && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isHovered ? 11 : 9}
                        fill={s.color}
                        fillOpacity="0.16"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 6 : isPeak ? 5.5 : 4}
                      fill={isPeak || isHovered ? s.color : '#ffffff'}
                      stroke={s.color}
                      strokeWidth="2.5"
                    />
                  </g>
                );
              });
            })}

            {/* X-axis period labels */}
            {buckets.map((b, i) => {
              const x = getX(i);
              const isHovered = hoveredIdx === i;
              return (
                <text
                  key={`xlabel-${b.key}`}
                  x={x}
                  y={height - 14}
                  textAnchor="middle"
                  className={`text-[10px] font-semibold ${
                    isHovered ? 'fill-slate-900 font-bold' : 'fill-slate-500'
                  }`}
                >
                  {b.label}
                </text>
              );
            })}

            {/* Interactive hover/focus columns */}
            {buckets.map((b, i) => {
              const x = getX(i);
              const hitW = Math.max(24, colWidth);
              return (
                <rect
                  key={`hit-${b.key}`}
                  x={x - hitW / 2}
                  y={pad.top}
                  width={hitW}
                  height={plotH + 24}
                  fill="transparent"
                  className="cursor-pointer outline-none"
                  tabIndex={0}
                  role="button"
                  aria-label={`${b.label}: ${b.count} tickets`}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onFocus={() => setHoveredIdx(i)}
                  onBlur={() => setHoveredIdx(null)}
                />
              );
            })}
          </svg>

          {/* Interactive Tooltip */}
          {hoveredBucket && (
            <div
              className="mt-2 sm:mt-0 sm:absolute sm:top-2 z-10 bg-slate-900 text-white rounded-xl px-3.5 py-2.5 shadow-lg text-xs pointer-events-none min-w-[210px]"
              style={{
                left:
                  hoveredIdx !== null && buckets.length > 1
                    ? `${Math.min(Math.max((hoveredIdx / (buckets.length - 1)) * 75, 4), 68)}%`
                    : '50%',
              }}
            >
              <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-700">
                <span className="font-black text-white">{hoveredBucket.label}</span>
                <span className="text-[11px] font-semibold text-slate-300">
                  {hoveredBucket.count} {hoveredBucket.count === 1 ? 'ticket' : 'tickets'}
                </span>
              </div>
              <div className="space-y-1">
                {visibleSeries.map((s) => (
                  <div key={s.key} className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-slate-200">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      {s.label}
                    </span>
                    <span className="font-mono font-bold text-white">
                      {formatDurationMinutes(hoveredBucket[s.field])}
                    </span>
                  </div>
                ))}
                <div className="pt-1 mt-1 border-t border-slate-800 flex items-center justify-between gap-4 text-[11px] text-amber-300">
                  <span>Pico máximo</span>
                  <span className="font-mono font-bold">
                    {formatDurationMinutes(hoveredBucket.peakMaxMinutes)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
