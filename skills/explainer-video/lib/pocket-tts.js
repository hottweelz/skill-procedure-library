const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const pocketHttp = require('./pocket-tts-http');

const PREDEFINED_VOICES = new Set([
  'alba', 'anna', 'azelma', 'bill_boerst', 'caro_davy', 'charles',
  'cosette', 'eponine', 'estelle', 'eve', 'fantine', 'george',
  'giovanni', 'jane', 'javert', 'jean', 'juergen', 'lola', 'marius',
  'mary', 'michael', 'paul', 'peter_yearsley', 'rafael',
  'stuart_bell', 'vera',
]);

function pocketCommand() {
  if (process.env.POCKET_TTS_BIN) return process.env.POCKET_TTS_BIN;

  const candidates = [
    path.join(process.cwd(), '.pocket-tts-venv', 'bin', 'pocket-tts'),
    path.join(process.cwd(), '.venv', 'bin', 'pocket-tts'),
    path.join(os.homedir(), '.local', 'bin', 'pocket-tts'),
    'pocket-tts',
  ];
  return candidates.find(candidate => {
    if (candidate === 'pocket-tts') return true;
    return fs.existsSync(candidate);
  });
}

function isAudioPath(value) {
  if (!value) return false;
  const expanded = String(value).replace(/^~(?=\/)/, os.homedir());
  return /\.(wav|mp3|m4a|flac|ogg|aac|webm)$/i.test(expanded) || fs.existsSync(expanded);
}

function resolveVoice(voice) {
  if (!voice) return {};
  const value = String(voice);
  const expanded = value.replace(/^~(?=\/)/, os.homedir());
  if (isAudioPath(value)) return { voiceWavPath: path.resolve(expanded) };
  if (/^(https?:\/\/|hf:\/\/)/.test(value) || PREDEFINED_VOICES.has(value)) return { voiceUrl: value };
  return { voiceUrl: value };
}

function prepareVoiceAudio(voicePath) {
  if (!voicePath || /\.wav$/i.test(voicePath)) return { path: voicePath, cleanup: null };
  const wavPath = path.join(os.tmpdir(), `pocket-voice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`);
  const r = spawnSync('ffmpeg', ['-y', '-i', voicePath, '-ac', '1', '-ar', '24000', wavPath], { stdio: 'pipe' });
  if (r.status !== 0) {
    throw new Error('ffmpeg voice sample conversion failed: ' + r.stderr.toString());
  }
  return {
    path: wavPath,
    cleanup: () => {
      try { fs.unlinkSync(wavPath); } catch (_) {}
    },
  };
}

function serverAvailable(url) {
  const r = spawnSync('curl', ['-fsS', `${url.replace(/\/$/, '')}/health`], { stdio: 'pipe' });
  return r.status === 0;
}

function runCliGenerate(text, outputPath, voice) {
  return new Promise((resolve, reject) => {
    const cmd = pocketCommand();
    const wavPath = outputPath.replace(/\.mp3$/i, '') + '.pocket.wav';
    const args = ['generate', '--text', text, '--output-path', wavPath, '--quiet'];
    const resolved = resolveVoice(voice);
    let preparedVoice = { cleanup: null };
    try {
      preparedVoice = prepareVoiceAudio(resolved.voiceWavPath);
    } catch (err) {
      reject(err);
      return;
    }
    if (preparedVoice.path) args.push('--voice', preparedVoice.path);
    else if (resolved.voiceUrl && fs.existsSync(resolved.voiceUrl)) args.push('--voice', resolved.voiceUrl);

    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', chunk => stderr += chunk.toString());
    child.on('error', err => {
      if (err && err.code === 'ENOENT') reject(new Error('pocket-tts CLI not found on PATH'));
      else reject(err);
    });
    child.on('close', code => {
      if (code !== 0) {
        if (preparedVoice.cleanup) preparedVoice.cleanup();
        reject(new Error(`pocket-tts generate exited ${code}${stderr ? ': ' + stderr.trim() : ''}`));
        return;
      }
      const enc = spawnSync('ffmpeg', [
        '-y', '-i', wavPath, '-c:a', 'libmp3lame', '-q:a', '4', outputPath,
      ], { stdio: 'pipe' });
      try { fs.unlinkSync(wavPath); } catch (_) {}
      if (preparedVoice.cleanup) preparedVoice.cleanup();
      if (enc.status !== 0) {
        reject(new Error('ffmpeg WAV to MP3 failed: ' + enc.stderr.toString()));
        return;
      }
      resolve(outputPath);
    });
  });
}

async function generateVoice({ text, voice = 'alba', outputPath }) {
  if (!text || !outputPath) throw new Error('Pocket TTS requires text and outputPath');

  const url = process.env.POCKET_TTS_URL || 'http://localhost:8000';
  const resolved = resolveVoice(voice);

  if (serverAvailable(url)) {
    const preparedVoice = prepareVoiceAudio(resolved.voiceWavPath);
    try {
      return await pocketHttp.synthesize(text, outputPath, {
        url,
        voice_url: resolved.voiceUrl,
        voice_wavPath: preparedVoice.path,
      });
    } finally {
      if (preparedVoice.cleanup) preparedVoice.cleanup();
    }
  }

  return runCliGenerate(text, outputPath, voice);
}

module.exports = { generateVoice, PREDEFINED_VOICES };
