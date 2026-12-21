import React, { useId, useMemo, useState } from 'react';
import { aggregateTicketTimeseries, formatDurationMinutes } from '../../utils/ticketStats';

const DEFAULT_PALETTE = [
  '#141416',
  '#FEC926',
  '#2563EB',
  '#059669',
  '#78716C',
  '#B45309',
  '#DC2626',
];

/**
 * Animated Radial Progress Gauge (e.g., Preventive Maintenance Compliance).
 */
export function RadialGauge({
  value = null,
  size = 128,
  strokeWidth = 11,
  color = '#FEC926',
  label = 'Cumplimiento',
  sublabel = '',
}) {
  const safeVal = value == null || Number.isNaN(Number(value)) ? null : Math.min(100, Math.max(0, Number(value)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = safeVal == null ? circumference : circumference * (1 - safeVal / 100);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" role="img" aria-label={`${label}: ${safeVal == null ? 'Sin datos' : `${safeVal}%`}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="transparent"
          className="stroke-stone-100 dark:stroke-neutral-800"
          strokeWidth={strokeWidth}
        />
        {safeVal != null && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
            style={{ transition: 'stroke-dashoffset 680ms cubic-bezier(0.16, 1, 0.3, 1)' }}
          />
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-2xl font-bold leading-none tabular-nums text-stone-950 dark:text-white">
          {safeVal == null ? '—' : `${safeVal}%`}
        </span>
        {sublabel && (
          <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-stone-500 dark:text-neutral-400">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Interactive SVG Donut Chart with smooth arc transitions and balanced vertical layout.
 */
export function DonutChart({
  title,
  subtitle,
  data = [],
  centerLabel = 'Total',
  centerValue,
  emptyMessage = 'Sin datos disponibles',
  ariaLabel,
  embedded = false,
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

  const wrapperClass = embedded
    ? 'flex flex-col gap-4'
    : 'dash-card flex flex-col gap-4 rounded-xl border border-stone-200/90 bg-white p-5 dark:border-neutral-800 dark:bg-[#141416]';

  return (
    <div className={wrapperClass}>
      {(title || subtitle) && (
        <div>
          {title && <h3 className="text-sm font-semibold text-stone-950 dark:text-white">{title}</h3>}
          {subtitle && <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{subtitle}</p>}
        </div>
      )}

      {total === 0 ? (
        <div className="my-auto rounded-lg border border-dashed border-stone-200 bg-stone-50/70 py-10 text-center text-xs text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
          {emptyMessage}
        </div>
      ) : (
        <div className="my-auto flex flex-col items-center gap-5 sm:flex-row">
          <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
            <svg
              viewBox="0 0 160 160"
              className="h-full w-full -rotate-90"
              role="img"
              aria-label={ariaLabel || title || 'Gráfica de distribución'}
            >
              <title>{title || 'Gráfica de distribución'}</title>
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="transparent"
                className="stroke-stone-100 dark:stroke-neutral-800"
                strokeWidth="18"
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
                    strokeWidth={isActive ? 23 : 18}
                    strokeDasharray={`${seg.strokeLength} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.3 : 1}
                    style={{ transition: 'stroke-dasharray 520ms cubic-bezier(0.16, 1, 0.3, 1), stroke-dashoffset 520ms cubic-bezier(0.16, 1, 0.3, 1), stroke-width 180ms ease, opacity 180ms ease' }}
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveKey(seg.key)}
                    onMouseLeave={() => setActiveKey(null)}
                  >
                    <title>{`${seg.label}: ${seg.value} (${seg.percentage}%)`}</title>
                  </circle>
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              <span className="font-mono text-2xl font-bold leading-none tabular-nums text-stone-950 transition-all dark:text-white">
                {displayValue}
              </span>
              <span className="mt-1 line-clamp-2 text-[10px] font-medium uppercase tracking-wider text-stone-500 dark:text-neutral-400">
                {displayLabel}
              </span>
            </div>
          </div>

          <ul className="w-full flex-1 divide-y divide-stone-100 dark:divide-neutral-800/80" aria-label="Leyenda de gráfica">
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
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-xs transition-colors outline-none ${
                      isActive
                        ? 'bg-stone-100/90 dark:bg-neutral-800/70'
                        : 'hover:bg-stone-50 dark:hover:bg-neutral-800/40'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full transition-transform ${isActive ? 'scale-125' : ''}`}
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-stone-700 dark:text-neutral-200">{item.label}</span>
                    </span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-stone-950 dark:text-white">
                      {value}{' '}
                      <span className="font-normal text-stone-400 dark:text-neutral-500">({percentage}%)</span>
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
 * Animated Horizontal Bar Chart with subtle gradient fills and interactive hover highlight.
 */
export function HorizontalBarChart({
  title,
  subtitle,
  data = [],
  barColor = '#FEC926',
  barColorEnd = null,
  valueSuffix = '',
  renderSubtext,
  emptyMessage = 'Sin datos suficientes',
  maxItems = 6,
  headerAction = null,
}) {
  const visible = data.slice(0, maxItems);
  const maxVal = Math.max(...visible.map((d) => Number(d.value) || 0), 0);
  const total = visible.reduce((sum, d) => sum + (Number(d.value) || 0), 0);

  return (
    <div className="dash-card flex flex-col gap-4 rounded-xl border border-stone-200/90 bg-white p-5 dark:border-neutral-800 dark:bg-[#141416]">
      {(title || subtitle || headerAction) && (
        <div className="flex items-start justify-between gap-3">
          <div>
            {title && <h3 className="text-sm font-semibold text-stone-950 dark:text-white">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{subtitle}</p>}
          </div>
          {headerAction}
        </div>
      )}

      {visible.length === 0 || maxVal === 0 ? (
        <div className="my-auto rounded-lg border border-dashed border-stone-200 bg-stone-50/70 py-10 text-center text-xs text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-3.5" role="list" aria-label={title || 'Gráfica de barras'}>
          {visible.map((item, idx) => {
            const value = Number(item.value) || 0;
            const widthPct = maxVal > 0 ? Math.max(value > 0 ? 5 : 0, Math.round((value / maxVal) * 100)) : 0;
            const sharePct = total > 0 ? Math.round((value / total) * 100) : 0;
            const start = item.color || barColor;
            const background = barColorEnd
              ? `linear-gradient(90deg, ${start} 0%, ${barColorEnd} 100%)`
              : start;

            return (
              <div
                key={item.key ?? item.label ?? idx}
                role="listitem"
                className="group space-y-1.5 rounded-md px-1 -mx-1 py-0.5 transition-colors hover:bg-stone-50/90 dark:hover:bg-neutral-800/30"
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="truncate font-medium text-stone-800 dark:text-neutral-200">{item.label}</span>
                  <span className="shrink-0 font-mono font-semibold tabular-nums text-stone-950 dark:text-white">
                    {value}
                    {valueSuffix}{' '}
                    <span className="font-normal text-stone-400 dark:text-neutral-500">({sharePct}%)</span>
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800/90">
                  <div
                    className="dash-bar-fill h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${widthPct}%`,
                      background,
                      animationDelay: `${idx * 45}ms`,
                    }}
                    role="progressbar"
                    aria-valuenow={value}
                    aria-valuemin={0}
                    aria-valuemax={maxVal}
                    aria-label={`${item.label}: ${value}${valueSuffix}`}
                  />
                </div>
                {renderSubtext && (
                  <div className="text-[11px] text-stone-500 dark:text-neutral-400">{renderSubtext(item)}</div>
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
  { key: 'respuesta', field: 'respuestaAvg', label: 'Asignación', color: '#FEC926' },
  { key: 'abiertos', field: 'abiertosAvg', label: 'Espera', color: '#78716C' },
  { key: 'proceso', field: 'procesoAvg', label: 'Atención', color: '#2563EB' },
  { key: 'finalizados', field: 'finalizadosAvg', label: 'Ciclo total', color: '#059669' },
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
 * Interactive SVG Area + Line + Dot Chart for ticket lifecycle times by week or month.
 */
export function TimeSeriesDotChart({
  title = 'Tiempos de atención',
  subtitle = '',
  tickets = [],
  emptyMessage = 'Sin tickets con fechas registradas para graficar',
  defaultGranularity = 'week',
}) {
  const gradPrefix = useId().replace(/:/g, '');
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

  const width = 720;
  const height = 250;
  const pad = { left: 58, right: 20, top: 18, bottom: 38 };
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
  const baselineY = pad.top + plotH;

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
    <div className="dash-card flex flex-col gap-4 rounded-xl border border-stone-200/90 bg-white p-5 dark:border-neutral-800 dark:bg-[#141416]">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          {title && <h3 className="text-sm font-semibold text-stone-950 dark:text-white">{title}</h3>}
          {subtitle && <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{subtitle}</p>}
        </div>

        <div
          className="inline-flex items-center self-start rounded-lg border border-stone-200 bg-stone-50 p-0.5 dark:border-neutral-800 dark:bg-neutral-900 sm:self-auto"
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
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
              granularity === 'week'
                ? 'bg-stone-950 text-[#FEC926] shadow-xs dark:bg-[#FEC926] dark:text-neutral-950'
                : 'text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            Semana
          </button>
          <button
            type="button"
            onClick={() => {
              setGranularity('month');
              setHoveredIdx(null);
            }}
            aria-pressed={granularity === 'month'}
            className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
              granularity === 'month'
                ? 'bg-stone-950 text-[#FEC926] shadow-xs dark:bg-[#FEC926] dark:text-neutral-950'
                : 'text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            Mes
          </button>
        </div>
      </div>

      {/* Controles de series */}
      <div className="flex flex-wrap items-center gap-4 border-b border-stone-100 pb-3 dark:border-neutral-800/80" role="group" aria-label="Etapas visibles">
        {TIMESERIES_SERIES.map((s) => {
          const isOn = activeSeries[s.key];
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => toggleSeries(s.key)}
              aria-pressed={isOn}
              className={`inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium transition-opacity outline-none ${
                isOn
                  ? 'text-stone-800 dark:text-neutral-200'
                  : 'text-stone-400 opacity-40 hover:opacity-80 dark:text-neutral-500'
              }`}
            >
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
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
            className="cursor-pointer text-xs font-medium text-stone-600 underline hover:text-stone-950 dark:text-[#FEC926]"
          >
            Todas
          </button>
        )}
      </div>

      {buckets.length === 0 ? (
        <div className="my-auto rounded-lg border border-dashed border-stone-200 bg-stone-50/70 py-10 text-center text-xs text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
          {emptyMessage}
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-auto w-full select-none overflow-visible"
            role="img"
            aria-label={`${title} (${granularity === 'week' ? 'Por Semana' : 'Por Mes'})`}
          >
            <title>{title}</title>

            <defs>
              {TIMESERIES_SERIES.map((s) => (
                <linearGradient key={s.key} id={`${gradPrefix}-area-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity="0.18" />
                  <stop offset="100%" stopColor={s.color} stopOpacity="0" />
                </linearGradient>
              ))}
            </defs>

            {yTicks.map((tick) => {
              const y = getY(tick);
              return (
                <g key={tick}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    className={tick === 0 ? 'stroke-stone-300 dark:stroke-neutral-700' : 'stroke-stone-200 dark:stroke-neutral-800'}
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                    strokeWidth="1"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-stone-400 font-mono text-[10px] dark:fill-neutral-500"
                  >
                    {formatDurationMinutes(tick)}
                  </text>
                </g>
              );
            })}

            {/* Translucent area fills under curves */}
            {buckets.length >= 2 && visibleSeries.map((s) => {
              const linePts = buckets.map((b, i) => `${getX(i)},${getY(Number(b[s.field]) || 0)}`);
              const areaPath = `M ${getX(0)},${baselineY} L ${linePts.join(' L ')} L ${getX(buckets.length - 1)},${baselineY} Z`;
              return (
                <path
                  key={`area-${s.key}`}
                  d={areaPath}
                  fill={`url(#${gradPrefix}-area-${s.key})`}
                  opacity={s.key === 'finalizados' || s.key === 'proceso' ? 0.9 : 0.45}
                />
              );
            })}

            {hoveredIdx !== null && buckets[hoveredIdx] && (
              <line
                x1={getX(hoveredIdx)}
                y1={pad.top}
                x2={getX(hoveredIdx)}
                y2={baselineY}
                className="stroke-stone-400 dark:stroke-neutral-600"
                strokeDasharray="3 3"
                strokeWidth="1.25"
              />
            )}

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
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={points}
                  opacity={hoveredIdx !== null ? 0.9 : 1}
                />
              );
            })}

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
                    {(isPeak || isHovered) && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isHovered ? 10 : 8}
                        fill={s.color}
                        fillOpacity="0.18"
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 5.5 : isPeak ? 4.5 : 3.5}
                      fill={isPeak || isHovered ? s.color : '#ffffff'}
                      stroke={s.color}
                      strokeWidth="2"
                      style={{ transition: 'r 140ms ease' }}
                    />
                  </g>
                );
              });
            })}

            {buckets.map((b, i) => {
              const x = getX(i);
              const isHovered = hoveredIdx === i;
              return (
                <text
                  key={`xlabel-${b.key}`}
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`text-[10px] font-medium ${
                    isHovered
                      ? 'fill-stone-950 font-semibold dark:fill-white'
                      : 'fill-stone-500 dark:fill-neutral-400'
                  }`}
                >
                  {b.label}
                </text>
              );
            })}

            {buckets.map((b, i) => {
              const x = getX(i);
              const hitW = Math.max(24, colWidth);
              return (
                <rect
                  key={`hit-${b.key}`}
                  x={x - hitW / 2}
                  y={pad.top}
                  width={hitW}
                  height={plotH + 20}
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

          {hoveredBucket && (
            <div
              className="pointer-events-none z-10 mt-2 min-w-[205px] rounded-lg border border-neutral-800 bg-[#111112]/95 px-3.5 py-2.5 text-xs text-white shadow-xl backdrop-blur-sm sm:absolute sm:top-2 sm:mt-0"
              style={{
                left:
                  hoveredIdx !== null && buckets.length > 1
                    ? `${Math.min(Math.max((hoveredIdx / (buckets.length - 1)) * 75, 4), 68)}%`
                    : '50%',
              }}
            >
              <div className="mb-1.5 flex items-center justify-between gap-3 border-b border-neutral-800 pb-1.5">
                <span className="font-semibold text-white">{hoveredBucket.label}</span>
                <span className="font-mono text-[11px] text-neutral-400">
                  {hoveredBucket.count} {hoveredBucket.count === 1 ? 'ticket' : 'tickets'}
                </span>
              </div>
              <div className="space-y-1">
                {visibleSeries.map((s) => (
                  <div key={s.key} className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-neutral-300">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      {s.label}
                    </span>
                    <span className="font-mono font-semibold text-white">
                      {formatDurationMinutes(hoveredBucket[s.field])}
                    </span>
                  </div>
                ))}
                <div className="mt-1 flex items-center justify-between gap-4 border-t border-neutral-800 pt-1 text-[11px] text-[#FEC926]">
                  <span>Pico máximo</span>
                  <span className="font-mono font-semibold">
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
