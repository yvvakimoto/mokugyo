// 事前描画する音（鐃鈸・法螺貝・数珠・錫杖・声）を別スレッドで描画する（メインスレッドの拍がもたつかないように）
import { renderBuffer } from './synth.js';

self.onmessage = (e) => {
  const { key, id, sr, velocity, seed, tune } = e.data;
  const [L, R] = renderBuffer(id, sr, velocity, seed, tune);
  self.postMessage({ key, L, R }, [L.buffer, R.buffer]);
};
