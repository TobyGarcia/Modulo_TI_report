import React, { useEffect, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import TicketMessages from './TicketMessages';

export default function TicketChat({ ticketId, folio, token }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = event => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); } };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);
  return <>
    <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-2 text-xs font-bold text-amber-400 hover:bg-stone-800" aria-label={`Abrir chat del ticket ${folio || ticketId}`}><MessageCircle className="h-4 w-4" /> Abrir chat</button>
    {open && <div role="dialog" aria-label={`Chat del ticket ${folio || ticketId}`} className="fixed bottom-3 right-3 z-[80] flex w-[calc(100vw-1.5rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:bottom-6 sm:right-6">
      <div className="flex items-center justify-between bg-stone-900 px-4 py-3 text-white"><div><h2 className="text-sm font-bold">Chat del ticket</h2><p className="text-xs text-amber-400">{folio || `#${ticketId}`}</p></div><button type="button" onClick={() => setOpen(false)} aria-label="Cerrar chat" className="rounded-lg p-2 hover:bg-white/10"><X className="h-4 w-4" /></button></div>
      <TicketMessages ticketId={ticketId} token={token} />
    </div>}
  </>;
}
