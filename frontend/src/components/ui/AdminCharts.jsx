import React, { useId, useMemo, useState } from 'react';
import { aggregateTicketTimeseries, formatDurationMinutes } from '../../utils/ticketStats';

const DEFAULT_PALETTE = [
  '#141416',
  '#FEC926',
  '#2563EB',
  '#059669',
  '#78716C',
  '#D97706',
  '#DC2626',
];

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x} ${end.y}`;
}

/**
 * 240-degree open-arc executive gauge with smooth stroke sweep and subtle gold gradient.
 */
export function RadialGauge({
  value = null,
  size = 164,
  strokeWidth = 12,
  color = '#FEC926',
  label = 'Cumplimiento',
  sublabel = '',
}) {
  const gradId = useId().replace(/:/g, '');
  const safeVal = value == null || Number.isNaN(Number(value)) ? null : Math.min(100, Math.max(0, Number(value)));
  const cx = size / 2;
  const cy = size / 2 + 6;
  const radius = (size - strokeWidth * 2 - 6) / 2;
  const startAngle = -120;
  const endAngle = 120;
  const sweep = endAngle - startAngle; // 240 deg
  const arcLen = (2 * Math.PI * radius * sweep) / 360;
  const filledLen = safeVal == null ? 0 : (arcLen * safeVal) / 100;
  const trackPath = describeArc(cx, cy, radius, startAngle, endAngle);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size - 10 }}>
      <svg
        viewBox={`0 0 ${size} ${size - 6}`}
        className="h-full w-full overflow-visible"
        role="img"
        aria-label={`${label}: ${safeVal == null ? 'Sin datos' : `${safeVal}%`}`}
      >
        <defs>
          <linearGradient id={`${gradId}-arc`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#D97706" />
            <stop offset="55%" stopColor={color} />
            <stop offset="100%" stopColor="#FDE047" />
          </linearGradient>
        </defs>
        <path
          d={trackPath}
          fill="none"
          className="stroke-stone-200/80 dark:stroke-neutral-800"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
        />
        {safeVal != null && safeVal > 0 && (
          <path
            d={trackPath}
            fill="none"
            stroke={`url(#${gradId}-arc)`}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${filledLen} ${arcLen}`}
            style={{
              transition: 'stroke-dasharray 720ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        )}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-2 text-center">
        <span className="font-mono text-3xl font-bold leading-none tracking-tight tabular-nums text-stone-950 dark:text-white">
          {safeVal == null ? '—' : `${safeVal}%`}
        </span>
        {sublabel && (
          <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-stone-400 dark:text-neutral-500">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Refined Thin-Ring Interactive SVG Donut Chart with crisp center readout and hover spotlight.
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
  selectedKey = null,
  onSelect = null,
}) {
  const [hoveredKey, setHoveredKey] = useState(null);
  const isInteractive = typeof onSelect === 'function';
  const items = data.filter((d) => (Number(d.value) || 0) > 0);
  const total = items.reduce((sum, item) => sum + (Number(item.value) || 0), 0);

  const radius = 58;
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

  const effectiveKey = hoveredKey ?? selectedKey;
  const activeItem =
    effectiveKey !== null
      ? data.find((d, idx) => String(d.key ?? d.label ?? idx) === String(effectiveKey)) || null
      : null;
  const displayValue = activeItem ? (Number(activeItem.value) || 0) : (centerValue ?? total);
  const displayLabel = activeItem ? activeItem.label : centerLabel;

  const handleToggle = (key) => {
    if (!isInteractive) return;
    onSelect(selectedKey !== null && String(selectedKey) === String(key) ? null : key);
  };

  const wrapperClass = embedded
    ? 'flex h-full flex-col gap-5'
    : 'dash-card flex h-full flex-col gap-5 rounded-md border border-stone-200/90 bg-white p-6 dark:border-neutral-800 dark:bg-[#141416]';

  return (
    <div className={wrapperClass}>
      {(title || subtitle) && (
        <div>
          {title && <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">{title}</h3>}
          {subtitle && <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{subtitle}</p>}
        </div>
      )}

      {total === 0 ? (
        <div className="my-auto rounded-md border border-dashed border-stone-200 bg-stone-50/70 py-10 text-center text-xs text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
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
                className="stroke-stone-100 dark:stroke-neutral-800/90"
                strokeWidth="14"
              />
              {segments.map((seg) => {
                const isActive = effectiveKey !== null && String(effectiveKey) === String(seg.key);
                const isDimmed = effectiveKey !== null && !isActive;
                return (
                  <circle
                    key={seg.key}
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="transparent"
                    stroke={seg.color}
                    strokeWidth={isActive ? 19 : 14}
                    strokeDasharray={`${seg.strokeLength} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    strokeLinecap="butt"
                    opacity={isDimmed ? 0.25 : 1}
                    style={{
                      transition: 'stroke-dasharray 540ms cubic-bezier(0.16, 1, 0.3, 1), stroke-dashoffset 540ms cubic-bezier(0.16, 1, 0.3, 1), stroke-width 180ms ease, opacity 180ms ease',
                    }}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => handleToggle(seg.key)}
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
              <span className="mt-1.5 line-clamp-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-400 dark:text-neutral-500">
                {displayLabel}
              </span>
            </div>
          </div>

          <ul className="w-full flex-1 space-y-1" aria-label="Leyenda de gráfica">
            {data.map((item, idx) => {
              const key = item.key ?? item.label ?? idx;
              const value = Number(item.value) || 0;
              const percentage = total > 0 ? Math.round((value / total) * 100) : 0;
              const color = item.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
              const isSelected = selectedKey !== null && String(selectedKey) === String(key);
              const isHighlighted = effectiveKey !== null && String(effectiveKey) === String(key);

              return (
                <li key={key}>
                  <button
                    type="button"
                    aria-pressed={isInteractive ? isSelected : undefined}
                    onMouseEnter={() => setHoveredKey(key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onFocus={() => setHoveredKey(key)}
                    onBlur={() => setHoveredKey(null)}
                    onClick={() => handleToggle(key)}
                    className={`group flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]/70 ${
                      isSelected
                        ? 'bg-stone-100 ring-1 ring-stone-300/80 dark:bg-neutral-800/90 dark:ring-neutral-700'
                        : isHighlighted
                          ? 'bg-stone-100/80 dark:bg-neutral-800/60'
                          : 'hover:bg-stone-50 dark:hover:bg-neutral-800/40'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full transition-transform ${isHighlighted ? 'scale-125' : ''}`}
                        style={{ backgroundColor: color }}
                        aria-hidden="true"
                      />
                      <span
                        className={`truncate ${
                          isSelected
                            ? 'font-semibold text-stone-950 dark:text-white'
                            : 'font-medium text-stone-700 dark:text-neutral-200'
                        }`}
                      >
                        {item.label}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="font-mono font-semibold tabular-nums text-stone-950 dark:text-white">
                        {value}{' '}
                        <span className="font-normal text-stone-400 dark:text-neutral-500">{percentage}%</span>
                      </span>
                      {isInteractive && (
                        <svg
                          viewBox="0 0 16 16"
                          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                            isSelected
                              ? 'translate-x-0.5 text-stone-900 dark:text-[#FEC926]'
                              : 'text-stone-300 group-hover:translate-x-0.5 group-hover:text-stone-500 dark:text-neutral-600 dark:group-hover:text-neutral-300'
                          }`}
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M6 4l4 4-4 4" />
                        </svg>
                      )}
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
 * Interactive Vertical Column Bar Chart with optional stacked status breakdown
 * (Asignados vs Resguardo vs Mantenimiento) and click-to-filter support.
 */
export function VerticalBarChart({
  title,
  subtitle,
  data = [],
  emptyMessage = 'Sin datos suficientes',
  maxItems = 7,
  headerAction = null,
  embedded = false,
  selectedKey = null,
  onSelect = null,
}) {
  const gradId = useId().replace(/:/g, '');
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const visible = data.slice(0, maxItems);
  const maxVal = Math.max(...visible.map((d) => Number(d.value) || 0), 0);
  const total = visible.reduce((sum, d) => sum + (Number(d.value) || 0), 0);
  const hasStacked = visible.some((d) => d.asignados != null || d.resguardo != null);
  const hasMant = visible.some((d) => (Number(d.mantenimiento) || 0) > 0);

  const activeItem =
    hoveredIdx !== null && visible[hoveredIdx]
      ? visible[hoveredIdx]
      : selectedKey != null
        ? visible.find((d) => String(d.key) === String(selectedKey)) || null
        : null;

  const shortenLabel = (label = '') => {
    const clean = String(label).trim();
    const slash = clean.split('/')[0].trim();
    if (slash.length <= 13) return slash;
    const words = slash.split(/\s+/);
    if (words[0].length >= 4 && words.length > 1) return words[0];
    return `${slash.slice(0, 11)}…`;
  };

  const wrapperClass = embedded
    ? 'flex h-full flex-col justify-between gap-5'
    : 'dash-card flex h-full flex-col justify-between gap-5 rounded-md border border-stone-200/90 bg-white p-6 dark:border-neutral-800 dark:bg-[#141416]';

  return (
    <div className={wrapperClass}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {title && <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">{title}</h3>}
          {subtitle && <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {hasStacked && (
            <div className="flex items-center gap-3 text-[11px] text-stone-500 dark:text-neutral-400" aria-label="Leyenda de columnas">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
                Asignados
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#FEC926]" aria-hidden="true" />
                Resguardo
              </span>
              {hasMant && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
                  Mant.
                </span>
              )}
            </div>
          )}
          {headerAction}
        </div>
      </div>

      {visible.length === 0 || maxVal === 0 ? (
        <div className="my-auto rounded-md border border-dashed border-stone-200 bg-stone-50/70 py-12 text-center text-xs text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Interactive hover / selected detail readout */}
          <div className="flex min-h-[24px] flex-wrap items-center justify-between gap-2 text-xs">
            {activeItem ? (
              <>
                <span className="truncate font-semibold text-stone-950 dark:text-white">
                  {activeItem.label}
                </span>
                {hasStacked ? (
                  <span className="flex shrink-0 flex-wrap items-center gap-2 font-mono text-[11px]">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {Number(activeItem.asignados) || 0} asignados
                    </span>
                    <span className="text-stone-300 dark:text-neutral-700">·</span>
                    <span className="font-semibold text-amber-700 dark:text-[#FEC926]">
                      {Number(activeItem.resguardo) || 0} resguardo
                    </span>
                    <span className="text-stone-400 dark:text-neutral-500">
                      ({activeItem.value} total)
                    </span>
                  </span>
                ) : (
                  <span className="shrink-0 font-mono font-semibold text-amber-700 dark:text-[#FEC926]">
                    {activeItem.value} unidades ·{' '}
                    {total > 0 ? Math.round((activeItem.value / total) * 100) : 0}%
                  </span>
                )}
              </>
            ) : (
              <>
                <span className="text-stone-400 dark:text-neutral-500">
                  {onSelect ? 'Haz clic en una categoría para filtrar' : `Top ${visible.length} categorías`}
                </span>
                <span className="font-mono font-medium text-stone-500 dark:text-neutral-400">
                  {total} activos
                </span>
              </>
            )}
          </div>

          {/* Vertical bars grid */}
          <div className="relative pt-2">
            {/* Subtle horizontal reference guides */}
            <div className="pointer-events-none absolute inset-x-0 top-2 bottom-9 flex flex-col justify-between" aria-hidden="true">
              <div className="border-t border-dashed border-stone-200/70 dark:border-neutral-800/80" />
              <div className="border-t border-dashed border-stone-200/70 dark:border-neutral-800/80" />
              <div className="border-t border-stone-200 dark:border-neutral-800" />
            </div>

            <div
              className="relative grid items-end gap-2 sm:gap-3"
              style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}
              role="list"
              aria-label={title || 'Gráfica de columnas'}
            >
              {visible.map((item, idx) => {
                const val = Number(item.value) || 0;
                const heightPct = maxVal > 0 ? Math.max(val > 0 ? 10 : 0, Math.round((val / maxVal) * 100)) : 0;
                const isSelected = selectedKey != null && String(item.key) === String(selectedKey);
                const isHovered = hoveredIdx === idx;
                const isFocused = isHovered || isSelected;
                const isDimmed =
                  (hoveredIdx !== null && !isHovered) ||
                  (hoveredIdx === null && selectedKey != null && !isSelected);

                const asig = Number(item.asignados) || 0;
                const resg = Number(item.resguardo) || 0;
                const mant = Number(item.mantenimiento) || 0;
                const stackSum = Math.max(asig + resg + mant, val, 1);
                const asigPct = (asig / stackSum) * 100;
                const resgPct = (resg / stackSum) * 100;
                const mantPct = (mant / stackSum) * 100;

                return (
                  <button
                    key={item.key ?? item.label ?? idx}
                    type="button"
                    role="listitem"
                    aria-pressed={onSelect ? isSelected : undefined}
                    onClick={onSelect ? () => onSelect(isSelected ? null : item.key) : undefined}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx(null)}
                    className={`group flex cursor-pointer flex-col items-center outline-none transition-opacity duration-150 ${
                      isDimmed ? 'opacity-40' : 'opacity-100'
                    }`}
                  >
                    <span
                      className={`mb-1.5 font-mono text-xs font-bold tabular-nums transition-colors ${
                        isFocused
                          ? 'text-stone-950 dark:text-[#FEC926]'
                          : 'text-stone-700 dark:text-neutral-300'
                      }`}
                    >
                      {val}
                    </span>

                    <div className="flex h-36 w-full max-w-[44px] items-end justify-center">
                      {hasStacked ? (
                        <div
                          className={`dash-col-fill flex w-full flex-col-reverse overflow-hidden rounded-t-[4px] bg-stone-200 transition-all duration-150 dark:bg-neutral-700 ${
                            isSelected ? 'ring-2 ring-stone-950 ring-offset-2 ring-offset-white dark:ring-[#FEC926] dark:ring-offset-[#141416]' : ''
                          }`}
                          style={{
                            height: `${heightPct}%`,
                            animationDelay: `${idx * 55}ms`,
                          }}
                        >
                          {asig > 0 && (
                            <div
                              className="w-full bg-emerald-600 transition-all duration-300"
                              style={{ height: `${asigPct}%` }}
                            />
                          )}
                          {resg > 0 && (
                            <div
                              className="w-full bg-[#FEC926] transition-all duration-300"
                              style={{ height: `${resgPct}%` }}
                            />
                          )}
                          {mant > 0 && (
                            <div
                              className="w-full bg-blue-600 transition-all duration-300"
                              style={{ height: `${mantPct}%` }}
                            />
                          )}
                        </div>
                      ) : (
                        <div
                          className={`dash-col-fill w-full rounded-t-[4px] transition-colors duration-150 ${
                            isFocused
                              ? 'bg-[#D97706]'
                              : idx === 0
                                ? 'bg-[#FEC926]'
                                : 'bg-stone-900 dark:bg-neutral-500'
                          }`}
                          style={{
                            height: `${heightPct}%`,
                            animationDelay: `${idx * 55}ms`,
                          }}
                        />
                      )}
                    </div>

                    <span
                      className={`mt-2.5 w-full truncate text-center text-[11px] transition-colors ${
                        isSelected
                          ? 'font-semibold text-stone-950 dark:text-[#FEC926]'
                          : 'font-medium text-stone-500 group-hover:text-stone-950 dark:text-neutral-400 dark:group-hover:text-white'
                      }`}
                      title={item.label}
                    >
                      {shortenLabel(item.label)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {/* Keep gradId referenced cleanly */}
          <span className="sr-only" data-chart-id={gradId} />
        </div>
      )}
    </div>
  );
}

/**
 * Animated Horizontal Bar Chart with optional avatar initials (leaderboard mode).
 */
export function HorizontalBarChart({
  title,
  subtitle,
  data = [],
  barColor = '#FEC926',
  barColorEnd = null,
  valueSuffix = '',
  renderSubtext,
  renderLeading = null,
  showInitials = false,
  emptyMessage = 'Sin datos suficientes',
  maxItems = 6,
  headerAction = null,
  footer = null,
  embedded = false,
}) {
  const visible = data.slice(0, maxItems);
  const maxVal = Math.max(...visible.map((d) => Number(d.value) || 0), 0);
  const total = visible.reduce((sum, d) => sum + (Number(d.value) || 0), 0);

  const initialsOf = (name = '') => {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'TI';
    return ((parts[0][0] || '') + (parts[1]?.[0] || parts[0][1] || '')).toUpperCase();
  };

  const wrapperClass = embedded
    ? 'flex h-full flex-col gap-5'
    : 'dash-card flex h-full flex-col gap-5 rounded-md border border-stone-200/90 bg-white p-6 dark:border-neutral-800 dark:bg-[#141416]';

  return (
    <div className={wrapperClass}>
      {(title || subtitle || headerAction) && (
        <div className="flex items-start justify-between gap-3">
          <div>
            {title && <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{subtitle}</p>}
          </div>
          {headerAction}
        </div>
      )}

      {visible.length === 0 || maxVal === 0 ? (
        <div className="my-auto rounded-md border border-dashed border-stone-200 bg-stone-50/70 py-10 text-center text-xs text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
          {emptyMessage}
        </div>
      ) : (
        <div className="space-y-3" role="list" aria-label={title || 'Gráfica de barras'}>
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
                className="group flex items-center gap-3 rounded-lg px-1.5 -mx-1.5 py-1 transition-colors hover:bg-stone-50 dark:hover:bg-neutral-800/35"
              >
                {renderLeading
                  ? renderLeading(item, idx)
                  : showInitials && (
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                          idx === 0
                            ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                            : 'bg-stone-100 text-stone-700 dark:bg-neutral-800 dark:text-neutral-300'
                        }`}
                        aria-hidden="true"
                      >
                        {initialsOf(item.label)}
                      </span>
                    )}

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-stone-800 dark:text-neutral-200">{item.label}</span>
                    <span className="shrink-0 font-mono font-semibold tabular-nums text-stone-950 dark:text-white">
                      {value}
                      {valueSuffix}{' '}
                      <span className="font-normal text-stone-400 dark:text-neutral-500">{sharePct}%</span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-100 dark:bg-neutral-800/90">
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
              </div>
            );
          })}
        </div>
      )}

      {footer && visible.length > 0 && maxVal > 0 && (
        <div className="mt-auto border-t border-stone-100 pt-3.5 text-[11px] text-stone-500 dark:border-neutral-800/80 dark:text-neutral-400">
          {footer}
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
 * Fritsch-Carlson monotone cubic Hermite spline (matches d3.curveMonotoneX).
 * Guarantees smooth curves without overshooting local peaks or dipping below baseline.
 */
function buildSmoothSplinePath(points, minY = -Infinity, maxY = Infinity) {
  const clampY = (y) => Math.min(maxY, Math.max(minY, y));
  const n = points.length;
  if (n === 0) return '';
  if (n === 1) return `M ${points[0].x} ${points[0].y}`;
  if (n === 2) {
    const [p0, p1] = points;
    const dx = (p1.x - p0.x) / 3;
    return `M ${p0.x} ${p0.y} C ${p0.x + dx} ${p0.y}, ${p1.x - dx} ${p1.y}, ${p1.x} ${p1.y}`;
  }

  const m = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    m[i] = dx !== 0 ? (points[i + 1].y - points[i].y) / dx : 0;
  }

  const t = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      t[i] = 0;
    } else {
      t[i] = (m[i - 1] + m[i]) / 2;
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
    } else {
      const a = t[i] / m[i];
      const b = t[i + 1] / m[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const s = 3 / h;
        t[i] = s * a * m[i];
        t[i + 1] = s * b * m[i];
      }
    }
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const dx = (p2.x - p1.x) / 3;
    const cp1x = p1.x + dx;
    const cp1y = clampY(p1.y + dx * t[i]);
    const cp2x = p2.x - dx;
    const cp2y = clampY(p2.y - dx * t[i + 1]);
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/**
 * Smooth Cubic-Bezier Spline Area Chart with integrated KPI summary header.
 */
export function TimeSeriesDotChart({
  title = 'Tiempos de atención',
  subtitle = '',
  tickets = [],
  emptyMessage = 'Sin tickets con fechas registradas para graficar',
  defaultGranularity = 'week',
  embedded = false,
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

  // Overall weighted averages across periods for the inline KPI summary strip
  const summaryAverages = useMemo(() => {
    let totalCount = 0;
    let respSum = 0;
    let procSum = 0;
    let totalSum = 0;
    for (const b of buckets) {
      const c = Number(b.count) || 0;
      totalCount += c;
      respSum += (Number(b.respuestaAvg) || 0) * c;
      procSum += (Number(b.procesoAvg) || 0) * c;
      totalSum += (Number(b.finalizadosAvg) || 0) * c;
    }
    if (!totalCount) return null;
    return {
      respuesta: Math.round(respSum / totalCount),
      proceso: Math.round(procSum / totalCount),
      ciclo: Math.round(totalSum / totalCount),
      totalCount,
    };
  }, [buckets]);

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
  const height = 225;
  const pad = { left: 56, right: 20, top: 16, bottom: 34 };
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

  const wrapperClass = embedded
    ? 'flex h-full flex-col justify-between gap-4'
    : 'dash-card flex h-full flex-col justify-between gap-4 rounded-md border border-stone-200/90 bg-white p-6 dark:border-neutral-800 dark:bg-[#141416]';

  return (
    <div className={wrapperClass}>
      <div className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            {title && <h3 className="text-sm font-semibold tracking-tight text-stone-950 dark:text-white">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-stone-500 dark:text-neutral-400">{subtitle}</p>}
          </div>

          <div
            className="inline-flex items-center self-start rounded-md border border-stone-200 bg-stone-50 p-0.5 dark:border-neutral-800 dark:bg-neutral-900 sm:self-auto"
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
              className={`cursor-pointer rounded-[4px] px-3 py-1 text-xs font-semibold transition-colors ${
                granularity === 'week'
                  ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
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
              className={`cursor-pointer rounded-[4px] px-3 py-1 text-xs font-semibold transition-colors ${
                granularity === 'month'
                  ? 'bg-[#111112] text-[#FEC926] dark:bg-[#FEC926] dark:text-neutral-950'
                  : 'text-stone-600 hover:text-stone-950 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              Mes
            </button>
          </div>
        </div>

        {/* Inline average KPI summary strip (clean hairline dividers, no nested box) */}
        {summaryAverages && (
          <div className="grid grid-cols-3 divide-x divide-stone-200/80 border-y border-stone-100 py-3 dark:divide-neutral-800 dark:border-neutral-800/80">
            <div className="pr-3">
              <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Asignación prom.</span>
              <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-stone-950 dark:text-white">
                {formatDurationMinutes(summaryAverages.respuesta)}
              </p>
            </div>
            <div className="px-3">
              <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Atención prom.</span>
              <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-blue-700 dark:text-blue-400">
                {formatDurationMinutes(summaryAverages.proceso)}
              </p>
            </div>
            <div className="pl-3">
              <span className="text-[11px] font-medium text-stone-500 dark:text-neutral-400">Ciclo total prom.</span>
              <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatDurationMinutes(summaryAverages.ciclo)}
              </p>
            </div>
          </div>
        )}

        {/* Controles de series */}
        <div className="flex flex-wrap items-center gap-4" role="group" aria-label="Etapas visibles">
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
                    : 'text-stone-400 opacity-35 hover:opacity-80 dark:text-neutral-500'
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
      </div>

      {buckets.length === 0 ? (
        <div className="my-auto rounded-md border border-dashed border-stone-200 bg-stone-50/70 py-10 text-center text-xs text-stone-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400">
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
                  <stop offset="0%" stopColor={s.color} stopOpacity="0.22" />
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
                    className={tick === 0 ? 'stroke-stone-300 dark:stroke-neutral-700' : 'stroke-stone-200/80 dark:stroke-neutral-800'}
                    strokeDasharray={tick === 0 ? undefined : '3 4'}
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

            {/* Translucent curved spline area fills */}
            {buckets.length >= 2 && visibleSeries.map((s) => {
              const pts = buckets.map((b, i) => ({ x: getX(i), y: getY(Number(b[s.field]) || 0) }));
              const spline = buildSmoothSplinePath(pts, pad.top, baselineY);
              const areaPath = `${spline} L ${pts[pts.length - 1].x} ${baselineY} L ${pts[0].x} ${baselineY} Z`;
              return (
                <path
                  key={`area-${s.key}`}
                  d={areaPath}
                  fill={`url(#${gradPrefix}-area-${s.key})`}
                  opacity={s.key === 'finalizados' || s.key === 'proceso' ? 0.95 : 0.45}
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

            {/* Smooth cubic Bezier spline curves */}
            {buckets.length >= 2 && visibleSeries.map((s) => {
              const pts = buckets.map((b, i) => ({ x: getX(i), y: getY(Number(b[s.field]) || 0) }));
              const spline = buildSmoothSplinePath(pts, pad.top, baselineY);
              return (
                <path
                  key={`line-${s.key}`}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d={spline}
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
                      fill={isPeak || isHovered ? s.color : undefined}
                      className={isPeak || isHovered ? undefined : 'fill-white dark:fill-[#131316]'}
                      stroke={s.color}
                      strokeWidth="2.2"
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
                  y={height - 8}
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
              className="pointer-events-none z-10 mt-2 min-w-[210px] rounded-lg border border-neutral-800 bg-[#111112] px-3.5 py-2.5 text-xs text-white shadow-md sm:absolute sm:top-2 sm:mt-0"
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
