// Only a decoded signal may supply the amplitude display. Silent bins stay silent.
export function peaks(samples: Float32Array, count = 56) {
  const heights = Array<number>(count).fill(0);
  for (let i = 0; i < samples.length; i++) {
    const bin = Math.floor((i * count) / samples.length);
    heights[bin] = Math.max(heights[bin], Math.abs(samples[i]));
  }
  return heights;
}
