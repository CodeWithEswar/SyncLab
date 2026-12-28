import type { Transition, Variants } from 'framer-motion';

export const MOTION_DURATIONS = {
  instant: 0,
  fast: 0.1,
  normal: 0.16,
  medium: 0.22,
  slow: 0.32,
} as const;

export const MOTION_EASING = {
  standard: [0.2, 0, 0, 1] as const,
  enter: [0.16, 1, 0.3, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
};

export const baseTransition: Transition = {
  duration: MOTION_DURATIONS.normal,
  ease: MOTION_EASING.standard,
};

export const fadeVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: MOTION_DURATIONS.normal, ease: MOTION_EASING.enter },
  },
  exit: { opacity: 0, transition: { duration: MOTION_DURATIONS.fast, ease: MOTION_EASING.exit } },
};

export const subtleEntranceVariants: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION_DURATIONS.medium, ease: MOTION_EASING.enter },
  },
  exit: {
    opacity: 0,
    y: 4,
    transition: { duration: MOTION_DURATIONS.fast, ease: MOTION_EASING.exit },
  },
};

export const panelExpansionVariants: Variants = {
  collapsed: { opacity: 0, height: 0, overflow: 'hidden' },
  expanded: {
    opacity: 1,
    height: 'auto',
    transition: { duration: MOTION_DURATIONS.medium, ease: MOTION_EASING.enter },
  },
};

export const dialogVariants: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: 6 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: { duration: MOTION_DURATIONS.normal, ease: MOTION_EASING.enter },
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    y: 4,
    transition: { duration: MOTION_DURATIONS.fast, ease: MOTION_EASING.exit },
  },
};

export const drawerVariants: Variants = {
  hidden: { x: '100%' },
  visible: { x: 0, transition: { duration: MOTION_DURATIONS.medium, ease: MOTION_EASING.enter } },
  exit: { x: '100%', transition: { duration: MOTION_DURATIONS.normal, ease: MOTION_EASING.exit } },
};

export const toastVariants: Variants = {
  hidden: { opacity: 0, y: 12, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: MOTION_DURATIONS.normal, ease: MOTION_EASING.enter },
  },
  exit: {
    opacity: 0,
    y: 8,
    scale: 0.98,
    transition: { duration: MOTION_DURATIONS.fast, ease: MOTION_EASING.exit },
  },
};

export const listItemVariants: Variants = {
  hidden: { opacity: 0, x: -4 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { duration: MOTION_DURATIONS.normal, ease: MOTION_EASING.enter },
  },
  exit: {
    opacity: 0,
    x: 4,
    transition: { duration: MOTION_DURATIONS.fast, ease: MOTION_EASING.exit },
  },
};

export const motionPresets = {
  fade: fadeVariants,
  subtleEntrance: subtleEntranceVariants,
  panelExpansion: panelExpansionVariants,
  dialog: dialogVariants,
  drawer: drawerVariants,
  toast: toastVariants,
  listItem: listItemVariants,
} as const;
