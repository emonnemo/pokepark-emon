export interface PhotoModeRig {
  isActive: () => boolean;
  enter: () => void;
  exit: () => void;
  toggle: () => void;
  capturePostcard: () => void;
}

export interface PhotoModeCallbacks {
  onChange: (active: boolean) => void;
  renderBeforeCapture: () => void;
  onSnap?: () => void;
}

export function createPhotoMode(
  canvas: HTMLCanvasElement,
  hudRoot: HTMLElement,
  callbacks: PhotoModeCallbacks,
): PhotoModeRig {
  let active = false;
  let postcardFrame = true;

  // Create dedicated viewfinder overlay outside the normal HUD fade container
  const overlay = document.createElement('div');
  overlay.className = 'photo-overlay hidden';
  overlay.innerHTML = `
    <div class="photo-flash" id="photo-flash"></div>
    <div class="photo-corners" aria-hidden="true">
      <span class="corner tl"></span>
      <span class="corner tr"></span>
      <span class="corner bl"></span>
      <span class="corner br"></span>
    </div>
    <div class="photo-toast hidden" id="photo-toast">Postcard saved!</div>
    <div class="photo-bar">
      <button class="photo-btn primary" id="photo-snap">Snap Postcard</button>
      <button class="photo-btn active" id="photo-frame-toggle">Frame: On</button>
      <button class="photo-btn" id="photo-exit">Exit (Esc)</button>
    </div>
  `;
  document.getElementById('app')?.appendChild(overlay);

  const flashEl = overlay.querySelector<HTMLElement>('#photo-flash')!;
  const toastEl = overlay.querySelector<HTMLElement>('#photo-toast')!;
  const snapBtn = overlay.querySelector<HTMLButtonElement>('#photo-snap')!;
  const frameBtn = overlay.querySelector<HTMLButtonElement>('#photo-frame-toggle')!;
  const exitBtn = overlay.querySelector<HTMLButtonElement>('#photo-exit')!;

  let toastTimer: number | null = null;

  function showToast(message: string): void {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 2000);
  }

  function triggerFlash(): void {
    flashEl.classList.remove('flashing');
    // Force reflow so rapid snaps flash cleanly every time
    void flashEl.offsetWidth;
    flashEl.classList.add('flashing');
  }

  function composeAndDownload(): void {
    // Render one clean frame right before reading canvas pixels
    callbacks.renderBeforeCapture();
    callbacks.onSnap?.();
    triggerFlash();

    const stamp = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const filename = `pokemon-plush-park-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}.png`;

    let dataUrl: string;
    if (!postcardFrame) {
      dataUrl = canvas.toDataURL('image/png');
    } else {
      const srcW = canvas.width;
      const srcH = canvas.height;
      const border = Math.round(Math.min(srcW, srcH) * 0.045);
      const bottomBand = Math.round(border * 2.35);

      const out = document.createElement('canvas');
      out.width = srcW + border * 2;
      out.height = srcH + border + bottomBand;
      const ctx = out.getContext('2d')!;

      // Warm cozy postcard cream cardstock
      ctx.fillStyle = '#fffaf0';
      ctx.fillRect(0, 0, out.width, out.height);

      // Subtle inner shadow frame around the photo
      ctx.fillStyle = 'rgba(72, 58, 42, 0.14)';
      ctx.fillRect(border - 2, border - 2, srcW + 4, srcH + 4);
      ctx.drawImage(canvas, border, border, srcW, srcH);

      // Cozy caption & date stamp in the bottom postcard strip
      const textY = border + srcH + bottomBand * 0.56;
      const fontSize = Math.max(18, Math.round(bottomBand * 0.36));
      ctx.fillStyle = '#4a3d33';
      ctx.font = `800 ${fontSize}px "Nunito", "SF Pro Rounded", sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('Pokémon Plush Park', border + 4, textY);

      const dateStr = stamp.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      ctx.fillStyle = '#8b7b6c';
      ctx.font = `700 ${Math.round(fontSize * 0.72)}px "Nunito", "SF Pro Rounded", sans-serif`;
      ctx.textAlign = 'right';
      ctx.fillText(dateStr, out.width - border - 4, textY);

      dataUrl = out.toDataURL('image/png');
    }

    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    link.click();

    showToast(postcardFrame ? 'Postcard saved!' : 'Snapshot saved!');
  }

  function setActive(next: boolean): void {
    if (active === next) return;
    active = next;
    hudRoot.classList.toggle('photo-hidden', active);
    overlay.classList.toggle('hidden', !active);
    callbacks.onChange(active);
  }

  snapBtn.addEventListener('click', composeAndDownload);
  frameBtn.addEventListener('click', () => {
    postcardFrame = !postcardFrame;
    frameBtn.classList.toggle('active', postcardFrame);
    frameBtn.textContent = postcardFrame ? 'Frame: On' : 'Frame: Off';
  });
  exitBtn.addEventListener('click', () => setActive(false));

  return {
    isActive: () => active,
    enter: () => setActive(true),
    exit: () => setActive(false),
    toggle: () => setActive(!active),
    capturePostcard: composeAndDownload,
  };
}
