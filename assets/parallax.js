/* Home-page background parallax.
   The background is a window onto the banner image. Moving the pointer across the screen pans that window
   across the whole image: pointer at the far left shows the image's left end, far right shows its right end
   (same vertically). The image is scaled a little larger than the screen so there is always room to pan. */
(() => {
  const layer = document.querySelector(".parallax-bg");
  if (!layer) return;

  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduceMotion && reduceMotion.matches) return;

  const ZOOM = 1.18;      // how much larger than "cover" the image is drawn (more = more to pan across)
  const EDGE = 0.04;      // pointer within 4% of a screen edge already counts as "at the end"
  const EASE = 0.08;      // 0-1, lower = floatier

  // Pan position, 0 = left/top end of the image, 1 = right/bottom end. Start centred.
  let targetX = 0.5, targetY = 0.5, currentX = 0.5, currentY = 0.5;
  let frame = 0, imgW = 0, imgH = 0;

  const size = () => {
    if (!imgW || !imgH) return;                       // until the image loads, CSS "cover" is used
    const vw = window.innerWidth, vh = window.innerHeight;
    const scale = Math.max(vw / imgW, vh / imgH) * ZOOM;
    layer.style.backgroundSize = `${imgW * scale}px ${imgH * scale}px`;
  };

  const paint = () => {
    // background-position in % lines up that % of the image with that % of the screen,
    // so 0% shows the image's very first column and 100% its very last.
    layer.style.backgroundPosition = `${currentX * 100}% ${currentY * 100}%`;
  };

  const render = () => {
    currentX += (targetX - currentX) * EASE;
    currentY += (targetY - currentY) * EASE;
    paint();
    if (Math.abs(targetX - currentX) > 0.0005 || Math.abs(targetY - currentY) > 0.0005) {
      frame = window.requestAnimationFrame(render);
    } else {
      currentX = targetX; currentY = targetY; paint();
      frame = 0;
    }
  };

  const spread = (f) => Math.min(1, Math.max(0, (f - EDGE) / (1 - 2 * EDGE)));

  const move = (event) => {
    targetX = spread(event.clientX / window.innerWidth);
    targetY = spread(event.clientY / window.innerHeight);
    if (!frame) frame = window.requestAnimationFrame(render);
  };

  const reset = () => {
    targetX = 0.5; targetY = 0.5;
    if (!frame) frame = window.requestAnimationFrame(render);
  };

  // Read the image's real dimensions (the URL comes from the CSS so it stays in one place).
  const match = /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(layer).backgroundImage || "");
  if (match) {
    const probe = new Image();
    probe.onload = () => { imgW = probe.naturalWidth; imgH = probe.naturalHeight; size(); paint(); };
    probe.src = match[1];
  }

  window.addEventListener("resize", size);
  window.addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", reset);
  window.addEventListener("blur", reset);
})();
