import { encodePcm16, wavFromPcm16 } from './audio';

const SECONDS = 60; // each piece stays well under the server's size limit

/** Records the microphone and hands over one WAV piece a minute. */
export async function record(onPiece: (wav: string) => void) {
  const context = new AudioContext();
  context.resume();
  let stream: MediaStream;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the microphone.');
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, autoGainControl: true } });
    await context.audioWorklet.addModule('/mic-worklet.js');
  } catch (e) {
    context.close();
    throw new Error((e as Error).name === 'NotAllowedError' ? 'Microphone permission was refused. Allow it in your iPad settings.' : (e as Error).message);
  }
  const source = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, 'mic');
  let buffers: Float32Array[] = [], length = 0, stopped = false;
  const cut = () => {
    if (length < context.sampleRate) return; // under a second holds nothing useful
    const all = new Float32Array(length);
    let at = 0;
    for (const b of buffers) { all.set(b, at); at += b.length; }
    buffers = []; length = 0;
    onPiece(wavFromPcm16(encodePcm16(all, context.sampleRate)));
  };
  node.port.onmessage = (e) => {
    if (stopped) return;
    buffers.push(e.data); length += e.data.length;
    if (length >= context.sampleRate * SECONDS) cut();
  };
  source.connect(node);
  node.connect(context.destination);
  return () => {
    if (stopped) return;
    stopped = true;
    cut();
    stream.getTracks().forEach((t) => t.stop());
    context.close();
  };
}
