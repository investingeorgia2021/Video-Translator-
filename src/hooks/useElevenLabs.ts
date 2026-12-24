import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ElevenLabsConnectResponse,
  ElevenLabsSubscriptionInfo,
  ElevenLabsVoiceSummary,
} from '../shared/dubsync';
import { safeFetchJson } from '../utils/safeFetch';

const LOCAL_ELEVENLABS_KEY = 'dubsync_elevenlabs_api_key_v1';

function readStoredElevenLabsKey(): string {
  try {
    return (window.localStorage.getItem(LOCAL_ELEVENLABS_KEY) || '').trim();
  } catch {
    return '';
  }
}

function writeStoredElevenLabsKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      window.localStorage.setItem(LOCAL_ELEVENLABS_KEY, trimmed);
    } else {
      window.localStorage.removeItem(LOCAL_ELEVENLABS_KEY);
    }
  } catch {
    // ignore storage quota/privacy restrictions
  }
}

export interface ElevenLabsState {
  apiKey: string;
  setApiKey: (next: string) => void;
  voices: ElevenLabsVoiceSummary[];
  subscription: ElevenLabsSubscriptionInfo | null;
  usingServerKey: boolean;
  connected: boolean;
  loading: boolean;
  error: string | null;
  connect: (overrideKey?: string) => Promise<ElevenLabsConnectResponse | null>;
  clearKey: () => void;
  getAuthHeaders: () => Record<string, string>;
}

export function useElevenLabs(serverKeyConfigured = false): ElevenLabsState {
  const [apiKey, setApiKeyState] = useState<string>(() => readStoredElevenLabsKey());
  const [voices, setVoices] = useState<ElevenLabsVoiceSummary[]>([]);
  const [subscription, setSubscription] = useState<ElevenLabsSubscriptionInfo | null>(null);
  const [usingServerKey, setUsingServerKey] = useState(false);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoConnectedRef = useRef(false);

  const setApiKey = useCallback((next: string) => {
    const clean = next.trim();
    setApiKeyState(clean);
    writeStoredElevenLabsKey(clean);
    if (!clean) {
      setConnected(false);
      setUsingServerKey(false);
      setVoices([]);
      setSubscription(null);
      setError(null);
    }
  }, []);

  const connect = useCallback(
    async (overrideKey?: string): Promise<ElevenLabsConnectResponse | null> => {
      const keyToUse = (overrideKey !== undefined ? overrideKey : apiKey).trim();
      if (overrideKey !== undefined) {
        setApiKeyState(keyToUse);
        writeStoredElevenLabsKey(keyToUse);
      }

      if (!keyToUse && !serverKeyConfigured) {
        setError('გთხოვთ შეიყვანოთ ElevenLabs API გასაღები.');
        setConnected(false);
        return null;
      }

      setLoading(true);
      setError(null);
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (keyToUse) headers['X-ElevenLabs-Key'] = keyToUse;

        const data = await safeFetchJson<ElevenLabsConnectResponse>('/api/elevenlabs/connect', {
          method: 'POST',
          headers,
          body: JSON.stringify({}),
        });

        setVoices(Array.isArray(data.voices) ? data.voices : []);
        setSubscription(data.subscription || null);
        setUsingServerKey(Boolean(data.usingServerKey));
        setConnected(true);
        return data;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'ElevenLabs-თან დაკავშირება ვერ მოხერხდა.';
        setError(msg);
        setConnected(false);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [apiKey, serverKeyConfigured],
  );

  const clearKey = useCallback(() => {
    setApiKeyState('');
    writeStoredElevenLabsKey('');
    setVoices([]);
    setSubscription(null);
    setConnected(false);
    setUsingServerKey(false);
    setError(null);
  }, []);

  const getAuthHeaders = useCallback((): Record<string, string> => {
    const trimmed = apiKey.trim();
    return trimmed ? { 'X-ElevenLabs-Key': trimmed } : {};
  }, [apiKey]);

  // Auto-connect once on mount if user already has a saved browser-local key or server key is active
  useEffect(() => {
    if (autoConnectedRef.current) return;
    if (apiKey.trim().length >= 10 || serverKeyConfigured) {
      autoConnectedRef.current = true;
      void connect(apiKey.trim() || undefined);
    }
  }, [apiKey, serverKeyConfigured, connect]);

  return {
    apiKey,
    setApiKey,
    voices,
    subscription,
    usingServerKey,
    connected,
    loading,
    error,
    connect,
    clearKey,
    getAuthHeaders,
  };
}
