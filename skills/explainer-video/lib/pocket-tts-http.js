const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function writeTempFile(prefix, data) {
  const tmp = path.join(os.tmpdir(), `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2,8)}`);
  fs.writeFileSync(tmp, data, 'utf8');
  return tmp;
}

/**
 * POST to pocket-tts server /tts endpoint using curl and save streaming wav to outputPath.
 * opts: { url, voice_url, voice_wavPath }
 */
function synthesize(text, outputPath, opts = {}) {
  return new Promise((resolve, reject) => {
    const url = opts.url || process.env.POCKET_TTS_URL || 'http://localhost:8000';

    // write text to a temp file to avoid shell quoting issues
    const textFile = writeTempFile('pockettts-text', text);

    const args = ['-sS', '-f', '-X', 'POST', `${url.replace(/\/$/, '')}/tts`, '-F', `text=<${textFile}`];

    if (opts.voice_url) args.push('-F', `voice_url=${opts.voice_url}`);
    if (opts.voice_wavPath) args.push('-F', `voice_wav=@${opts.voice_wavPath}`);

    const downloadPath = /\.mp3$/i.test(outputPath)
      ? outputPath.replace(/\.mp3$/i, '') + '.pocket-http.wav'
      : outputPath;

    args.push('-o', downloadPath);

    const child = spawn('curl', args, { stdio: ['ignore', 'pipe', 'pipe'] });

    let stderr = '';
    child.stderr.on('data', c => stderr += c.toString());

    child.on('error', err => {
      try { fs.unlinkSync(textFile); } catch (_) {}
      if (err && err.code === 'ENOENT') return reject(new Error('curl not found on PATH'));
      reject(err);
    });

    child.on('close', code => {
      try { fs.unlinkSync(textFile); } catch (_) {}
      if (code === 0) {
        fs.access(downloadPath, fs.constants.R_OK, accessErr => {
          if (accessErr) {
            reject(new Error(`pocket-tts HTTP output not created: ${downloadPath}`));
            return;
          }
          if (downloadPath === outputPath) {
            resolve(outputPath);
            return;
          }
          const enc = spawnSync('ffmpeg', [
            '-y', '-i', downloadPath, '-c:a', 'libmp3lame', '-q:a', '4', outputPath,
          ], { stdio: 'pipe' });
          try { fs.unlinkSync(downloadPath); } catch (_) {}
          if (enc.status !== 0) reject(new Error('ffmpeg WAV to MP3 failed: ' + enc.stderr.toString()));
          else resolve(outputPath);
        });
        return;
      }
      return reject(new Error(`curl exited ${code}${stderr ? ': ' + stderr.trim() : ''}`));
    });
  });
}

module.exports = { synthesize };
