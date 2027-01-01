/** Heights as the series gives them. No weight is listed for anybody, so it is worked out from the height and marked "about". */
import heights from './heights.json' with { type: 'json' };
import { usualWeight, type Body } from '../../shared/body.ts';
const HEIGHTS = heights as Record<string, number>;
export const bodyOf = (id: string): Body | undefined => { const cm = HEIGHTS[id]; return cm === undefined ? undefined : { cm, kg: usualWeight(cm), about: true }; };
