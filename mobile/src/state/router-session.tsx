import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { RouterRepository } from '@/data/router-repository';
import { UbusClient } from '@/lib/rpc/ubus-client';
import {
  loadSavedProfiles,
  removeSavedProfile,
  saveProfile,
} from '@/lib/storage';
import type { ConnectionMode, RouterProfile } from '@/types/router';

interface RouterSessionValue {
  initializing: boolean;
  mode: ConnectionMode | null;
  profile: RouterProfile | null;
  repository: RouterRepository | null;
  savedProfile: RouterProfile | null;
  savedProfiles: RouterProfile[];
  connect: (profile: RouterProfile) => Promise<void>;
  enterDemo: () => void;
  disconnect: () => Promise<void>;
  forgetProfile: (profile: RouterProfile) => Promise<void>;
}

const RouterSessionContext = createContext<RouterSessionValue | null>(null);

export function RouterSessionProvider({ children }: PropsWithChildren) {
  const [initializing, setInitializing] = useState(true);
  const [mode, setMode] = useState<ConnectionMode | null>(null);
  const [profile, setProfile] = useState<RouterProfile | null>(null);
  const [savedProfile, setSavedProfile] = useState<RouterProfile | null>(null);
  const [savedProfiles, setSavedProfiles] = useState<RouterProfile[]>([]);
  const [repository, setRepository] = useState<RouterRepository | null>(null);

  useEffect(() => {
    loadSavedProfiles()
      .then((profiles) => {
        setSavedProfiles(profiles);
        setSavedProfile(profiles[0] ?? null);
      })
      .finally(() => setInitializing(false));
  }, []);

  const connect = useCallback(async (nextProfile: RouterProfile) => {
    const { client } = await UbusClient.login(
      nextProfile.baseUrl,
      nextProfile.username,
      nextProfile.password,
    );
    const nextRepository = new RouterRepository('router', client);
    await nextRepository.getDashboard();
    const connectedProfile = {
      ...nextProfile,
      baseUrl: client.baseUrl,
    };
    const profiles = await saveProfile(connectedProfile, nextProfile);
    setProfile(connectedProfile);
    setSavedProfiles(profiles);
    setSavedProfile(profiles[0] ?? null);
    setRepository(nextRepository);
    setMode('router');
  }, []);

  const enterDemo = useCallback(() => {
    setProfile(null);
    setRepository(new RouterRepository('demo'));
    setMode('demo');
  }, []);

  const disconnect = useCallback(async () => {
    if (profile) {
      const profiles = await removeSavedProfile(profile);
      setSavedProfiles(profiles);
      setSavedProfile(profiles[0] ?? null);
    }
    setMode(null);
    setProfile(null);
    setRepository(null);
  }, [profile]);

  const forgetProfile = useCallback(async (target: RouterProfile) => {
    const profiles = await removeSavedProfile(target);
    setSavedProfiles(profiles);
    setSavedProfile(profiles[0] ?? null);
  }, []);

  const value = useMemo(
    () => ({
      initializing,
      mode,
      profile,
      repository,
      savedProfile,
      savedProfiles,
      connect,
      enterDemo,
      disconnect,
      forgetProfile,
    }),
    [
      connect,
      disconnect,
      enterDemo,
      forgetProfile,
      initializing,
      mode,
      profile,
      repository,
      savedProfile,
      savedProfiles,
    ],
  );

  return (
    <RouterSessionContext.Provider value={value}>
      {children}
    </RouterSessionContext.Provider>
  );
}

export function useRouterSession(): RouterSessionValue {
  const value = useContext(RouterSessionContext);
  if (!value) {
    throw new Error('useRouterSession must be used inside RouterSessionProvider');
  }
  return value;
}
