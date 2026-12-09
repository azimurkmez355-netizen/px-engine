import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, get, post } from './api';
import type { Me, Role, Store } from './types';

interface SessionCtx {
  me: Me | null;
  loading: boolean;
  role: Role | null;
  can: (roles: Role[]) => boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  storeId: string | null;
  setStoreId: (id: string | null) => void;
  stores: Store[];
}

const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const meQ = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await get<Me>('/auth/me');
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
  const me = meQ.data ?? null;
  const orgId = me?.activeOrganization?.id;
  const storesQ = useQuery({ queryKey: ['stores', orgId], queryFn: () => get<Store[]>('/stores'), enabled: !!orgId });
  const key = orgId ? `px.store.${orgId}` : null;
  const [storeId, setStoreIdState] = useState<string | null>(null);

  useEffect(() => {
    if (!key) return;
    setStoreIdState(localStorage.getItem(key));
  }, [key]);

  useEffect(() => {
    const stores = storesQ.data;
    if (!stores) return;
    if (storeId && !stores.some((s) => s.id === storeId)) setStoreIdState(null);
  }, [storesQ.data, storeId]);

  const value: SessionCtx = {
    me,
    loading: meQ.isLoading,
    role: me?.activeOrganization?.role ?? null,
    can: (roles) => !!me?.activeOrganization && roles.includes(me.activeOrganization.role),
    refresh: async () => {
      await qc.invalidateQueries({ queryKey: ['me'] });
    },
    logout: async () => {
      await post('/auth/logout');
      qc.clear();
      window.location.href = '/login';
    },
    storeId,
    setStoreId: (id) => {
      setStoreIdState(id);
      if (key) {
        if (id) localStorage.setItem(key, id);
        else localStorage.removeItem(key);
      }
      qc.invalidateQueries();
    },
    stores: storesQ.data ?? [],
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const c = useContext(Ctx);
  if (!c) throw new Error('SessionProvider eksik');
  return c;
}
