// Procedural sound: no audio files. Loops are synthesised into AudioBuffers once, machines get
// positional sources that fade with their state, and short cues are played through one gain node.
import * as THREE from 'three';

export const audio = { ctx: null as AudioContext | null, listener: null as THREE.AudioListener | null, master: 1, muted: false, ambient: null as THREE.Audio | null, outdoor: null as THREE.Audio | null };
const buffers: Record<string, AudioBuffer> = {};

function loop(ctx: AudioContext, sec: number, fn: (t: number, i: number, sr: number) => number) {
  const sr = ctx.sampleRate, n = Math.floor(sr * sec), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = fn(i / sr, i, sr);
  // seamless loop: short crossfade of the ends
  const f = Math.floor(sr * .05); for (let i = 0; i < f; i++) { const a = i / f; d[n - f + i] = d[n - f + i] * (1 - a) + d[i] * a; }
  return b;
}
function brown() { let last = 0; return () => { last = (last + .02 * (Math.random() * 2 - 1)) / 1.02; return last * 3.5; }; }
function build(ctx: AudioContext) {
  const bn = brown(), bn2 = brown();
  buffers.ambient = loop(ctx, 4, t => bn() * .5 + Math.sin(2 * Math.PI * 50 * t) * .05 + Math.sin(2 * Math.PI * 100 * t) * .03);
  buffers.outdoor = loop(ctx, 5, () => bn2() * .35);
  // lathe / mill spindle: tonal whine with harmonics and a little cutting noise
  buffers.spindle = loop(ctx, 2, t => { const w = 2 * Math.PI * 420 * t; return (Math.sin(w) * .25 + Math.sin(w * 2.01) * .12 + Math.sin(w * 3.03) * .05) + (Math.random() * 2 - 1) * .05 * (1 + Math.sin(2 * Math.PI * 3 * t)); });
  buffers.motor = loop(ctx, 2, t => Math.sin(2 * Math.PI * 120 * t) * .3 + Math.sin(2 * Math.PI * 240 * t) * .1 + (Math.random() * 2 - 1) * .03);
  // press / stamping: periodic thump
  buffers.press = loop(ctx, 1.6, t => { const k = t % .8; return Math.exp(-k * 30) * Math.sin(2 * Math.PI * 70 * k) * .9 + (k < .01 ? (Math.random() * 2 - 1) * .6 : 0); });
  // bench work: soft taps
  buffers.bench = loop(ctx, 2.4, t => { const k = t % .6; return Math.exp(-k * 60) * (Math.random() * 2 - 1) * .4; });
}
export function initAudio(camera: THREE.Camera) {
  if (audio.listener) { audio.listener.context.resume(); return; }
  audio.listener = new THREE.AudioListener(); camera.add(audio.listener);
  audio.ctx = audio.listener.context; build(audio.ctx);
  audio.ambient = new THREE.Audio(audio.listener); audio.ambient.setBuffer(buffers.ambient); audio.ambient.setLoop(true); audio.ambient.setVolume(0); audio.ambient.play();
  audio.outdoor = new THREE.Audio(audio.listener); audio.outdoor.setBuffer(buffers.outdoor); audio.outdoor.setLoop(true); audio.outdoor.setVolume(0); audio.outdoor.play();
  try { audio.muted = localStorage.getItem('fl01-mute') === '1'; } catch { /* storage may be blocked */ }
  setMaster(audio.muted ? 0 : 1);
}
export function setMaster(v: number) { audio.master = v; audio.listener?.setMasterVolume(v); }
export function toggleMute() { audio.muted = !audio.muted; setMaster(audio.muted ? 0 : 1); try { localStorage.setItem('fl01-mute', audio.muted ? '1' : '0'); } catch { /* ignore */ } return audio.muted; }

/** A looping machine sound attached to an object; call set(level) every frame (0 = silent). */
export class MachineSound {
  src: THREE.PositionalAudio | null = null; level = 0; target = 0;
  constructor(public kind: 'spindle' | 'motor' | 'press' | 'bench', public obj: THREE.Object3D, public vol = 1) {}
  ensure() {
    if (this.src || !audio.listener) return;
    const s = new THREE.PositionalAudio(audio.listener); s.setBuffer(buffers[this.kind]); s.setLoop(true);
    s.setRefDistance(2.5); s.setRolloffFactor(1.6); s.setMaxDistance(40); s.setVolume(0);
    s.setPlaybackRate(.95 + Math.random() * .1); this.obj.add(s); s.play(); this.src = s;
  }
  set(on: boolean, dt: number) {
    this.ensure(); if (!this.src) return;
    this.target = on ? this.vol : 0; this.level += (this.target - this.level) * Math.min(1, dt * 3);
    this.src.setVolume(this.level);
  }
}
/** short UI / event cues */
export function cue(kind: 'click' | 'ok' | 'bad' | 'alarm' | 'pick') {
  const ctx = audio.ctx; if (!ctx || audio.muted) return;
  const t = ctx.currentTime, g = ctx.createGain(); g.connect(ctx.destination);
  const tone = (f: number, at: number, len: number, type: OscillatorType = 'sine', v = .15) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const e = ctx.createGain();
    e.gain.setValueAtTime(0, t + at); e.gain.linearRampToValueAtTime(v, t + at + .01); e.gain.exponentialRampToValueAtTime(.0001, t + at + len);
    o.connect(e); e.connect(g); o.start(t + at); o.stop(t + at + len + .05);
  };
  if (kind === 'click') tone(1400, 0, .05, 'square', .04);
  if (kind === 'pick') tone(600, 0, .08, 'triangle', .1);
  if (kind === 'ok') { tone(880, 0, .12); tone(1320, .09, .18); }
  if (kind === 'bad') { tone(220, 0, .22, 'sawtooth', .08); tone(180, .12, .25, 'sawtooth', .08); }
  if (kind === 'alarm') for (let i = 0; i < 3; i++) tone(980, i * .22, .14, 'square', .07);
}
/** blend indoor room tone and outdoor air by where the listener is */
export function ambience(inside: boolean, dt: number) {
  if (!audio.ambient || !audio.outdoor) return;
  const a = audio.ambient.getVolume(), o = audio.outdoor.getVolume(), k = Math.min(1, dt * 1.5);
  audio.ambient.setVolume(a + ((inside ? .22 : .05) - a) * k);
  audio.outdoor.setVolume(o + ((inside ? .02 : .12) - o) * k);
}
