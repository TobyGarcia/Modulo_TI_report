import React from 'react';
import { MessageCircle } from 'lucide-react';
import { useTicketChats } from './TicketChatProvider';

export default function TicketChat({ ticketId, folio, token }) {
  const { openChat } = useTicketChats();
  return <button type="button" onClick={() => openChat({ ticketId, folio, token })} className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-2 text-xs font-bold text-amber-400 hover:bg-stone-800" aria-label={`Abrir chat del ticket ${folio || ticketId}`}><MessageCircle className="h-4 w-4" /> Abrir chat</button>;
}
