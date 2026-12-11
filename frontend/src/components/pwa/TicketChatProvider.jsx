import React, { createContext, useCallback, useContext, useState } from 'react';
import { X } from 'lucide-react';
import TicketMessages from './TicketMessages';

const ChatContext = createContext(null);
export const useTicketChats = () => useContext(ChatContext);

export default function TicketChatProvider({ children }) {
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const openChat = useCallback((ticket, { select = true } = {}) => {
    if (!ticket?.ticketId || !ticket.token) return;
    setChats(current => current.some(chat => String(chat.ticketId) === String(ticket.ticketId)) ? current : [...current, ticket]);
    setActiveId(current => select || current === null ? ticket.ticketId : current);
  }, []);
  const closeChat = id => {
    const remaining = chats.filter(chat => String(chat.ticketId) !== String(id));
    setChats(remaining);
    if (String(activeId) === String(id)) setActiveId(remaining.at(-1)?.ticketId ?? null);
  };
  const clearChats = useCallback(() => { setChats([]); setActiveId(null); }, []);
  return <ChatContext.Provider value={{ openChat, clearChats }}>
    {children}
    {chats.length > 0 && <section data-ticket-chat aria-label="Conversaciones de tickets" className="fixed bottom-3 right-3 z-[80] flex w-[calc(100vw-1.5rem)] max-w-sm flex-col overflow-hidden rounded-2xl border border-[#E5E5E2] bg-white shadow-2xl sm:bottom-6 sm:right-6">
      <div className="bg-black border-b-2 border-[#FEC926] px-3.5 py-2.5 text-white"><p className="text-sm font-extrabold tracking-tight">Chat de tickets</p><div className="mt-2 flex gap-1.5 overflow-x-auto">{chats.map(chat => <div key={chat.ticketId} className={`flex shrink-0 items-center rounded-lg ${String(activeId) === String(chat.ticketId) ? 'bg-[#FEC926] text-black' : 'bg-white/10 text-white'}`}><button type="button" onClick={() => setActiveId(chat.ticketId)} className="px-2.5 py-1 text-xs font-bold">{chat.folio || `#${chat.ticketId}`}</button><button type="button" onClick={() => closeChat(chat.ticketId)} aria-label={`Cerrar chat ${chat.folio || chat.ticketId}`} className="p-1.5"><X className="h-3.5 w-3.5" /></button></div>)}</div></div>
      {chats.map(chat => <div key={chat.ticketId} hidden={String(activeId) !== String(chat.ticketId)}><TicketMessages ticketId={chat.ticketId} token={chat.token} visible={String(activeId) === String(chat.ticketId)} /></div>)}
    </section>}
  </ChatContext.Provider>;
}
