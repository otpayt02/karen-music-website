// Runs only on the selected local file. The two reconstructions are listening
// aids, not isolated instruments. Keep a sliding window, not a full spectrogram.
"use strict";

const N = 1024, hop = N / 4, bins = N / 2 + 1, radius = 4;
const cosine = Float64Array.from({length: N / 2}, (_, i) => Math.cos(2 * Math.PI * i / N));
const sine = Float64Array.from(cosine, (_, i) => Math.sin(2 * Math.PI * i / N));
const win = Float64Array.from({length: N}, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));

function fft(real, imag, inverse = false) {
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N / 2;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (j > i) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let half = 1; half < N; half *= 2) {
    for (let start = 0; start < N; start += half * 2) {
      for (let j = 0; j < half; j++) {
        const a = start + j, b = a + half, k = j * N / (half * 2);
        const c = cosine[k], s = sine[k] * (inverse ? 1 : -1);
        const x = real[b] * c - imag[b] * s, y = real[b] * s + imag[b] * c;
        real[b] = real[a] - x;
        imag[b] = imag[a] - y;
        real[a] += x;
        imag[a] += y;
      }
    }
  }
}

function frame(samples, start) {
  const real = new Float64Array(N), imag = new Float64Array(N), power = new Float64Array(bins);
  for (let i = 0; i < N; i++) real[i] = (samples[start + i] || 0) * win[i];
  fft(real, imag);
  for (let k = 0; k < bins; k++) power[k] = real[k] ** 2 + imag[k] ** 2;
  return {real, imag, power};
}

function separate(samples, rate, bar) {
  const harmonic = new Float32Array(samples.length);
  const history = [], time = new Float64Array(radius * 2 + 1), freq = time.slice();
  const bars = Array.from({length: Math.ceil(samples.length / bar)}, () => new Float64Array(12));
  for (let start = -N + hop - radius * hop; start < samples.length + radius * hop; start += hop) {
    history.push(frame(samples, start));
    if (history.length < time.length) continue;
    const {real, imag, power} = history[radius];
    const offset = start - radius * hop;
    const chroma = bars[Math.floor((offset + N / 2) / bar)];
    for (let k = 0; k < bins; k++) {
      // HPSS: time medians favor sustained bins, frequency medians favor attacks.
      for (let j = 0; j < time.length; j++) {
        time[j] = history[j].power[k];
        freq[j] = power[Math.max(0, Math.min(bins - 1, k + j - radius))];
      }
      const h = time.sort()[radius], p = freq.sort()[radius];
      const mask = h / (h + p + 1e-18);
      real[k] *= mask;
      imag[k] *= mask;
      if (k > 0 && k < bins - 1) {
        real[N - k] = real[k];
        imag[N - k] = -imag[k];
      }
      if (!chroma || k * rate / N < 65 || k * rate / N > 1050) continue;
      if (power[k] <= power[k - 1] || power[k] < power[k + 1]) continue;
      // Estimate the peak between bins using a parabola in log power.
      const a = Math.log(power[k - 1] + 1e-18), b = Math.log(power[k] + 1e-18);
      const c = Math.log(power[k + 1] + 1e-18);
      const peak = k + 0.5 * (a - c) / (a - 2 * b + c || 1);
      const midi = Math.round(69 + 12 * Math.log2(peak * rate / (440 * N)));
      chroma[midi % 12] += Math.sqrt(power[k]) * mask;
    }
    fft(real, imag, true);
    // Hann windows overlap four times. Their squared sum is 3/2.
    for (let i = Math.max(0, -offset); i < N && offset + i < samples.length; i++)
      harmonic[offset + i] += real[i] * win[i] / (N * 1.5);
    history.shift();
  }
  const symbols = bars.map(chord);
  for (let i = 0; i < samples.length; i++) samples[i] -= harmonic[i];
  return {symbols, harmonic, percussion: samples};
}

function chord(powers) {
  const notes = "C Db D Eb E F Gb G Ab A Bb B".split(" ");
  const total = powers.reduce((x, y) => x + y, 0);
  if (total < 0.05) return "";
  let best = 0, symbol = "";
  for (const [root, n] of notes.entries()) {
    for (const minor of [true, false]) {
      const third = powers[(root + (minor ? 3 : 4)) % 12];
      const fifth = powers[(root + 7) % 12];
      // Leave weak or ambiguous passages blank for the musician.
      if (Math.min(powers[root], third, fifth) < total * 0.035) continue;
      const score = powers[root] + 0.85 * third + 0.75 * fifth;
      if (score > best) {
        best = score;
        symbol = n + (minor ? "m" : "");
      }
    }
  }
  return symbol;
}

function wave(samples, rate) {
  const bytes = new ArrayBuffer(44 + samples.length * 2), v = new DataView(bytes);
  const tag = (offset, s) => [...s].forEach((c, i) => v.setUint8(offset + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  v.setUint32(4, bytes.byteLength - 8, true);
  tag(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, bytes.byteLength - 44, true);
  for (let i = 0; i < samples.length; i++)
    v.setInt16(44 + i * 2, Math.round(32767 * Math.min(1, Math.max(-1, samples[i]))), true);
  return new Blob([bytes], {type: "audio/wav"});
}

self.onmessage = ({data: {samples, rate, bpm, beats}}) => {
  const {symbols, harmonic, percussion} = separate(samples, rate, rate * beats * 60 / bpm);
  self.postMessage({symbols, stems: [wave(harmonic, rate), wave(percussion, rate)]});
};
