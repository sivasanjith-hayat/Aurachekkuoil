import React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionSetting } from '../design-system/motion';

export type MascotExpression = 'happy' | 'thinking' | 'celebrating' | 'sorry';

interface MascotProps {
  expression?: MascotExpression;
  size?: number;
  className?: string;
  label?: string;
}

/**
 * Original Aura Chekku Mascot ("Thuli" / Oil Drop character)
 * Drawn with clean vector paths, 2px Warm Brown outline (#4B2E1A), and Golden Oil fill (#E3A21A).
 */
export const OilDropMascot: React.FC<MascotProps> = ({
  expression = 'happy',
  size = 96,
  className = '',
  label = 'Aura Oil Drop Mascot',
}) => {
  const reduced = useReducedMotionSetting();

  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      role="img"
      aria-label={label}
      className={className}
      animate={
        reduced
          ? undefined
          : expression === 'celebrating'
            ? { y: [0, -6, 0], rotate: [0, -3, 3, 0] }
            : { y: [0, -3, 0] }
      }
      transition={
        reduced
          ? undefined
          : { duration: expression === 'celebrating' ? 1.2 : 2.8, repeat: Infinity, ease: 'easeInOut' }
      }
    >
      <defs>
        <linearGradient id="auraDropGrad" x1="60" y1="12" x2="60" y2="108" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5C344" />
          <stop offset="55%" stopColor="#E3A21A" />
          <stop offset="100%" stopColor="#C9830E" />
        </linearGradient>
      </defs>

      {/* Soft ground shadow */}
      <ellipse cx="60" cy="110" rx="28" ry="5" fill="#4B2E1A" fillOpacity="0.14" />

      {/* Leaf crown accent on celebrating/happy */}
      {expression === 'celebrating' && (
        <g>
          <path d="M30 28L22 20M90 28L98 20M60 8V2M24 52L14 50M96 52L106 50" stroke="#C7402D" strokeWidth="3" strokeLinecap="round" />
          <circle cx="24" cy="36" r="3" fill="#1F4D36" />
          <circle cx="96" cy="36" r="3" fill="#E3A21A" />
        </g>
      )}

      {/* Drop body */}
      <path
        d="M60 14C60 14 26 52 26 74C26 92.7777 41.2223 108 60 108C78.7777 108 94 92.7777 94 74C94 52 60 14 60 14Z"
        fill="url(#auraDropGrad)"
        stroke="#4B2E1A"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />

      {/* Inner shine */}
      <path
        d="M38 72C38 59 48 41 48 41C48 41 43 61 45 76C47 86 54 92 54 92C44 90 38 82 38 72Z"
        fill="#FFF6DE"
        fillOpacity="0.6"
      />

      {/* Little wooden chekku leaf sprout */}
      <path
        d="M60 14C62 8 70 6 74 10C70 14 64 15 60 14Z"
        fill="#1F4D36"
        stroke="#4B2E1A"
        strokeWidth="2"
      />

      {/* Face expressions */}
      {expression === 'happy' && (
        <g>
          <circle cx="49" cy="70" r="3.8" fill="#1D1B16" />
          <circle cx="71" cy="70" r="3.8" fill="#1D1B16" />
          <circle cx="50.2" cy="68.8" r="1.2" fill="#FFF6DE" />
          <circle cx="72.2" cy="68.8" r="1.2" fill="#FFF6DE" />
          <ellipse cx="42" cy="76" rx="4" ry="2.2" fill="#C7402D" fillOpacity="0.35" />
          <ellipse cx="78" cy="76" rx="4" ry="2.2" fill="#C7402D" fillOpacity="0.35" />
          <path d="M51 78C54.5 83.5 65.5 83.5 69 78" stroke="#4B2E1A" strokeWidth="3" strokeLinecap="round" />
        </g>
      )}

      {expression === 'thinking' && (
        <g>
          <circle cx="49" cy="69" r="3.5" fill="#1D1B16" />
          <circle cx="71" cy="67" r="3.5" fill="#1D1B16" />
          <path d="M44 62L53 63" stroke="#4B2E1A" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M67 60L76 58" stroke="#4B2E1A" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M54 80H65" stroke="#4B2E1A" strokeWidth="3" strokeLinecap="round" />
          {/* Magnifying glass */}
          <circle cx="88" cy="84" r="10" fill="#FFF6DE" fillOpacity="0.85" stroke="#4B2E1A" strokeWidth="3" />
          <path d="M95 91L104 100" stroke="#4B2E1A" strokeWidth="3.5" strokeLinecap="round" />
        </g>
      )}

      {expression === 'celebrating' && (
        <g>
          <path d="M44 70C46 66 51 66 53 70" stroke="#4B2E1A" strokeWidth="3" strokeLinecap="round" />
          <path d="M67 70C69 66 74 66 76 70" stroke="#4B2E1A" strokeWidth="3" strokeLinecap="round" />
          <path d="M50 77C52 86 68 86 70 77Z" fill="#C7402D" stroke="#4B2E1A" strokeWidth="2.5" strokeLinejoin="round" />
        </g>
      )}

      {expression === 'sorry' && (
        <g>
          <path d="M45 66L53 70" stroke="#4B2E1A" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M75 66L67 70" stroke="#4B2E1A" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="49" cy="73" r="3" fill="#1D1B16" />
          <circle cx="71" cy="73" r="3" fill="#1D1B16" />
          <path d="M52 84C55 79 65 79 68 84" stroke="#4B2E1A" strokeWidth="3" strokeLinecap="round" />
          <path d="M36 78C36 82 33 84 33 84C33 84 30 82 30 78C30 76 33 73 33 73C33 73 36 76 36 78Z" fill="#FFF6DE" stroke="#4B2E1A" strokeWidth="1.5" />
        </g>
      )}
    </motion.svg>
  );
};
