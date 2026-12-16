import type { CSSProperties } from 'react';
type EventColors = { primary_color?: string | null; accent_color?: string | null };

export const eventTheme = (event: EventColors): CSSProperties => ({ '--event-primary': /^#[0-9a-f]{6}$/i.test(event.primary_color || '') ? event.primary_color : '#7c5cfc', '--event-accent': /^#[0-9a-f]{6}$/i.test(event.accent_color || '') ? event.accent_color : '#25d6e9' }) as CSSProperties;
