import { decodePcm16, encodePcm16 } from './audio';

export type State = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking';
export type Line = { role: 'user' | 'assistant'; content: string; open: boolean };
type Events = {
  state: (s: State) => void; lines: (l: Line[]) => void; error: (m: string) => void; changed: () => void;
  authorise: () => Promise<Record<string, string>>;
  client: (c: { music?: boolean; paused?: boolean; study?: { minutes: number; goal?: string }; answer?: string }) => void;
  yielded: () => void;
  board?: (args: unknown) => void;
  frame?: () => string | null; // a JPEG from the camera, base64
  open?: (page: string) => void;
};
export type Practice = { mode: 'moot' | 'viva' | 'trial' | 'client' | 'class' | 'sight' | 'hud'; side: string; topic: string };
const URL_BASE = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

/** One live conversation: microphone up, speech down, over a WebSocket to Gemini. */
export class VoiceSession {
  private ws?: WebSocket; private ctx?: AudioContext; private mic?: MediaStream; private gain?: GainNode;
  private playing = new Set<AudioBufferSourceNode>(); private nextAt = 0;
  private silenced = false; private cancelled = new Set<string>(); private ended = false; private ready = false;
  // Set when music has been started: the session ends after the reply so the song cannot talk over you.
  private yielding = false; private closing?: ReturnType<typeof setTimeout>; private fallback?: ReturnType<typeof setTimeout>;
  lines: Line[] = [];
  private calls: Promise<void>[] = [];
  private frames?: ReturnType<typeof setInterval>;
  /** Resolves once every action asked for in this session has finished. */
  settled() { return Promise.allSettled(this.calls); }

  constructor(private on: Events, private practice?: Practice) {}

