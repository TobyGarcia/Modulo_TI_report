import { useEffect, useRef, useState } from 'react';
import { toApiUrl } from '../utils/apiBaseUrl';

export default function TicketWebNotifications({ token, onOpenTickets }) {
  const [unread, setUnread] = useState([]);
  const seen = useRef(new Set());

  useEffect(() => {
    if (!token) return undefined;
    let alive = true;
    seen.current = new Set();
    const check = async () => {
      try {
        const response = await fetch(toApiUrl('/api/tickets/tecnico/notificaciones'), { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
        if (!response.ok) return;
        const rows = await response.json();
        if (!alive || !Array.isArray(rows)) return;
        const pending = rows.filter(item => !item.leida);
        const fresh = pending.filter(item => !seen.current.has(item.id));
        pending.forEach(item => seen.current.add(item.id));
        setUnread(pending);
        if (fresh.length && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          const title = fresh.length === 1 ? `Nuevo ticket ${fresh[0].folio || ''}` : `${fresh.length} avisos de tickets`;
          const registration = await navigator.serviceWorker?.getRegistration?.();
          if (registration?.showNotification) await registration.showNotification(title, { body: 'Hay tickets por revisar.', tag: 'mesa-tickets', renotify: true });
          else new Notification(title, { body: 'Hay tickets por revisar.' });
        }
      } catch { /* La siguiente consulta reintenta. */ }
    };
    check();
    const interval = setInterval(check, 15000);
    return () => { alive = false; clearInterval(interval); };
  }, [token]);

  const markRead = async () => {
    try {
      const response = await fetch(toApiUrl('/api/tickets/tecnico/notificaciones/leidas'), { method: 'PUT', headers: { Authorization: `Bearer ${token}` } });
      if (response.ok) setUnread([]);
    } catch { /* Se conservará el aviso hasta confirmar. */ }
    onOpenTickets?.();
  };

  if (!unread.length) return null;
  return <div role="status" className="fixed bottom-5 right-5 z-[80] max-w-sm rounded-lg border border-amber-300 bg-white p-4 shadow-xl dark:border-amber-700 dark:bg-neutral-900">
    <p className="text-sm font-semibold text-stone-900 dark:text-white">{unread.length} {unread.length === 1 ? 'aviso de ticket' : 'avisos de tickets'}</p>
    <p className="mt-1 text-xs text-stone-600 dark:text-neutral-300">{unread.slice(0, 3).map(item => item.folio).filter(Boolean).join(', ')}</p>
    <div className="mt-3 flex gap-2">
      <button type="button" onClick={markRead} className="rounded bg-amber-400 px-3 py-2 text-sm font-medium text-black">Ver tickets</button>
      {typeof Notification !== 'undefined' && Notification.permission === 'default' && <button type="button" onClick={() => Notification.requestPermission()} className="rounded border px-3 py-2 text-sm dark:text-white">Activar avisos</button>}
    </div>
  </div>;
}
