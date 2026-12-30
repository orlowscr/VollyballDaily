import { createContext, useContext } from 'react';
import type { Me, ModeId } from '../../shared/api.ts';
export interface Session { me: Me | null; setMe: (m: Me | null) => void; refresh: () => Promise<void> }
export const SessionContext = createContext<Session>(null as unknown as Session);
export const useSession = () => useContext(SessionContext);

export const MODE: Record<ModeId, { name: string; verb: string; line: string }> = {
  draft: { name: 'Draft', verb: 'Start the draft', line: 'Every school drafts from one player pool. Seven picks in a snake order.' },
  auction: { name: 'Auction', verb: 'Enter the auction', line: 'Six bidders, one budget each, and every player sold live.' },
  spin: { name: 'Spin', verb: 'Pull the first school', line: 'Pull a school, spin for a player, and build whatever fortune gives you.' },
  create: { name: 'Create', verb: 'Create a player', line: 'Take one attribute from each character you land on and become a recruit.' },
  dream: { name: 'Dream Team', verb: 'Deal the coaches', line: 'One strong choice for every slot, then a qualifier with a second chance.' },
};