  /** Call directly from a button press: iPad only allows audio that starts from a tap. */
  async start(volume: number) {
    this.on.state('connecting');
    try {
      this.ctx = new AudioContext();
      this.ctx.resume();
      this.gain = this.ctx.createGain(); this.gain.gain.value = volume; this.gain.connect(this.ctx.destination);
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use the microphone.');
      this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } })
        .catch((e) => { throw new Error(e.name === 'NotAllowedError' ? 'Microphone permission was refused. Allow it in your browser or iPad settings, then try again.' : `Microphone unavailable (${e.name}).`); });
      if (this.ended) return this.release();
      await this.ctx.audioWorklet.addModule('/mic-worklet.js');
      const min = -new Date().getTimezoneOffset();
      const offset = `${min < 0 ? '-' : '+'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}:${String(Math.abs(min) % 60).padStart(2, '0')}`;
      const res = await fetch('/api/voice-token', { method: 'POST', headers: await this.on.authorise(), body: JSON.stringify({ offset, practice: this.practice }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Server error ${res.status}`);
      if (this.ended) return this.release();
      this.connect(body.token, body.model);
    } catch (e) { this.fail((e as Error).message); }
  }

  private connect(token: string, model: string) {
    const ws = (this.ws = new WebSocket(`${URL_BASE}?access_token=${encodeURIComponent(token)}`));
    ws.binaryType = 'arraybuffer';
    const timeout = setTimeout(() => { if (!this.ready) this.fail('Gemini did not answer. Check your connection and try again.'); }, 15000);
    ws.onopen = () => this.send({ setup: { model } });
    ws.onmessage = (e) => {
      try { this.receive(JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data))); }
      catch { this.fail('An unreadable reply arrived from Gemini.'); }
    };
    ws.onclose = (e) => { clearTimeout(timeout); if (!this.ended) this.fail(`Voice connection closed (${e.code}${e.reason ? `: ${e.reason}` : ''}).`); };
  }

  private send(message: unknown) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message)); }

  private startMic() {
    const source = this.ctx!.createMediaStreamSource(this.mic!);
    const node = new AudioWorkletNode(this.ctx!, 'mic');
    node.port.onmessage = (e) => {
      if (this.mic?.getAudioTracks()[0]?.enabled) this.send({ realtimeInput: { audio: { data: encodePcm16(e.data, this.ctx!.sampleRate), mimeType: 'audio/pcm;rate=16000' } } });
    };
    source.connect(node);
    node.connect(this.ctx!.destination); // the worklet outputs silence; this keeps it running
  }

  private receive(m: any) {
    if (m.setupComplete) {
      this.ready = true; this.startMic(); this.on.state('listening');
      // The camera is sent at one picture a second, the most the model takes.
      if (this.on.frame) this.frames = setInterval(() => { const data = this.on.frame?.(); if (data) this.send({ realtimeInput: { video: { data, mimeType: 'image/jpeg' } } }); }, 1000);
      if (this.practice && this.practice.mode !== 'hud') this.send({ realtimeInput: { text: 'Please begin.' } }); // the judge or examiner speaks first
      return;
    }
    const c = m.serverContent;
    if (c) {
      if (c.interrupted) { this.flush(); this.silenced = false; this.close(); this.on.state('listening'); }
      if (c.inputTranscription?.text) { this.silenced = false; this.add('user', c.inputTranscription.text); }
      if (c.outputTranscription?.text && !this.silenced) this.add('assistant', c.outputTranscription.text);
      for (const part of c.modelTurn?.parts ?? []) {
        if (part.inlineData?.data && !this.silenced) this.play(part.inlineData.data, Number(/rate=(\d+)/.exec(part.inlineData.mimeType)?.[1]) || 24000);
      }
      if (c.turnComplete || c.interactionStatus === 'IDLE') {
        this.silenced = false; this.close();
        if (!this.playing.size) this.on.state('listening');
        if (this.yielding) this.closeSoon();
      }
    }
    if (m.toolCall) for (const call of m.toolCall.functionCalls ?? []) this.calls.push(this.runTool(call));
    for (const id of m.toolCallCancellation?.ids ?? []) this.cancelled.add(id);
    if (m.goAway) this.on.error('Gemini is about to end this session. Press Start again after it closes.');
  }

  private async runTool(call: { id: string; name: string; args?: object }) {
    if (call.name === 'draw_board') { // drawn here; nothing is saved or sent to the server
      this.on.board?.(call.args);
      this.send({ toolResponse: { functionResponses: [{ id: call.id, name: call.name, response: { shown: true } }] } });
      return;
    }
    if (call.name === 'open_page') {
      this.send({ toolResponse: { functionResponses: [{ id: call.id, name: call.name, response: { opened: true } }] } });
      this.on.open?.(String((call.args as { page?: string })?.page ?? ''));
      return;
    }
    this.on.state('thinking');
    let response: unknown = { error: 'The action could not be completed.' };
    try {
      const res = await fetch('/api/tool', { method: 'POST', headers: await this.on.authorise(), body: JSON.stringify({ name: call.name, args: call.args, offset: -new Date().getTimezoneOffset() }) });
      const body = await res.json();
      if (res.ok) {
        response = body.response;
        for (const a of body.actions) { this.close(); this.add('assistant', `✓ ${a}`); this.close(); }
        if (body.actions.length) this.on.changed();
        if (body.client?.answer) { this.close(); this.add('assistant', body.client.answer); this.close(); }
        if (body.client) this.on.client(body.client);
        if (body.client?.music) this.yieldToMusic();
      }
    } catch { /* the model is told it failed */ }
    if (!this.cancelled.has(call.id)) this.send({ toolResponse: { functionResponses: [{ id: call.id, name: call.name, response }] } });
  }

  private play(data: string, rate: number) {
    const samples = decodePcm16(data);
    if (!samples.length || !this.ctx) return;
    const buffer = this.ctx.createBuffer(1, samples.length, rate);
    buffer.getChannelData(0).set(samples);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer; source.connect(this.gain!);
    this.nextAt = Math.max(this.nextAt, this.ctx.currentTime + 0.05);
    source.start(this.nextAt); this.nextAt += buffer.duration;
    clearTimeout(this.closing); // more of the reply is still arriving
    this.playing.add(source); this.on.state('speaking');
    source.onended = () => { this.playing.delete(source); if (!this.playing.size && !this.ended) { this.on.state('listening'); if (this.yielding) this.closeSoon(); } };
  }
  private yieldToMusic() {
    if (this.ended) return;
    this.yielding = true; this.setMuted(true);
    clearTimeout(this.fallback); this.fallback = setTimeout(() => this.finishYield(), 12000);
  }
  private closeSoon() { clearTimeout(this.closing); this.closing = setTimeout(() => { if (!this.playing.size) this.finishYield(); }, 1500); }
  private finishYield() { if (this.ended) return; this.on.yielded(); this.stop(); }
  private flush() { for (const s of this.playing) { s.onended = null; s.stop(); } this.playing.clear(); this.nextAt = 0; }

  private add(role: Line['role'], text: string) {
    const last = this.lines.at(-1);
    if (last?.open && last.role === role) this.lines = [...this.lines.slice(0, -1), { ...last, content: last.content + text }];
    else this.lines = [...this.lines, { role, content: text.trimStart(), open: true }];
    this.on.lines(this.lines);
  }
  private close() { this.lines = this.lines.map((l) => ({ ...l, open: false })); }

  stopSpeaking() { this.silenced = true; this.flush(); this.close(); this.on.state('listening'); }
  setMuted(muted: boolean) {
    this.mic?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    if (muted) this.send({ realtimeInput: { audioStreamEnd: true } });
  }
  setVolume(v: number) { if (this.gain) this.gain.gain.value = v; }
  sendText(text: string) { this.silenced = false; this.flush(); this.close(); this.add('user', text); this.close(); this.send({ realtimeInput: { text } }); this.on.state('thinking'); }

  private fail(message: string) { if (this.ended) return; this.on.error(message); this.stop(); }
  private release() { this.mic?.getTracks().forEach((t) => t.stop()); if (this.ctx && this.ctx.state !== 'closed') this.ctx.close(); }
  stop() {
    if (this.ended) return;
    this.ended = true; clearInterval(this.frames); clearTimeout(this.closing); clearTimeout(this.fallback); this.flush(); this.ws?.close(); this.release(); this.on.state('idle');
  }
}
