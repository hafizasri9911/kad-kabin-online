import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

interface FlipCardProps {
  front: ReactNode;
  back: ReactNode;
  startFaceDown?: boolean;
}

export function FlipCard({ front, back, startFaceDown = true }: FlipCardProps) {
  return (
    <div style={{ perspective: '900px' }} className="relative">
      <motion.div
        initial={{ rotateY: startFaceDown ? 180 : 0 }}
        animate={{ rotateY: 0 }}
        transition={{ delay: 0.12, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        style={{ transformStyle: 'preserve-3d' }}
        className="relative"
      >
        <div style={{ backfaceVisibility: 'hidden' }}>{front}</div>
        <div
          style={{
            backfaceVisibility: 'hidden',
            transform: 'rotateY(180deg)',
          }}
          className="absolute inset-0"
        >
          {back}
        </div>
      </motion.div>
    </div>
  );
}
