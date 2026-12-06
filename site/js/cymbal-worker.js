// 鐃鈸の音を別スレッドで描画する（メインスレッドの拍がもたつかないように）
import { renderCymbal } from './synth.js';

self.onmessage = (e) => {
  const { key, sr, velocity, seed, tune } = e.data;
  const [L, R] = renderCymbal(sr, velocity, seed, tune);
  self.postMessage({ key, L, R }, [L.buffer, R.buffer]);
};
