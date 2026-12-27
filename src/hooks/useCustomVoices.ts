import { useCallback, useEffect, useState } from 'react';
import type { CustomVoiceRecord } from '../shared/dubsync';
import {
  CUSTOM_VOICES_CHANGED_EVENT,
  loadCustomVoices,
  removeCustomVoice,
  upsertCustomVoice,
} from '../utils/customVoiceStore';

export function useCustomVoices() {
  const [voices, setVoices] = useState<CustomVoiceRecord[]>(() => loadCustomVoices());

  const refresh = useCallback(() => {
    setVoices(loadCustomVoices());
  }, []);

  useEffect(() => {
    const handler = () => refresh();
    window.addEventListener(CUSTOM_VOICES_CHANGED_EVENT, handler);
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener(CUSTOM_VOICES_CHANGED_EVENT, handler);
      window.removeEventListener('storage', handler);
    };
  }, [refresh]);

  const saveVoice = useCallback((record: CustomVoiceRecord) => {
    const next = upsertCustomVoice(record);
    setVoices(next);
  }, []);

  const deleteVoice = useCallback(async (voiceId: string) => {
    const next = await removeCustomVoice(voiceId);
    setVoices(next);
  }, []);

  return {
    voices,
    refresh,
    saveVoice,
    deleteVoice,
  };
}
