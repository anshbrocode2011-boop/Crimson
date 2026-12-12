import React, { useEffect, useRef } from 'react';
import { isCompactLowPowerDevice } from '../utils/compat';

interface ParticleCanvasProps {
  highContrast?: boolean;
}

export const ParticleCanvas: React.FC<ParticleCanvasProps> = React.memo(({ highContrast }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animationFrameId = 0;
    let isRunning = true;

    const isLowPowerDevice = isCompactLowPowerDevice();
    const particleCount = highContrast
      ? (isLowPowerDevice ? 10 : 18)
      : (isLowPowerDevice ? 12 : 24);

    // Cap internal buffer to 1280x720 (and 480x800 on small phones) for smooth rendering across J2 Core to 4K TV
    const resize = () => {
      canvas.width = Math.min(window.innerWidth || 360, isLowPowerDevice ? 480 : 1280);
      canvas.height = Math.min(window.innerHeight || 640, isLowPowerDevice ? 800 : 720);
    };
    resize();

    const createParticle = () => {
      const hue = Math.random() > 0.5 ? 185 : Math.random() > 0.5 ? 285 : 330;
      const alpha = (Math.random() * 0.35 + 0.15).toFixed(2);
      return {
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        size: Math.random() * 1.6 + 0.6,
        speedX: (Math.random() - 0.5) * 0.28,
        speedY: (Math.random() - 0.5) * 0.28,
        color: `hsla(${hue}, 85%, 75%, ${alpha})`,
      };
    };

    const particles = Array.from({ length: particleCount }, createParticle);

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const staticOnly = prefersReducedMotion || isLowPowerDevice;

    let lastDrawTime = 0;
    const frameInterval = 34; // ~30fps on desktop/TV; static starfield on J2 Core / low-RAM mobile

    const drawFrame = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!staticOnly) {
          p.x += p.speedX * 1.5;
          p.y += p.speedY * 1.5;

          if (p.x < 0 || p.x > canvas.width || p.y < 0 || p.y > canvas.height) {
            particles[i] = createParticle();
            continue;
          }
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
    };

    const handleResize = () => {
      resize();
      if (staticOnly) {
        drawFrame();
      }
    };
    window.addEventListener('resize', handleResize, { passive: true });

    const animate = (timestamp = 0) => {
      if (!isRunning) return;
      if (timestamp - lastDrawTime >= frameInterval) {
        lastDrawTime = timestamp;
        drawFrame();
      }

      if (!staticOnly) {
        animationFrameId = requestAnimationFrame(animate);
      }
    };

    if (staticOnly) {
      drawFrame();
    } else {
      animate(frameInterval);
    }

    const handleVisibility = () => {
      if (staticOnly) return;
      if (document.hidden) {
        isRunning = false;
        cancelAnimationFrame(animationFrameId);
      } else if (!isRunning) {
        isRunning = true;
        animate(frameInterval);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      isRunning = false;
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
      cancelAnimationFrame(animationFrameId);
    };
  }, [highContrast]);

  return <canvas id="particles-canvas" ref={canvasRef} className="pointer-events-none fixed top-0 right-0 bottom-0 left-0 z-0 w-full h-full" />;
});
