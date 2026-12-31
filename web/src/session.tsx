import { createContext, useContext } from 'react';
import type { Me, ModeId } from '../../shared/api.ts';
export interface Session { me: Me | null; setMe: (m: Me | null) => void; refresh: () => Promise<void> }
export const SessionContext = createContext<Session>(null as unknown as Session);
export const useSession = () => useContext(SessionContext);

export const MODE: Record<ModeId, { name: string; line: string }> = {
  draft: { name: 'Draft', line: 'Pick in turn from one board.' },
  auction: { name: 'Auction', line: 'Outbid your rivals on the same budget.' },
  spin: { name: 'Spin', line: 'Spin for a team, then for one of its players.' },
  create: { name: 'Create', line: 'Build your own player, one stat at a time.' },
  dream: { name: 'Dream Team', line: 'Choose one player for each position from a small deal.' },
};
