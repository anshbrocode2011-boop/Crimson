// Reliable Web Audio API player for Gemini 24kHz WAV audio & voice synthesis

let audioCtx: AudioContext | null = null;
let currentSource: AudioBufferSourceNode | null = null;

export function getAudioContext(): AudioContext {
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// Play pleasant gentle listening chime to confirm audio is active
export function playActivationChime() {
  try {
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5

    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  } catch {
    // Ignore audio context errors
  }
}

// Convert Base64 string to ArrayBuffer safely
function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

// Stop any currently playing audio
export function stopCurrentAudio() {
  if (currentSource) {
    try {
      currentSource.stop();
      currentSource.disconnect();
    } catch {}
    currentSource = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

// Play 24kHz WAV audio from Gemini via Web Audio API
export async function playGeminiAudio(
  base64Wav: string,
  onEnded?: () => void,
  onError?: () => void
): Promise<boolean> {
  stopCurrentAudio();
  const ctx = getAudioContext();

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const arrayBuffer = base64ToArrayBuffer(base64Wav);
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    currentSource = source;

    source.onended = () => {
      currentSource = null;
      if (onEnded) onEnded();
    };

    source.start(0);
    return true;
  } catch (err) {
    console.warn('Web Audio decode failed, falling back to HTMLAudioElement:', err);

    // Fallback: HTMLAudioElement with Blob
    try {
      const arrayBuffer = base64ToArrayBuffer(base64Wav);
      const blob = new Blob([arrayBuffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);

      audio.onended = () => {
        URL.revokeObjectURL(url);
        if (onEnded) onEnded();
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        if (onError) onError();
      };

      await audio.play();
      return true;
    } catch (htmlErr) {
      console.warn('HTMLAudioElement play failed:', htmlErr);
      if (onError) onError();
      return false;
    }
  }
}

// Cute energetic young boy voice synthesis
export function speakCuteBoyVoice(
  text: string,
  onStart?: () => void,
  onEnd?: () => void
) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (onStart) onStart();
    if (onEnd) setTimeout(onEnd, 2000);
    return;
  }

  stopCurrentAudio();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.pitch = 1.35;
  utterance.rate = 1.05;

  const voices = window.speechSynthesis.getVoices();
  const boyVoice =
    voices.find(
      (v) =>
        (v.name.includes('David') ||
          v.name.includes('Daniel') ||
          v.name.includes('Alex') ||
          v.name.includes('George') ||
          v.name.includes('Fred') ||
          v.name.includes('Guy') ||
          v.name.includes('Oliver') ||
          v.name.includes('Google US English')) &&
        v.lang.startsWith('en')
    ) ||
    voices.find((v) => v.lang.startsWith('en')) ||
    voices[0];

  if (boyVoice) {
    utterance.voice = boyVoice;
  }

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (onEnd) onEnd();
  };

  utterance.onstart = () => {
    if (onStart) onStart();
  };
  utterance.onend = finish;
  utterance.onerror = finish;

  const wordCount = text.split(/\s+/).length;
  const duration = Math.max(1500, (wordCount / 2.8) * 1000);
  setTimeout(finish, duration + 1200);

  window.speechSynthesis.speak(utterance);
}
