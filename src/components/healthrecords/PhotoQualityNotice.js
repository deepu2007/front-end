import React, { useEffect, useState } from 'react';
import { assessPhotoQuality } from '../../utils/photoQuality';

/** Problems with the chosen photo of a blood report (none for a PDF, another record type, or a photo that is fine). */
export function usePhotoQuality(file, recordType) {
  const [problems, setProblems] = useState([]);
  useEffect(() => {
    let cancelled = false;
    setProblems([]);
    if (file && recordType === 'BLOOD_TEST') {
      assessPhotoQuality(file).then((p) => { if (!cancelled) setProblems(p); });
    }
    return () => { cancelled = true; };
  }, [file, recordType]);
  return problems;
}

/** Warns, never blocks: an unreadable photo still goes to a navigator, who reads the original. */
export default function PhotoQualityNotice({ problems }) {
  if (!problems?.length) return null;
  return (
    <div className="alert alert-warning" role="alert" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
      {problems.map((p) => <div key={p.code}>{p.message}</div>)}
      <div style={{ fontWeight: 400 }}>
        You can still upload it, but it will be held for a navigator to read from the original, which takes longer.
      </div>
    </div>
  );
}
