import React from 'react';

interface UniqueHistoryIconProps {
  className?: string;
  isLight?: boolean;
}

/**
 * Unique Celestial Chrono / Chat History Icon for Lua Celestial AI.
 * Combines a retrograde celestial time-loop, concentric orbital dial,
 * chronometer hands, and glowing satellite stellar spark nodes.
 */
export const UniqueHistoryIcon: React.FC<UniqueHistoryIconProps> = ({
  className = 'w-4 h-4',
  isLight = false,
}) => {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Outer Retrograde Celestial Orbit Loop */}
      <path
        d="M3.2 11.5A8.8 8.8 0 1 1 5.8 17.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      {/* Rewind Directional Arrowhead */}
      <path
        d="M2.8 7v4.8h4.8"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Inner Concentric Celestial Time Orbit */}
      <circle
        cx="12"
        cy="12"
        r="4.2"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeDasharray="1.5 2"
        className="opacity-60"
      />
      {/* Retrograde Chrono Hands */}
      <path
        d="M12 8.5V12L9.6 10.4"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Celestial Core Nucleus */}
      <circle
        cx="12"
        cy="12"
        r="1.4"
        fill="currentColor"
      />
      {/* Satellite Stellar Spark 1 */}
      <circle
        cx="18.8"
        cy="6.8"
        r="1.1"
        fill={isLight ? '#1d4ed8' : '#00f2fe'}
      />
      {/* Satellite Stellar Spark 2 */}
      <circle
        cx="19.5"
        cy="15.5"
        r="0.8"
        fill={isLight ? '#2563eb' : '#c084fc'}
        className="opacity-80"
      />
    </svg>
  );
};
