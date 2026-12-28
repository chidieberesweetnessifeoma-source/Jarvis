import type { Failed } from '../lib/offline';

export default function SyncBar({ online, waiting, failed, retry, dismiss }: { online: boolean; waiting: number; failed: Failed[]; retry: () => void; dismiss: () => void }) {
  const changes = `${waiting} change${waiting === 1 ? '' : 's'}`;
  return (
    <>
      {(!online || waiting > 0) && <div className="banner" role="status">
        {!online ? `Offline. You are seeing the copy saved on this device.${waiting ? ` ${changes} waiting to send.` : ''}` : `${changes} waiting to send. `}
        {online && <button onClick={retry}>Send now</button>}
      </div>}
      {failed.length > 0 && <div className="banner bad" role="alert">
        The server refused {failed.length} saved change{failed.length === 1 ? '' : 's'}:
        <ul>{failed.slice(0, 5).map((f, i) => <li key={i}>{f.type} in {f.table.replace('_', ' ')}: {String(f.values?.title ?? '')} — {f.error}</li>)}</ul>
        <button onClick={dismiss}>Dismiss</button>
      </div>}
    </>
  );
}
