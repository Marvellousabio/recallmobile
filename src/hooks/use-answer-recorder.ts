import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useState } from 'react';

/** Short voice answers for "explain it back". Kept in cache; never uploaded as an asset. */
export function useAnswerRecorder() {
  const recorder = useAudioRecorder({ ...RecordingPresets.LOW_QUALITY, sampleRate: 16000, numberOfChannels: 1, bitRate: 24000 });
  const [recording, setRecording] = useState(false);

  const start = useCallback(async () => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) return false;
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setRecording(true);
    return true;
  }, [recorder]);

  /** Stops and returns the file uri, or null if too short. */
  const stop = useCallback(async (): Promise<string | null> => {
    const dur = recorder.currentTime;
    await recorder.stop();
    setRecording(false);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    return dur >= 1 && recorder.uri ? recorder.uri : null;
  }, [recorder]);

  return { recording, start, stop };
}
