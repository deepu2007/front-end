// src/hooks/useVoiceInput.js
//
// Ask Previu's mic: record with MediaRecorder, send the recording to the
// server for Sarvam speech-to-text, hand the transcript to onText. The caller
// puts it in the chat input — it is never sent on its own, so the patient
// checks it first.
//
//   const { lang, state, seconds, waveRef, start, stop } = useVoiceInput({ onText, onError });
//
// lang is null until the server says voice is on for this patient (and always
// null where the browser cannot record), so the caller renders nothing.
// state: 'idle' | 'recording' | 'transcribing'. waveRef goes on the waveform
// element; the mic level is written to its --level CSS variable every frame,
// without re-rendering.

import { useCallback, useEffect, useRef, useState } from 'react';
import { getVoiceLanguage, transcribe } from '../services/chatVoiceAPI';

const MAX_SECONDS = 60;
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];

const canRecord = () => typeof window !== 'undefined'
  && !!navigator.mediaDevices?.getUserMedia && typeof window.MediaRecorder !== 'undefined';

// The browser's reason, so the patient is sent to the right fix.
function micErrorMessage(err) {
  if (err?.name === 'NotFoundError') return 'No microphone found. Connect one, or type instead.';
  if (err?.name === 'NotReadableError') return 'The microphone is in use by another app. Close it and try again, or type instead.';
  return 'Microphone access is blocked. Allow it in your browser settings, or type instead.';
}

export function useVoiceInput({ onText, onError }) {
  const [lang, setLang] = useState(null);
  const [state, setState] = useState('idle');
  const [seconds, setSeconds] = useState(0);
  const waveRef = useRef(null);
  const recorderRef = useRef(null);
  const cleanupRef = useRef(() => {});
  const cancelledRef = useRef(false);
  const callbacks = useRef({ onText, onError });
  callbacks.current = { onText, onError };

  useEffect(() => {
    if (!canRecord()) return undefined;
    let alive = true;
    getVoiceLanguage().then((l) => { if (alive) setLang(l); });
    return () => { alive = false; };
  }, []);

  const stop = useCallback(() => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (!lang || recorderRef.current) return;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      callbacks.current.onError?.(micErrorMessage(err));
      return;
    }

    const mimeType = MIME_TYPES.find((t) => window.MediaRecorder.isTypeSupported?.(t));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks = [];
    cancelledRef.current = false;

    // Mic level → --level (0..1) on the waveform, once per frame.
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    audioCtx.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let frame = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(samples);
      let peak = 0;
      for (const v of samples) peak = Math.max(peak, Math.abs(v - 128));
      waveRef.current?.style.setProperty('--level', Math.min(1, peak / 64).toFixed(2));
      frame = requestAnimationFrame(tick);
    };
    tick();

    const timer = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= MAX_SECONDS) stop();
        return s + 1;
      });
    }, 1000);

    cleanupRef.current = () => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
      stream.getTracks().forEach((t) => t.stop());
      audioCtx.close().catch(() => {});
    };

    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onstop = async () => {
      cleanupRef.current();
      recorderRef.current = null;
      if (cancelledRef.current || chunks.length === 0) { setState('idle'); return; }
      setState('transcribing');
      const result = await transcribe(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }), lang);
      if (cancelledRef.current) return;
      setState('idle');
      if (result.ok && result.text) callbacks.current.onText?.(result.text);
      else if (result.reason === 'EMPTY') callbacks.current.onError?.('I didn’t catch that. Try again, or type instead.');
      else callbacks.current.onError?.('Voice isn’t working right now. Please type instead.');
    };

    recorderRef.current = recorder;
    setSeconds(0);
    setState('recording');
    recorder.start();
  }, [lang, stop]);

  // Leaving the screen mid-recording discards it.
  useEffect(() => () => {
    cancelledRef.current = true;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    else cleanupRef.current();
  }, []);

  return { lang, state, seconds, waveRef, start, stop };
}
