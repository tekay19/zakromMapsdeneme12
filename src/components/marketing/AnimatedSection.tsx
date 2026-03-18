"use client";

import { motion, type Variants } from "framer-motion";
import { type ReactNode } from "react";

/* ─────────────────────────────────────────────
   VIEWPORT PRESET — shared across all marketing pages
───────────────────────────────────────────── */
export const VP = { once: true, amount: 0.15 } as const;

/* ─────────────────────────────────────────────
   ANIMATION VARIANTS
───────────────────────────────────────────── */
export const fadeUp: Variants = {
    hidden: { opacity: 0, y: 28 },
    visible: { opacity: 1, y: 0 },
};

export const fadeRight: Variants = {
    hidden: { opacity: 0, x: -32 },
    visible: { opacity: 1, x: 0 },
};

export const fadeLeft: Variants = {
    hidden: { opacity: 0, x: 32 },
    visible: { opacity: 1, x: 0 },
};

export const scaleIn: Variants = {
    hidden: { opacity: 0, scale: 0.92 },
    visible: { opacity: 1, scale: 1 },
};

export const staggerContainer: Variants = {
    hidden: {},
    visible: { transition: { staggerChildren: 0.08 } },
};

/* ─────────────────────────────────────────────
   ANIMATED SECTION — scroll-reveal wrapper
   Wraps any section with a whileInView animation.
───────────────────────────────────────────── */
type AnimatedSectionProps = {
    children: ReactNode;
    className?: string;
    variant?: "fadeUp" | "fadeRight" | "fadeLeft" | "scaleIn";
    delay?: number;
    duration?: number;
    as?: "section" | "div" | "article";
};

const variantMap = {
    fadeUp,
    fadeRight,
    fadeLeft,
    scaleIn,
};

export function AnimatedSection({
    children,
    className,
    variant = "fadeUp",
    delay = 0,
    duration = 0.6,
    as = "section",
}: AnimatedSectionProps) {
    const Component = motion[as] as typeof motion.section;
    return (
        <Component
            initial="hidden"
            whileInView="visible"
            viewport={VP}
            variants={variantMap[variant]}
            transition={{ duration, delay, ease: [0.22, 1, 0.36, 1] }}
            className={className}
        >
            {children}
        </Component>
    );
}

/* ─────────────────────────────────────────────
   STAGGER WRAPPER — children animate one after another
───────────────────────────────────────────── */
export function StaggerWrapper({
    children,
    className,
    delay = 0,
}: {
    children: ReactNode;
    className?: string;
    delay?: number;
}) {
    return (
        <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={VP}
            variants={staggerContainer}
            transition={{ delay }}
            className={className}
        >
            {children}
        </motion.div>
    );
}

/* ─────────────────────────────────────────────
   STAGGER ITEM — individual child inside StaggerWrapper
───────────────────────────────────────────── */
export function StaggerItem({
    children,
    className,
}: {
    children: ReactNode;
    className?: string;
}) {
    return (
        <motion.div
            variants={fadeUp}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className={className}
        >
            {children}
        </motion.div>
    );
}
