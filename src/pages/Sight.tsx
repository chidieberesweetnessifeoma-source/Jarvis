import { useEffect, useRef, useState } from 'react';
import Voice from './Voice';
import type { Health } from '../App';

export default function Sight({ health, changed }: { health: Health; changed: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | undefined, over = false;
    setError('');
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 } } }).then((s) => {
      if (over) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      if (video.current) { video.current.srcObject = s; video.current.play().catch(() => {}); }
    }).catch((e) => { setError(e.name === 'NotAllowedError' ? 'Camera permission was refused. Allow it in your browser or iPad settings.' : `Camera unavailable (${e.name}).`); setOn(false); });
    const hidden = () => { if (document.hidden) setOn(false); };
    document.addEventListener('visibilitychange', hidden);
    return () => { over = true; stream?.getTracks().forEach((t) => t.stop()); if (video.current) video.current.srcObject = null; document.removeEventListener('visibilitychange', hidden); };
  }, [on, facing]);

  function frame() {
    const v = video.current;
    if (!v?.videoWidth || !v.srcObject) return null;
    const scale = Math.min(1, 768 / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(v.videoWidth * scale); canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext('2d')!.drawImage(v, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.7).split(',')[1];
  }

  return (
    <>
      <p className="muted">While a conversation runs and the camera is on, one picture a second goes to Gemini's free tier, which may use and review it. Do not show ID cards, bank details or other people.</p>
      <section className="card">
        <video ref={video} muted playsInline style={{ width: '100%', maxHeight: '50vh', display: on ? 'block' : 'none' }} />
        <div className="row center-row">
          <button className={on ? 'danger' : 'primary'} onClick={() => setOn(!on)}>{on ? 'Turn camera off' : 'Turn camera on'}</button>
          {on && <button onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}>Switch camera</button>}
        </div>
        {error && <p className="bad" role="alert">{error}</p>}
      </section>
      <Voice health={health} changed={changed} practice={{ mode: 'sight', side: '', topic: '' }} frame={frame} />
    </>
  );
}
