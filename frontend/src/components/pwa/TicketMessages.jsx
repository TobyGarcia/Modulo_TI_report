import React, { useCallback, useEffect, useRef, useState } from 'react';

export default function TicketMessages({ ticketId, token, visible = true }) {
  const [messages, setMessages] = useState([]);
  const messagesRef = useRef(null);
  const [content, setContent] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/tickets/${ticketId}/mensajes`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error('No fue posible cargar los mensajes');
      const data = await res.json();
      setMessages(Array.isArray(data) ? data : []);
      setError('');
    } catch (err) { setError(err.message); }
  }, [ticketId, token]);
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, [load]);
  const latestMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!visible || !messagesRef.current) return;
    messagesRef.current.scrollTop = messagesRef.current.scrollHeight;
  }, [latestMessageId, visible]);
  const send = async (event) => {
    event.preventDefault();
    if (!content.trim() || sending) return;
    setSending(true); setError('');
    try {
      const res = await fetch(`/api/tickets/${ticketId}/mensajes`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ contenido: content.trim() }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No fue posible enviar el mensaje');
      setContent('');
      await load();
    } catch (err) { setError(err.message); } finally { setSending(false); }
  };
  return <section className="space-y-2 rounded-xl border border-[#E5E5E2] bg-[#F6F6F4] p-3 text-left">
    <h3 className="text-sm font-bold text-black">Mensajes del ticket</h3>
    <div ref={messagesRef} className="max-h-52 space-y-2 overflow-y-auto" aria-live="polite">
      {!messages.length && <p className="text-xs text-neutral-500">Aún no hay mensajes.</p>}
      {messages.map(message => <div key={message.id} className="rounded-xl border border-[#E5E5E2] bg-white p-2.5 text-xs shadow-xs"><div className="font-bold text-black">{message.autor_nombre} <span className="font-normal text-neutral-500">· {message.created_at ? new Date(message.created_at).toLocaleString('es-MX') : ''}</span></div><p className="mt-1 whitespace-pre-wrap break-words text-neutral-700">{message.contenido}</p></div>)}
    </div>
    {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    <form onSubmit={send} className="flex items-end gap-2"><label className="sr-only" htmlFor={`ticket-message-${ticketId}`}>Escribir mensaje</label><textarea id={`ticket-message-${ticketId}`} rows={2} value={content} onChange={e => setContent(e.target.value)} maxLength={2000} placeholder="Escribe un mensaje" className="min-w-0 flex-1 resize-y rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-sm focus:border-black focus:ring-2 focus:ring-[#FEC926]/50 outline-none" /><button disabled={sending || !content.trim()} className="rounded-xl bg-[#FEC926] hover:bg-[#E5B217] px-3.5 py-2 text-xs font-extrabold text-black transition disabled:opacity-50">Enviar</button></form>
  </section>;
}
