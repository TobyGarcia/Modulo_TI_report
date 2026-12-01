import React, { useState } from 'react';

const DEFAULT_PALETTE = [
  '#059669',
  '#2563eb',
  '#d97706',
  '#4f46e5',
  '#0891b2',
  '#e11d48',
  '#7c3aed',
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
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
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
  barColor = '#2563eb',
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
