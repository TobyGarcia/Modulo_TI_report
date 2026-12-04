import { useEffect, useRef } from 'react';
import { playAlertChime, unlockAudio } from '../utils/voiceNotifier';

// Una consulta por sesión detecta mensajes aunque ninguna conversación esté abierta.
export default function useMessageAlerts(token, userId, onMessages) {
  const onMessagesRef = useRef(onMessages);
  onMessagesRef.current = onMessages;
  useEffect(() => {
    if (!token || !userId) return undefined;
    let cancelled = false;
    let cursor = null;
    let busy = false;
    const unlock = () => { void unlockAudio(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        const suffix = cursor === null ? '' : `?after=${cursor}`;
        const response = await fetch(`/api/tickets/mensajes/avisos${suffix}`, { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled || !Number.isSafeInteger(data.cursor)) return;
        if (cursor !== null && Array.isArray(data.mensajes)) {
          const incoming = data.mensajes.filter(message => Number(message.autor_id) !== Number(userId));
          if (incoming.length) {
            void playAlertChime('new').catch(() => {});
            onMessagesRef.current?.(incoming);
          }
        }
        cursor = data.cursor;
      } catch {
        // La siguiente consulta recupera los mensajes tras un fallo temporal.
      } finally { busy = false; }
    };
    void poll();
    const timer = window.setInterval(poll, 5000);
    const onVisible = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { cancelled = true; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, [token, userId]);
}
