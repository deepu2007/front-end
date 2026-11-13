// src/hooks/useSpeech.js
//
// Ask Previu's "Listen": read a reply aloud with Sarvam text-to-speech.
//
//   const { playing, play, stop } = useSpeech({ lang, onError });
//   play(key, text)    — playing becomes { key, status: 'loading' | 'playing' }; null when done
//
// One reply plays at a time; play() on another one, or stop(), cancels the
// first. A long reply is read in sentence-sized pieces, the next fetched while
// the current one plays, because the server takes at most 1,500 characters.

import { useCallback, useEffect, useRef, useState } from 'react';
import { speak } from '../services/chatVoiceAPI';

const CHUNK_CHARS = 1400;
// A silent clip played inside the tap: Safari only lets an <audio> element play
// later (after the network call) if it was started by the patient's own gesture.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

/** Plain sentences only: markdown marks and links would be read out literally. */
export function speakableText(text) {
  return String(text || '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitForSpeech(text) {
  const sentences = text.split(/(?<=[.!?।])\s+/);
  const chunks = [];
  let current = '';
  for (const s of sentences) {
    if (current && current.length + s.length + 1 > CHUNK_CHARS) { chunks.push(current); current = ''; }
    current = current ? `${current} ${s}` : s;
    while (current.length > CHUNK_CHARS) { chunks.push(current.slice(0, CHUNK_CHARS)); current = current.slice(CHUNK_CHARS); }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function useSpeech({ lang, onError }) {
  const [playing, setPlaying] = useState(null);
  const audioRef = useRef(null);
  const runRef = useRef(0);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const stop = useCallback(() => {
    runRef.current += 1;
    audioRef.current?.pause();
    setPlaying(null);
  }, []);

  const play = useCallback(async (key, text) => {
    const chunks = splitForSpeech(speakableText(text));
    if (!lang || chunks.length === 0) return;
    const run = ++runRef.current;
    audioRef.current?.pause();

    const audio = audioRef.current || new Audio();
    audioRef.current = audio;
    audio.src = SILENCE;
    audio.play().catch(() => {});
    setPlaying({ key, status: 'loading' });

    let next = speak(chunks[0], lang);
    for (let i = 0; i < chunks.length; i += 1) {
      const result = await next;
      if (run !== runRef.current) return;
      if (!result.ok) {
        setPlaying(null);
        onErrorRef.current?.('Voice isn’t working right now. You can still read the reply.');
        return;
      }
      if (i + 1 < chunks.length) next = speak(chunks[i + 1], lang);
      setPlaying({ key, status: 'playing' });
      audio.src = `data:${result.mimeType || 'audio/wav'};base64,${result.audio}`;
      // eslint-disable-next-line no-await-in-loop
      const finished = await new Promise((resolve) => {
        audio.onended = () => resolve(true);
        audio.onerror = () => resolve(false);
        audio.onpause = () => resolve(false);
        audio.play().catch(() => resolve(false));
      });
      if (run !== runRef.current) return;
      if (!finished) { setPlaying(null); return; }
    }
    setPlaying(null);
  }, [lang]);

  useEffect(() => () => { runRef.current += 1; audioRef.current?.pause(); }, []);

  return { playing, play, stop };
}
