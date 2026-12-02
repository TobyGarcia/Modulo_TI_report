import { useEffect, useRef } from 'react';

// Conservar el control que abrió el formulario mientras se actualiza la tabla.
export default function useModalFocusReturn(isOpen, fallbackRef) {
  const trigger = useRef(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      trigger.current = document.activeElement;
      wasOpen.current = true;
    } else if (!isOpen && wasOpen.current) {
      wasOpen.current = false;
      const target = trigger.current;
      requestAnimationFrame(() => {
        const destination = target?.isConnected ? target : fallbackRef.current;
        if (destination?.isConnected && typeof destination.focus === 'function') destination.focus();
      });
    }
  }, [isOpen, fallbackRef]);
}
