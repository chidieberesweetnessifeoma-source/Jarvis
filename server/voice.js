import { TOOLS, runTool, systemPrompt, signedIn, loadMemory, cleanOffset } from './chat.js';

const MODEL = () => process.env.GEMINI_LIVE_MODEL || 'gemini-4-live';

/** Mints a single-use pass for one voice session. The real API key never leaves the server. */
export async function voiceToken(req, res) {
  try {
    const who = await signedIn(req, res);
    if (!who) return;
    const { memories } = await loadMemory(who.sb);
    const system = systemPrompt({ offset: cleanOffset(req.body?.offset), name: who.user.user_metadata?.display_name, memories })
      + '\nYou are speaking aloud in a live conversation. Keep replies short and natural.';
    const model = `models/${MODEL()}`;
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      // The whole session setup is locked into the token, so the browser cannot alter it.
      body: JSON.stringify({
        uses: 1,
        newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
        expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        bidiGenerateContentSetup: {
          model,
          generationConfig: { responseModalities: ['AUDIO'] },
          systemInstruction: { parts: [{ text: system }] },
          tools: [{ functionDeclarations: TOOLS.map((t) => ({ ...t, behavior: 'NON_BLOCKING' })) }],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok) {
      console.error('Voice token error', r.status, (await r.text()).slice(0, 500));
      return res.status(502).json({ error: r.status === 429 ? 'The free Gemini limit has been reached. Try again later.' : `Gemini refused to start voice (code ${r.status}).` });
    }
    res.set('cache-control', 'no-store').json({ token: (await r.json()).name, model });
  } catch (e) {
    console.error('Voice token failed:', e.message);
    res.status(500).json({ error: 'Could not start voice. Please try again.' });
  }
}

/** Runs one tool requested during a voice session, as the signed-in user. */
export async function tool(req, res) {
  try {
    const who = await signedIn(req, res);
    if (!who) return;
    const { name, args, offset } = req.body ?? {};
    const ctx = { actions: [], userId: who.user.id, memory: (await loadMemory(who.sb)).memory, offset: Math.max(-840, Math.min(840, Number(offset) || 0)) };
    const response = await runTool(who.sb, String(name), args ?? {}, ctx);
    res.json({ response, actions: ctx.actions, ...(ctx.spotifyDisplays?.length && { spotifyDisplays: ctx.spotifyDisplays }) });
  } catch (e) {
    console.error('Tool failed:', e.message);
    res.status(500).json({ error: 'The action failed.' });
  }
}
