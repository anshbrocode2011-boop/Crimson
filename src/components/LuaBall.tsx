import React, { useEffect, useRef, useState } from 'react';
import { Sentiment } from '../types/assistant';

interface LuaBallProps {
  sentiment: Sentiment;
  isListening: boolean;
  isSpeaking: boolean;
  onBallClick: () => void;
  highContrast?: boolean;
  compact?: boolean;
}

export const LuaBall: React.FC<LuaBallProps> = React.memo(({
  sentiment,
  isListening,
  isSpeaking,
  onBallClick,
  highContrast,
  compact = false,
}) => {
  const orbCoreRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);
  const leftEyeRef = useRef<HTMLDivElement>(null);
  const rightEyeRef = useRef<HTMLDivElement>(null);
  const floatRigRef = useRef<HTMLDivElement>(null);
  const [isBlinking, setIsBlinking] = useState(false);

  // 1. Natural Blinking Physics
  useEffect(() => {
    let timeoutId: number;
    let blinkResetId: number;

    const scheduleNextBlink = () => {
      const delay = Math.random() * 3200 + 2000;
      timeoutId = window.setTimeout(() => {
        setIsBlinking(true);
        blinkResetId = window.setTimeout(() => {
          setIsBlinking(false);
          scheduleNextBlink();
        }, 220);
      }, delay);
    };

    scheduleNextBlink();
    return () => {
      clearTimeout(timeoutId);
      clearTimeout(blinkResetId);
    };
  }, []);

  // 2. rAF-throttled Cursor Tracking for Eyes and Face Parallax (disabled on touch/compact mobile for zero layout thrash)
  useEffect(() => {
    if (compact) return;

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isTouchPrimary =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      window.innerWidth <= 768;
    if (prefersReducedMotion || isTouchPrimary) return;

    let rafId: number | null = null;
    let pendingX = 0;
    let pendingY = 0;

    const applyMove = () => {
      rafId = null;
      if (!orbCoreRef.current || !faceRef.current || !leftEyeRef.current || !rightEyeRef.current) return;

      const rect = orbCoreRef.current.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const orbCenterX = rect.left + rect.width / 2;
      const orbCenterY = rect.top + rect.height / 2;

      const deltaX = pendingX - orbCenterX;
      const deltaY = pendingY - orbCenterY;
      const distance = Math.hypot(deltaX, deltaY);

      const maxFaceShift = 14;
      const maxEyeShift = 9;

      const angle = Math.atan2(deltaY, deltaX);
      const faceDist = Math.min(distance / 25, maxFaceShift);
      const eyeDist = Math.min(distance / 20, maxEyeShift);

      const faceX = Math.cos(angle) * faceDist;
      const faceY = Math.sin(angle) * faceDist;

      const eyeX = Math.cos(angle) * eyeDist;
      const eyeY = Math.sin(angle) * eyeDist;

      faceRef.current.style.setProperty('--face-parallax-x', `${faceX.toFixed(1)}px`);
      faceRef.current.style.setProperty('--face-parallax-y', `${faceY.toFixed(1)}px`);
      leftEyeRef.current.style.setProperty('--gaze-x', `${eyeX.toFixed(1)}px`);
      leftEyeRef.current.style.setProperty('--gaze-y', `${eyeY.toFixed(1)}px`);
      rightEyeRef.current.style.setProperty('--gaze-x', `${eyeX.toFixed(1)}px`);
      rightEyeRef.current.style.setProperty('--gaze-y', `${eyeY.toFixed(1)}px`);

      const tiltX = -(deltaY / window.innerHeight) * 12;
      const tiltY = (deltaX / window.innerWidth) * 12;
      orbCoreRef.current.style.transform = `perspective(600px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
    };

    const onMouseMove = (e: MouseEvent) => {
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (rafId === null) {
        rafId = requestAnimationFrame(applyMove);
      }
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [compact]);

  const sentimentClass = `sentiment-${sentiment}`;

  return (
    <div
      className="character-stage"
      onClick={onBallClick}
      title={isListening ? "Listening... Speak to Crimson" : "Tap Crimson to morph mood"}
      role="button"
      tabIndex={compact ? -1 : 0}
      aria-label="Crimson Companion Orb"
      onKeyDown={(e) => {
        if (!compact && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onBallClick();
        }
      }}
    >
      <div
        className={`assistant-float-rig ${sentimentClass} ${isBlinking ? 'blinking' : ''}`}
        ref={floatRigRef}
        style={{
          transform: isListening ? 'scale(1.05)' : undefined,
          transition: 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1)',
        }}
      >
        {/* Acoustic ripples when listening */}
        {isListening && (
          <>
            <div className="acoustic-ripple acoustic-ripple-1" />
            <div className="acoustic-ripple acoustic-ripple-2" />
            <div className="acoustic-ripple acoustic-ripple-3" />
          </>
        )}

        {/* Full-mode Celestial Energy Orbits, Satellites & Halo (omitted in compact mobile mode for blazing speed) */}
        {!compact && (
          <>
            <div className="orbit-ring-container">
              <div className="orbit-ring-dots" />
              <div className="orbit-ring-primary" />
              <div className="orbit-ring-secondary" />
            </div>

            <div className="satellite-track track-1">
              <div className="satellite-cyan" />
            </div>
            <div className="satellite-track track-2">
              <div className="satellite-magenta" />
            </div>
            <div className="satellite-track track-3">
              <div className="satellite-purple" />
            </div>

            <div
              className="orb-outer-halo"
              style={{
                transform: isSpeaking ? 'scale(1.2)' : isListening ? 'scale(1.15)' : undefined,
                filter: highContrast ? 'blur(34px) brightness(1.3)' : undefined,
              }}
            />
          </>
        )}

        {/* Neon Concentric Rim Border */}
        <div
          className="orb-neon-rim"
          style={{
            boxShadow: isListening
              ? '0 0 35px #00f2fe, 0 0 70px rgba(0, 242, 254, 0.7), inset 0 0 25px #00f2fe'
              : undefined,
          }}
        />

        {/* Main Circular Orb Body */}
        <div
          className={`orb-core-body ${isListening ? 'is-listening' : ''} ${
            sentiment === 'thinking' ? 'is-thinking' : ''
          }`}
          ref={orbCoreRef}
        >
          <div className="orb-glass-gloss" />
          <div className="orb-inner-ambient" />
          <div className="internal-nebula" />

          {/* Expressive CSS Face */}
          <div className="face-container" ref={faceRef}>
            <div className="eyebrows-row">
              <div className="eyebrow eyebrow-left" />
              <div className="eyebrow eyebrow-right" />
            </div>

            <div className="cheeks-row">
              <div className="cheek" />
              <div className="cheek" />
            </div>

            <div className="eyes-row">
              <div className="eye" ref={leftEyeRef}>
                <div className="eye-shine-large" />
                <div className="eye-shine-small" />
                <div className="eye-sparkle-tiny" />
              </div>

              <div className="eye" ref={rightEyeRef}>
                <div className="eye-shine-large" />
                <div className="eye-shine-small" />
                <div className="eye-sparkle-tiny" />
              </div>
            </div>

            <div className={`mouth ${isSpeaking ? 'speaking-mouth' : ''}`} />
          </div>
        </div>
      </div>
    </div>
  );
});
