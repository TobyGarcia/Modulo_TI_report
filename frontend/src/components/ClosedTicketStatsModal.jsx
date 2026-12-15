import React, { useEffect } from 'react';
import { Calendar, Clock, Monitor, Star, User, Wrench, X, Maximize2 } from 'lucide-react';
import Modal from './ui/Modal';
import {
  computeTicketIndividualStats,
  formatDateTime,
  formatDurationMinutes,
} from '../utils/ticketStats';

const PRIORITY_BADGE = {
  critica: 'bg-red-50 text-red-700 border-red-200',
  alta: 'bg-[#FFF9E6] text-[#8A6500] border-[#FCE48D]',
  media: 'bg-neutral-100 text-black border-neutral-300',
  baja: 'bg-neutral-50 text-neutral-600 border-neutral-200',
};

function StarRating({ value }) {
  const rating = Number(value) || 0;
  if (!rating) {
    return <span className="text-xs text-slate-400">Sin calificación registrada</span>;
  }
  return (
    <div className="flex items-center gap-1" aria-label={`Calificación: ${rating} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`w-3.5 h-3.5 ${
            star <= rating ? 'text-amber-400 fill-amber-400' : 'text-slate-200'
          }`}
        />
      ))}
      <span className="ml-1 text-xs font-black text-amber-700">{rating} / 5</span>
    </div>
  );
}

function TicketStatsBody({ ticket, compact = false }) {
  const stats = computeTicketIndividualStats(ticket);
  const priorityClass =
    PRIORITY_BADGE[(ticket.prioridad || '').toLowerCase()] || PRIORITY_BADGE.media;
  const equipmentLabel = [ticket.hostname, ticket.marca, ticket.modelo]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-3 text-xs">
      {/* Metadata Badges */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="px-2 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
          {String(ticket.estado || 'cerrado').replace('_', ' ')}
        </span>
        <span className={`px-2 py-0.5 rounded-full font-bold border uppercase text-[10px] ${priorityClass}`}>
          Prioridad: {ticket.prioridad || 'media'}
        </span>
        <span className="px-2 py-0.5 rounded-full font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          {ticket.categoria_falla || 'General'}
        </span>
      </div>

      {/* Solicitante, Técnico, Equipo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50 rounded-xl p-3 border border-slate-100">
        <div className="flex items-start gap-2">
          <User className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Solicitante</span>
            <span className="font-bold text-slate-800 block truncate">
              {ticket.solicitante_nombre || '—'}
            </span>
            <span className="text-[11px] text-slate-500 block truncate">
              {ticket.area_solicitante || 'Área general'}
            </span>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Wrench className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Técnico asignado</span>
            <span className="font-bold text-slate-800 block truncate">
              {ticket.tecnico_nombre || 'Sin asignar'}
            </span>
            {ticket.tipo_servicio && (
              <span className="text-[11px] text-slate-500 capitalize block">
                Servicio {ticket.tipo_servicio}
              </span>
            )}
          </div>
        </div>

        <div className="sm:col-span-2 flex items-start gap-2 pt-1 border-t border-slate-200/70">
          <Monitor className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold text-slate-400 block">Equipo / Activo</span>
            <span className="font-semibold text-slate-800 block truncate">
              {equipmentLabel || 'Reporte general (sin equipo vinculado)'}
            </span>
            {ticket.serial && (
              <span className="text-[11px] font-mono text-slate-500">Serial: {ticket.serial}</span>
            )}
          </div>
        </div>
      </div>

      {/* Tiempos y métricas calculadas */}
      <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-black text-amber-950 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-800" />
            Métricas individuales de tiempo
          </span>
          {stats.calendarMinutes !== null && (
            <span className="text-[10px] font-bold text-amber-800 bg-white px-2 py-0.5 rounded-md border border-amber-100">
              Ciclo total: {formatDurationMinutes(stats.calendarMinutes)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
          <div className="bg-white rounded-lg p-2 border border-amber-100/80">
            <span className="text-[10px] text-slate-500 font-semibold block">Respuesta</span>
            <span className="font-black text-slate-900">{formatDurationMinutes(stats.responseMinutes)}</span>
          </div>
          <div className="bg-white rounded-lg p-2 border border-amber-100/80">
            <span className="text-[10px] text-slate-500 font-semibold block">Análisis</span>
            <span className="font-black text-slate-900">{formatDurationMinutes(stats.analysisMinutes)}</span>
          </div>
          <div className="bg-white rounded-lg p-2 border border-amber-100/80">
            <span className="text-[10px] text-slate-500 font-semibold block">Atención</span>
            <span className="font-black text-slate-900">{formatDurationMinutes(stats.attentionMinutes)}</span>
          </div>
          <div className="bg-black text-white rounded-lg p-2">
            <span className="text-[10px] text-[#FEC926] font-semibold block">Total laboral</span>
            <span className="font-black tabular-nums">{formatDurationMinutes(stats.totalBusinessMinutes)}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] pt-1 text-slate-600">
          <p className="flex items-center gap-1 truncate">
            <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
            <span><b>Creación:</b> {formatDateTime(ticket.created_at)}</span>
          </p>
          <p className="truncate">
            <b>Inicio atención:</b> {formatDateTime(ticket.fecha_inicio_atencion)}
          </p>
          <p className="truncate">
            <b>Resolución:</b> {formatDateTime(ticket.fecha_resolucion)}
          </p>
          <p className="truncate">
            <b>Cierre:</b> {formatDateTime(stats.closedAt)}
          </p>
        </div>
      </div>

      {/* Calificación */}
      <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] uppercase font-bold text-amber-800">Calificación del cliente</span>
          <StarRating value={ticket.calificacion_servicio} />
        </div>
        {ticket.comentarios_cierre && (
          <p className="text-[11px] text-amber-950 italic">“{ticket.comentarios_cierre}”</p>
        )}
      </div>

      {/* Diagnóstico y solución */}
      {(ticket.diagnostico_tecnico || ticket.solucion_tecnico) && (
        <div className={`rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 space-y-1 ${compact ? 'max-h-28 overflow-y-auto' : ''}`}>
          {ticket.diagnostico_tecnico && (
            <p className="text-[11px] text-amber-950">
              <b>Diagnóstico:</b> {ticket.diagnostico_tecnico}
            </p>
          )}
          {ticket.solucion_tecnico && (
            <p className="text-[11px] text-amber-950">
              <b>Solución:</b> {ticket.solucion_tecnico}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Displays individual closed-ticket statistics either as a non-modal floating
 * hover/focus card (aria-modal="false") or as a pinned accessible modal (aria-modal="true").
 */
export default function ClosedTicketStatsModal({
  ticket,
  isPinned = false,
  onPin,
  onClose,
  onCancelClose,
  onScheduleClose,
}) {
  useEffect(() => {
    if (!ticket || isPinned) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose?.();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [ticket, isPinned, onClose]);

  if (!ticket) return null;

  if (isPinned) {
    return (
      <Modal
        isOpen
        onClose={onClose}
        titleId="closed-ticket-pinned-title"
        overlayClassName="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm p-4 flex items-center justify-center animate-fade-in"
        className="w-full max-w-xl bg-white rounded-3xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
              Estadísticas individuales del ticket
            </span>
            <h2 id="closed-ticket-pinned-title" className="text-lg font-black font-mono text-slate-900">
              {ticket.folio}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {ticket.descripcion_problema && (
          <p className="text-xs text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-100">
            <b className="text-slate-900">Descripción:</b> {ticket.descripcion_problema}
          </p>
        )}

        <TicketStatsBody ticket={ticket} />

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold text-slate-800 focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
        >
          Cerrar
        </button>
      </Modal>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="closed-ticket-hover-title"
      onMouseEnter={onCancelClose}
      onMouseLeave={onScheduleClose}
      className="fixed bottom-5 right-5 z-40 w-[calc(100vw-2rem)] max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-4 space-y-3 animate-fade-in"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Estadísticas individuales · Vista rápida
          </span>
          <h3 id="closed-ticket-hover-title" className="text-sm font-black font-mono text-slate-900">
            {ticket.folio}
          </h3>
        </div>
        <div className="flex items-center gap-1">
          {onPin && (
            <button
              type="button"
              onClick={onPin}
              title="Fijar ventana"
              aria-label="Fijar ventana de estadísticas"
              className="p-1.5 rounded-lg text-slate-500 hover:text-amber-800 hover:bg-amber-50 transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista rápida"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <TicketStatsBody ticket={ticket} compact />
    </div>
  );
}
