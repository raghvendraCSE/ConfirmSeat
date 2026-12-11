import { motion } from "framer-motion";

// Shared premium motion primitives for ConfirmSeats.
// Built on framer-motion (free, MIT). All entrances are short and
// transform/opacity-only so they stay smooth on phones.

export const EASE = [0.22, 1, 0.36, 1];

/** Fade + rise once when the element scrolls into view. */
export function FadeUp({ children, delay = 0, y = 18, className }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.55, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/** Parent variants for staggered children (use with `staggerItem`). */
export const staggerContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
};

export const staggerItem = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
};

/** Staggered container + item pair (renders motion.divs). */
export function Stagger({ children, className, delay = 0, gap = 0.06 }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-40px" }}
      variants={{
        hidden: {},
        show: {
          transition: { staggerChildren: gap, delayChildren: delay },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }) {
  return (
    <motion.div className={className} variants={staggerItem}>
      {children}
    </motion.div>
  );
}

/** Primary CTA button with spring hover/tap feedback. */
export function SpringButton({ children, className, ...props }) {
  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 400, damping: 22 }}
      className={className}
      {...props}
    >
      {children}
    </motion.button>
  );
}
