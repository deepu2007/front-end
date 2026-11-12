// Calls refresh() every few seconds while any record is being triaged by the server, so a screen that did not start the run
// (doctor, patient) still shows the progress and then the new result.
import { useEffect } from 'react';
import { SERVER_RUNNING } from '../components/ServerTriageBanner';

export default function useRefreshWhileRunning(records, refresh, intervalMs = 5000) {
  const running = records.some(r => SERVER_RUNNING.includes(r.processingStatus));
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(refresh, intervalMs);
    return () => clearInterval(id);
  }, [running, refresh, intervalMs]);
}
