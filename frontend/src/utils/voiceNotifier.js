let sharedAudioContext = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioContext) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

/**
 * Desbloquea el AudioContext tras una interacción del usuario.
 * Útil en iframes (como Microsoft Teams) o navegadores móviles.
 */
export async function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === 'running';
}

/**
 * Reproduce un tono de alerta mediante Web Audio API como respaldo cuando
 * Notification o speechSynthesis están bloqueados (p. ej. dentro de Teams).
 *
 * @param {'accepted' | 'resolved' | 'new'} variant Tipo de alerta.
 */
export async function playAlertChime(variant = 'accepted') {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  if (ctx.state !== 'running') return false;

  const now = ctx.currentTime;
  const playTone = (freq, startOffset, duration, peakGain) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration + 0.02);
  };

  if (variant === 'resolved') {
    playTone(587.33, 0, 0.14, 0.2);
    playTone(783.99, 0.12, 0.14, 0.22);
    playTone(1046.5, 0.24, 0.28, 0.26);
  } else if (variant === 'turno') {
    // Timbre suave tipo "siguiente turno" con onda senoidal y caída prolongada.
    const playSoftBell = (freq, startOffset, duration, peakGain) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.linearRampToValueAtTime(peakGain, now + startOffset + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.03);
    };
    playSoftBell(783.99, 0, 0.42, 0.16);    // G5
    playSoftBell(1046.5, 0.18, 0.58, 0.18); // C6
  } else if (variant === 'new') {
    playTone(880, 0, 0.16, 0.22);
    playTone(1174.66, 0.14, 0.28, 0.26);
  } else {
    playTone(659.25, 0, 0.15, 0.2);
    playTone(880, 0.13, 0.26, 0.24);
  }
  return true;
}

/**
 * Reproduce una sirena de alerta usando Web Audio API (barridos de frecuencia
 * entre 620 Hz y 1080 Hz durante ~1.8 s).
 */
export async function playSirenAlert() {
  try {
    const unlocked = await unlockAudio();
    const ctx = getAudioContext();
    if (!unlocked || !ctx || ctx.state !== 'running') return false;

    const now = ctx.currentTime;
    const totalDuration = 1.8;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.linearRampToValueAtTime(1080, now + 0.45);
    osc.frequency.linearRampToValueAtTime(620, now + 0.9);
    osc.frequency.linearRampToValueAtTime(1080, now + 1.35);
    osc.frequency.linearRampToValueAtTime(620, now + totalDuration);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.22, now + 0.04);
    gain.gain.setValueAtTime(0.22, now + totalDuration - 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + totalDuration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + totalDuration + 0.02);
    return true;
  } catch {
    return false;
  }
}

function pickSpanishVoice(preferFemale = false) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices?.() || [];
  if (!voices.length) return null;

  const spanishVoices = voices.filter((v) => /^es\b/i.test(v.lang || ''));
  const pool = spanishVoices.length ? spanishVoices : voices;

  if (preferFemale) {
    const femaleRe = /sabina|dalia|paloma|helena|laura|elena|monica|mónica|paulina|angelica|angélica|maria|maría|sofia|sofía|carmen|ximena|salome|salomé|female|mujer/i;
    const maleRe = /jorge|pablo|raul|raúl|carlos|alvaro|álvaro|diego|tomas|tomás|alonso|male|hombre/i;

    const mxFemale = pool.find((v) => /^es-mx/i.test(v.lang || '') && femaleRe.test(v.name || ''));
    if (mxFemale) return mxFemale;

    const anyFemale = pool.find((v) => femaleRe.test(v.name || ''));
    if (anyFemale) return anyFemale;

    const nonMale = pool.find((v) => !maleRe.test(v.name || ''));
    if (nonMale) return nonMale;
  }

  return pool.find((v) => /^es-mx/i.test(v.lang || '')) || pool[0] || null;
}

/**
 * Reproduce un mensaje de voz en español utilizando el puente nativo de Android
 * cuando está disponible o la API Web Speech como respaldo.
 *
 * @param {string} text Texto a pronunciar.
 * @param {{ preferFemale?: boolean, rate?: number, pitch?: number }} [options] Opciones de voz.
 */
export function speakMessage(text, options = {}) {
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
      const selectedVoice = pickSpanishVoice(Boolean(options.preferFemale));
      if (selectedVoice) utterance.voice = selectedVoice;
      utterance.lang = selectedVoice?.lang || 'es-MX';
      utterance.rate = options.rate ?? 0.96;
      utterance.pitch = options.pitch ?? (options.preferFemale ? 1.12 : 1);
      window.speechSynthesis.speak(utterance);
    }
  } catch {
    // Ignorar si el dispositivo o navegador bloquea la síntesis de voz.
  }
}
