// A paused camera pan should translate the street and its rain by the same pixels.
export default async ({ page, ev, expect, shot, log }) => {
  await page.setViewportSize({ width: 1160, height: 840 });
  await page.goto(page.url() + '?practice=courier');
  await page.waitForFunction(() => window.__wetwire?.state === 'play');
  await ev(()=>window.__wetwire.setPause(true));
  await shot('docks');
  const metrics = await ev(async () => {
    const w = window.__wetwire, gl = document.querySelector('#gl');
    const canvas = document.createElement('canvas');
    const width = canvas.width = gl.width, height = canvas.height = gl.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    // Isolate direct light and precipitation from the screen-space passes.
    w.CFG.bloom = w.CFG.crt = w.CFG.refl = 0;
    function frame(distance, rain) {
      const delta = distance * Math.SQRT1_2;
      w.camT.set(154 + delta, 0, 198 + delta);
      w.CFG.rain = rain;
      w.renderFrame();
      ctx.drawImage(gl, 0, 0);
      return ctx.getImageData(0, 0, width, height).data;
    }
    const a = frame(0, 0), wetA = frame(0, 1);
    for (let i=0;i<5;i++) await new Promise(requestAnimationFrame);
    const still = frame(0, 1).every((v,i)=>v===wetA[i]);
    const b = frame(16, 0), wetB = frame(16, 1);
    const dy = Math.round(16 * Math.sin(Math.PI / 6) * w.pixelScale() * w.pixelsPerMetre());
    let samples = 0, error = 0, drops = 0, shifted = 0;
    for (let y = dy + 64; y < height - 64; y++) for (let x = 64; x < width - 64; x++) {
      const i = (y * width + x) * 4, j = i - dy * width * 4;
      error += Math.max(Math.abs(a[i]-b[j]), Math.abs(a[i+1]-b[j+1]), Math.abs(a[i+2]-b[j+2]));
      samples++;
      const rainA = wetA[i+2] - a[i+2], rainB = wetB[j+2] - b[j+2];
      if (Math.max(rainA, rainB) > 20) {
        drops++;
        if (Math.abs(rainA - rainB) > 20) shifted++;
      }
    }
    return { still, meanError: error/samples, drops, shifted };
  });
  log('Paused pan', JSON.stringify(metrics));
  expect(metrics.still, 'rain and splashes freeze on the same pixels during pause');
  expect(metrics.meanError < 0.5, 'street lighting stays anchored');
  expect(metrics.drops > 500 && metrics.shifted < metrics.drops * 0.02, 'rain stays over the same surfaces');
};
