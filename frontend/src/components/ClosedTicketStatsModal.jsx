import React, { useEffect } from 'react';
import { BarChart3, Calendar, CheckCircle2, Clock, Flag, Monitor, User, Wrench, X, Maximize2 } from 'lucide-react';
import Modal, {
  MODAL_BTN_SECONDARY,
  MODAL_PANEL,
  MODAL_SECTION_TITLE,
  ModalFooter,
  ModalHeader,
} from './ui/Modal';
import {
  computeTicketIndividualStats,
  formatDateTime,
  formatDurationMinutes,
} from '../utils/ticketStats';

const PRIORITY_TONE = {
  critica: 'text-red-700 dark:text-red-400',
  urgente: 'text-red-700 dark:text-red-400',
  alta: 'text-orange-700 dark:text-orange-400',
  media: 'text-[#855C00] dark:text-[#FEC926]',
  baja: 'text-stone-500 dark:text-neutral-400',
};

const RATING_FACES = {
  1: { face: '☹️', label: 'Muy insatisfecho' },
  2: { face: '🙁', label: 'Insatisfecho' },
  3: { face: '😐', label: 'Neutral' },
  4: { face: '🙂', label: 'Satisfecho' },
  5: { face: '😀', label: 'Muy satisfecho' },
};

function FaceRating({ value }) {
  const rating = Math.round(Number(value) || 0);
  if (rating < 1 || rating > 5) {
    return <span className="text-xs text-stone-400 dark:text-neutral-500">Sin calificación registrada</span>;
  }
  const meta = RATING_FACES[rating];
  return (
    <div className="flex items-center gap-2" aria-label={`Calificación: ${meta.label} (${rating} de 5)`}>
      <span className="text-base leading-none" aria-hidden="true">{meta.face}</span>
      <span className="text-xs font-semibold text-stone-900 dark:text-white">{meta.label}</span>
      <span className="font-mono text-xs tabular-nums text-stone-500 dark:text-neutral-400">({rating} / 5)</span>
    </div>
  );
}

