import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { EventRow } from '../db/types';

interface ActiveEventContextValue {
  activeEvent: EventRow | null;
  setActiveEvent: (event: EventRow | null) => void;
}

const ActiveEventContext = createContext<ActiveEventContextValue | undefined>(undefined);

export function ActiveEventProvider({ children }: { children: React.ReactNode }) {
  const [activeEvent, setActiveEventState] = useState<EventRow | null>(null);

  const setActiveEvent = useCallback((event: EventRow | null) => {
    setActiveEventState(event);
  }, []);

  const value = useMemo(() => ({ activeEvent, setActiveEvent }), [activeEvent, setActiveEvent]);

  return <ActiveEventContext.Provider value={value}>{children}</ActiveEventContext.Provider>;
}

export function useActiveEvent(): ActiveEventContextValue {
  const ctx = useContext(ActiveEventContext);
  if (!ctx) throw new Error('useActiveEvent must be used within ActiveEventProvider');
  return ctx;
}
