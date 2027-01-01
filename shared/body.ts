/** Height and weight of a created player, in both games, each taken from a character he lands on. For show only: no rating or match reads them. */
export interface Body { cm: number; kg: number; /** the weight is worked out from the height */ about?: boolean }
/** The two picks of Create beside the ratings. */
export type BodyKey = 'height' | 'weight';
export const BODY_KEYS: BodyKey[] = ['height', 'weight'];
export const isBody = (k: string): k is BodyKey => k === 'height' || k === 'weight';
export const heightText = (cm: number) => { const inches = Math.round(cm / 2.54); return `${cm} cm (${Math.floor(inches / 12)}′${inches % 12}″)`; };
export const weightText = (kg: number, about = false) => `${about ? 'about ' : ''}${kg} kg (${Math.round(kg * 2.20462)} lb)`;
/** A usual weight for a footballer this tall, for series that give none: a body mass index of 22.8. */
export const usualWeight = (cm: number) => Math.round(22.8 * (cm / 100) ** 2);
