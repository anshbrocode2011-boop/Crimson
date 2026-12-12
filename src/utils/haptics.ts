// Haptic feedback engine with real navigator.vibrate and desktop acoustic micro-tactile fallback

export type HapticType =
  | 'tap'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'happy'
  | 'surprise'
  | 'switch';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// Play sub-bass acoustic micro-thump simulating physical presence on desktop
function playAcousticTactile(frequency = 75, duration = 0.035, gainValue = 0.15) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(30, ctx.currentTime + duration);

    gain.gain.setValueAtTime(gainValue, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio context errors
  }
}

export function triggerHaptic(
  type: HapticType,
  intensity: 'subtle' | 'medium' | 'strong' = 'medium',
  enableAudioFallback = true
) {
  const multiplier = intensity === 'subtle' ? 0.7 : intensity === 'strong' ? 1.4 : 1.0;

  let pattern: number[] = [20];

  switch (type) {
    case 'tap':
      pattern = [Math.round(25 * multiplier)];
      if (enableAudioFallback) playAcousticTactile(90, 0.025, 0.12 * multiplier);
      break;
    case 'listening':
      pattern = [Math.round(20 * multiplier), 30, Math.round(25 * multiplier)];
      if (enableAudioFallback) {
        playAcousticTactile(120, 0.02, 0.1 * multiplier);
        setTimeout(() => playAcousticTactile(160, 0.02, 0.12 * multiplier), 40);
      }
      break;
    case 'thinking':
      pattern = [Math.round(15 * multiplier), 60, Math.round(15 * multiplier)];
      if (enableAudioFallback) playAcousticTactile(60, 0.04, 0.08 * multiplier);
      break;
    case 'speaking':
      pattern = [Math.round(12 * multiplier)];
      if (enableAudioFallback) playAcousticTactile(70, 0.02, 0.05 * multiplier);
      break;
    case 'happy':
      pattern = [
        Math.round(20 * multiplier),
        25,
        Math.round(25 * multiplier),
        25,
        Math.round(35 * multiplier),
      ];
      if (enableAudioFallback) {
        playAcousticTactile(140, 0.03, 0.15 * multiplier);
        setTimeout(() => playAcousticTactile(210, 0.035, 0.18 * multiplier), 60);
      }
      break;
    case 'surprise':
      pattern = [Math.round(40 * multiplier), 30, Math.round(70 * multiplier)];
      if (enableAudioFallback) {
        playAcousticTactile(80, 0.05, 0.22 * multiplier);
      }
      break;
    case 'switch':
      pattern = [Math.round(18 * multiplier)];
      if (enableAudioFallback) playAcousticTactile(110, 0.02, 0.08 * multiplier);
      break;
  }

  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Vibrate not allowed or unsupported
    }
  }
}
