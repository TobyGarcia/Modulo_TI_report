/**
 * Reproduce un mensaje de voz en español utilizando el puente nativo de Android
 * cuando está disponible o la API Web Speech como respaldo.
 *
 * @param {string} text Texto a pronunciar.
 */
export function speakMessage(text) {
  if (!text || typeof text !== 'string') return;
  const message = text.trim();
  if (!message) return;

  try {
    if (typeof window !== 'undefined' && window.SistemaQrAndroid?.speak) {
      window.SistemaQrAndroid.speak(message);
      return;
    }

    if (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.SpeechSynthesisUtterance === 'function'
    ) {
      window.speechSynthesis.cancel?.();
      const utterance = new window.SpeechSynthesisUtterance(message);
      utterance.lang = 'es-MX';
      utterance.rate = 1;
      window.speechSynthesis.speak(utterance);
    }
  } catch {
    // Ignorar si el dispositivo o navegador bloquea la síntesis de voz.
  }
}
