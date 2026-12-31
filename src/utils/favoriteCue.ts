let context: AudioContext | undefined;

// Web Audio mixes the cue with the phrase, while a media element could take Android audio focus from it.
export const playFavoriteCue = () => {
  if (!globalThis.AudioContext) return;
  context ??= new AudioContext();
  void context.resume().catch(console.error);

  const start = context.currentTime;
  [880, 1320].forEach((frequency, index) => {
    const from = start + index * 0.07;
    const tone = context!.createOscillator();
    const volume = context!.createGain();
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0, from);
    volume.gain.linearRampToValueAtTime(0.2, from + 0.01);
    volume.gain.exponentialRampToValueAtTime(0.001, from + 0.12);
    tone.connect(volume).connect(context!.destination);
    tone.start(from);
    tone.stop(from + 0.12);
  });
};
