import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { sound } from '../utils/sound';
import { CardBack } from './CardBack';

interface DealAnimationProps {
  gameId: string;
  onDone: () => void;
}

const FLY_CARDS = Array.from({ length: 16 }, (_, i) => {
  const toBottom = i % 2 === 0;
  const spreadX = ((i % 5) - 2) * 46;
  return {
    id: i,
    targetX: spreadX,
    targetY: toBottom ? 230 : -230,
    rotate: ((i % 7) - 3) * 8,
    delay: 0.42 + i * 0.042,
  };
});

export function DealAnimation({ gameId, onDone }: DealAnimationProps) {
  useEffect(() => {
    sound.shuffle();
    const timer = window.setTimeout(onDone, 1400);
    return () => window.clearTimeout(timer);
  }, [gameId, onDone]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-30 pointer-events-none flex items-center justify-center bg-black/25 backdrop-blur-[1px]"
    >
      <div className="relative flex items-center justify-center">
        {/* Left & Right riffle halves */}
        {[0, 1, 2, 3].map((idx) => (
          <motion.div
            key={`riffle-l-${idx}`}
            initial={{ x: -34, y: idx * -1.5, rotate: -6, opacity: 0.95 }}
            animate={{
              x: [-34, -10, 0],
              rotate: [-6, -2, 0],
              opacity: [0.95, 1, 0],
            }}
            transition={{ duration: 0.45, delay: idx * 0.055, ease: 'easeInOut' }}
            className="absolute"
          >
            <CardBack className="w-16 h-24 rounded-xl" />
          </motion.div>
        ))}

        {[0, 1, 2, 3].map((idx) => (
          <motion.div
            key={`riffle-r-${idx}`}
            initial={{ x: 34, y: idx * -1.5, rotate: 6, opacity: 0.95 }}
            animate={{
              x: [34, 10, 0],
              rotate: [6, 2, 0],
              opacity: [0.95, 1, 0],
            }}
            transition={{ duration: 0.45, delay: idx * 0.055 + 0.03, ease: 'easeInOut' }}
            className="absolute"
          >
            <CardBack className="w-16 h-24 rounded-xl" />
          </motion.div>
        ))}

        {/* Flying deal cards */}
        {FLY_CARDS.map((item) => (
          <motion.div
            key={item.id}
            initial={{ x: 0, y: 0, scale: 0.9, rotate: 0, opacity: 0 }}
            animate={{
              x: [0, item.targetX],
              y: [0, item.targetY],
              scale: [0.92, 0.72],
              rotate: [0, item.rotate],
              opacity: [0, 1, 1, 0],
            }}
            transition={{
              duration: 0.55,
              delay: item.delay,
              ease: 'easeOut',
            }}
            className="absolute"
          >
            <CardBack className="w-14 h-20 rounded-xl" />
          </motion.div>
        ))}

        {/* Label pill */}
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: [0, 1, 1, 0], scale: 1 }}
          transition={{ duration: 1.35 }}
          className="mt-32 px-4 py-1.5 rounded-full bg-emerald-950/90 border border-amber-400/40 text-amber-300 text-xs font-black tracking-wide shadow-xl"
        >
          Mengocok &amp; Mengagih Kad...
        </motion.div>
      </div>
    </div>
  );
}