function TicketStatsBody({ ticket, compact = false }) {
  const stats = computeTicketIndividualStats(ticket);
  const priorityTone = PRIORITY_TONE[(ticket.prioridad || '').toLowerCase()] || PRIORITY_TONE.media;
  const equipmentLabel = [ticket.hostname, ticket.marca, ticket.modelo].filter(Boolean).join(' · ');
  const diagnostico = ticket.diagnostico_tecnico || ticket.cierre_snapshot?.diagnostico_tecnico;
  const solucion = ticket.solucion_tecnico || ticket.cierre_snapshot?.solucion_tecnico;
  const estadoText = String(ticket.estado || 'cerrado').replace('_', ' ');

  return (
    <div className="space-y-4 text-xs">
      {/* Metadatos en línea plana sin pastillas */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold capitalize text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{estadoText}</span>
        </span>
        <span className={`inline-flex items-center gap-1 font-medium capitalize ${priorityTone}`}>
          <Flag className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Prioridad {ticket.prioridad || 'media'}</span>
        </span>
        <span className="text-stone-500 dark:text-neutral-400">
          {ticket.categoria_falla || ticket.motivo_opcion || 'General'}
        </span>
      </div>

      {/* Solicitante, Técnico, Equipo */}
      <div className="grid grid-cols-1 gap-3 border-y border-stone-200 py-3 sm:grid-cols-2 dark:border-neutral-800">
        <div className="flex items-start gap-2">
          <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0">
            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Solicitante</span>
            <span className="block truncate font-semibold text-stone-950 dark:text-white">
              {ticket.solicitante_nombre || '—'}
            </span>
            <span className="block truncate text-[11px] text-stone-500 dark:text-neutral-400">
              {ticket.area_solicitante || ticket.area_afectada || 'Área general'}
            </span>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <Wrench className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0">
            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Técnico asignado</span>
            <span className="block truncate font-semibold text-stone-950 dark:text-white">
              {ticket.tecnico_nombre || 'Sin asignar'}
            </span>
            {ticket.tipo_servicio && (
              <span className="block text-[11px] capitalize text-stone-500 dark:text-neutral-400">
                Servicio {ticket.tipo_servicio}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-start gap-2 border-t border-stone-100 pt-2.5 sm:col-span-2 dark:border-neutral-800/80">
          <Monitor className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0">
            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Equipo / Activo</span>
            <span className="block truncate font-medium text-stone-900 dark:text-neutral-200">
              {equipmentLabel || 'Reporte general (sin equipo vinculado)'}
            </span>
            {ticket.serial && (
              <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">Serial: {ticket.serial}</span>
            )}
          </div>
        </div>
      </div>

      {/* Tiempos en tira plana dividida por 1px */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900 dark:text-white">
            <Clock className="h-3.5 w-3.5 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
            <span>Métricas de tiempo</span>
          </span>
          {stats.calendarMinutes !== null && (
            <span className="font-mono text-[11px] text-stone-500 dark:text-neutral-400">
              Ciclo total: <strong className="font-semibold text-stone-900 dark:text-white">{formatDurationMinutes(stats.calendarMinutes)}</strong>
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-stone-200 bg-stone-200 sm:grid-cols-4 dark:border-neutral-800 dark:bg-neutral-800">
          <div className="bg-[#FAFAF8] px-3 py-2.5 dark:bg-[#111113]">
            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Respuesta</span>
            <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-white">
              {formatDurationMinutes(stats.responseMinutes)}
            </span>
          </div>
          <div className="bg-[#FAFAF8] px-3 py-2.5 dark:bg-[#111113]">
            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Análisis</span>
            <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-white">
              {formatDurationMinutes(stats.analysisMinutes)}
            </span>
          </div>
          <div className="bg-[#FAFAF8] px-3 py-2.5 dark:bg-[#111113]">
            <span className="block text-[11px] text-stone-500 dark:text-neutral-400">Atención</span>
            <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-white">
              {formatDurationMinutes(stats.attentionMinutes)}
            </span>
          </div>
          <div className="relative bg-white px-3 py-2.5 dark:bg-[#141416]">
            <span className="absolute inset-x-0 top-0 h-[2px] bg-[#FEC926]" aria-hidden="true" />
            <span className="block text-[11px] font-medium text-stone-500 dark:text-neutral-400">Total laboral</span>
            <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-stone-950 dark:text-[#FEC926]">
              {formatDurationMinutes(stats.totalBusinessMinutes)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-[11px] text-stone-500 sm:grid-cols-2 dark:text-neutral-400">
          <p className="flex items-center gap-1.5 truncate tabular-nums">
            <Calendar className="h-3 w-3 shrink-0 text-stone-400" strokeWidth={1.75} aria-hidden="true" />
            <span><strong className="font-medium text-stone-700 dark:text-neutral-300">Creación:</strong> {formatDateTime(ticket.created_at)}</span>
          </p>
          <p className="truncate tabular-nums">
            <strong className="font-medium text-stone-700 dark:text-neutral-300">Inicio atención:</strong> {formatDateTime(ticket.fecha_inicio_atencion)}
          </p>
          <p className="truncate tabular-nums">
            <strong className="font-medium text-stone-700 dark:text-neutral-300">Resolución:</strong> {formatDateTime(ticket.fecha_resolucion)}
          </p>
          <p className="truncate tabular-nums">
            <strong className="font-medium text-stone-700 dark:text-neutral-300">Cierre:</strong> {formatDateTime(stats.closedAt)}
          </p>
        </div>
      </div>

      {/* Calificación */}
      <div className="space-y-1 border-t border-stone-200 pt-3 dark:border-neutral-800">
        <div className="flex items-center justify-between gap-2">
          <span className={MODAL_SECTION_TITLE}>Calificación del cliente</span>
          <FaceRating value={ticket.calificacion_servicio} />
        </div>
        {ticket.comentarios_cierre && (
          <p className="text-xs italic text-stone-600 dark:text-neutral-400">“{ticket.comentarios_cierre}”</p>
        )}
      </div>

      {/* Diagnóstico y solución */}
      {(diagnostico || solucion) && (
        <div className={`space-y-1.5 border-t border-stone-200 pt-3 dark:border-neutral-800 ${compact ? 'max-h-28 overflow-y-auto' : ''}`}>
          {diagnostico && (
            <p className="text-xs leading-relaxed text-stone-700 dark:text-neutral-300">
              <strong className="font-semibold text-stone-950 dark:text-white">Diagnóstico:</strong> {diagnostico}
            </p>
          )}
          {solucion && (
            <p className="text-xs leading-relaxed text-stone-700 dark:text-neutral-300">
              <strong className="font-semibold text-stone-950 dark:text-white">Solución:</strong> {solucion}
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
        className={`${MODAL_PANEL} max-w-xl`}
      >
        <ModalHeader
          title={ticket.folio}
          titleId="closed-ticket-pinned-title"
          subtitle="Estadísticas individuales del ticket"
          icon={BarChart3}
          onClose={onClose}
        />

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {ticket.descripcion_problema && (
            <p className="text-xs leading-relaxed text-stone-700 dark:text-neutral-300">
              <strong className="font-semibold text-stone-950 dark:text-white">Descripción:</strong> {ticket.descripcion_problema}
            </p>
          )}

          <TicketStatsBody ticket={ticket} />
        </div>

        <ModalFooter>
          <button type="button" onClick={onClose} className={MODAL_BTN_SECONDARY}>
            Cerrar
          </button>
        </ModalFooter>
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
      className="fixed bottom-5 right-5 z-40 w-[calc(100vw-2rem)] max-w-md overflow-hidden rounded-xl border border-stone-200 bg-white shadow-[0_20px_50px_-18px_rgba(0,0,0,0.35)] dark:border-neutral-800 dark:bg-[#141416]"
    >
      <div className="h-[2.5px] w-full bg-[#FEC926]" aria-hidden="true" />
      <div className="flex items-center justify-between gap-2 border-b border-stone-200 bg-[#FAFAF8] px-4 py-3 dark:border-neutral-800 dark:bg-[#111113]">
        <div className="min-w-0">
          <span className="block text-[11px] font-medium text-stone-500 dark:text-neutral-400">
            Estadísticas · Vista rápida
          </span>
          <h3 id="closed-ticket-hover-title" className="truncate font-mono text-sm font-semibold text-stone-950 dark:text-white">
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
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista rápida"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-stone-500 transition-colors hover:bg-stone-200/70 hover:text-stone-950 dark:text-neutral-400 dark:hover:bg-white/[0.08] dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="p-4">
        <TicketStatsBody ticket={ticket} compact />
      </div>
    </div>
  );
}
