/** Height and weight of a created player, in both games. For show only: no rating or match reads them. */
export interface Body { cm: number; kg: number }
export const HEIGHT = { min: 150, max: 215 }, WEIGHT = { min: 45, max: 120 }, AVERAGE: Body = { cm: 180, kg: 72 };
const within = (v: unknown, r: { min: number; max: number }): v is number => Number.isInteger(v) && (v as number) >= r.min && (v as number) <= r.max;
export const validBody = (b: { cm?: unknown; kg?: unknown }): b is Body => within(b.cm, HEIGHT) && within(b.kg, WEIGHT);
export const heightText = (cm: number) => { const inches = Math.round(cm / 2.54); return `${cm} cm (${Math.floor(inches / 12)}′${inches % 12}″)`; };
export const weightText = (kg: number) => `${kg} kg (${Math.round(kg * 2.20462)} lb)`;
