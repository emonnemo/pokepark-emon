export interface SavedPostcard {
  id: string;
  dataUrl: string;
  createdAt: string;
}

export interface PostcardAlbumRig {
  saveFromCanvas: (sourceCanvas: HTMLCanvasElement) => void;
  open: () => void;
  close: () => void;
  getCount: () => number;
}

const STORAGE_KEY = 'plush-park-album-v1';
const MAX_POSTCARDS = 12;

export function createPostcardAlbum(onCountChange?: (count: number) => void): PostcardAlbumRig {
  let items: SavedPostcard[] = [];

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SavedPostcard[];
      if (Array.isArray(parsed)) items = parsed;
    }
  } catch {
    items = [];
  }

  function persist(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // If quota exceeded, trim oldest postcard and retry once
      if (items.length > 1) {
        items = items.slice(0, items.length - 1);
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        } catch {
          // Ignore if storage unavailable
        }
      }
    }
    onCountChange?.(items.length);
  }

  const modal = document.createElement('div');
  modal.className = 'album-modal hidden';
  modal.innerHTML = `
    <div class="album-backdrop" id="album-backdrop"></div>
    <div class="album-sheet" role="dialog" aria-label="Postcard Scrapbook">
      <div class="album-header">
        <div>
          <h2>📖 Park Postcard Scrapbook</h2>
          <p id="album-subtitle">Snap postcards in Photo Mode (P) to collect memories here</p>
        </div>
        <button class="close-btn" id="album-close" title="Close">✕</button>
      </div>
      <div class="album-grid" id="album-grid"></div>
    </div>
  `;
  document.getElementById('app')?.appendChild(modal);

  const gridEl = modal.querySelector<HTMLElement>('#album-grid')!;
  const subtitleEl = modal.querySelector<HTMLElement>('#album-subtitle')!;
  const closeBtn = modal.querySelector<HTMLButtonElement>('#album-close')!;
  const backdropEl = modal.querySelector<HTMLElement>('#album-backdrop')!;

  function renderGrid(): void {
    if (items.length === 0) {
      subtitleEl.textContent = 'No postcards yet — press P to enter Photo Mode and snap one!';
      gridEl.innerHTML = `<div class="album-empty">📷 Your saved park postcards will appear here like a Polaroid scrapbook!</div>`;
      return;
    }
    subtitleEl.textContent = `${items.length} saved postcard${items.length === 1 ? '' : 's'} (stored in your browser)`;
    gridEl.innerHTML = items
      .map(
        (item) => `
        <div class="album-card" data-id="${item.id}">
          <img src="${item.dataUrl}" alt="Pokémon Plush Park postcard" />
          <div class="album-card-footer">
            <span>${item.createdAt}</span>
            <div class="album-card-actions">
              <button class="album-mini-btn dl" data-action="download" data-id="${item.id}" title="Download">⬇</button>
              <button class="album-mini-btn del" data-action="delete" data-id="${item.id}" title="Delete">✕</button>
            </div>
          </div>
        </div>`,
      )
      .join('');
  }

  gridEl.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
    if (!btn) return;
    const id = btn.dataset.id;
    const action = btn.dataset.action;
    if (!id) return;

    if (action === 'delete') {
      items = items.filter((p) => p.id !== id);
      persist();
      renderGrid();
    } else if (action === 'download') {
      const found = items.find((p) => p.id === id);
      if (!found) return;
      const link = document.createElement('a');
      link.href = found.dataUrl;
      link.download = `plush-park-postcard-${found.id}.jpg`;
      link.click();
    }
  });

  const open = () => {
    renderGrid();
    modal.classList.remove('hidden');
  };

  const close = () => {
    modal.classList.add('hidden');
  };

  closeBtn.addEventListener('click', close);
  backdropEl.addEventListener('click', close);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      close();
    }
  });

  return {
    saveFromCanvas(sourceCanvas: HTMLCanvasElement) {
      // Scale down neatly to ~680px wide JPEG so 12 postcards fit comfortably in localStorage
      const maxW = 680;
      const ratio = Math.min(1, maxW / sourceCanvas.width);
      const out = document.createElement('canvas');
      out.width = Math.max(1, Math.round(sourceCanvas.width * ratio));
      out.height = Math.max(1, Math.round(sourceCanvas.height * ratio));
      const ctx = out.getContext('2d')!;
      ctx.drawImage(sourceCanvas, 0, 0, out.width, out.height);

      const dataUrl = out.toDataURL('image/jpeg', 0.84);
      const now = new Date();
      const createdAt = now.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      items.unshift({
        id: String(Date.now()),
        dataUrl,
        createdAt,
      });
      if (items.length > MAX_POSTCARDS) {
        items = items.slice(0, MAX_POSTCARDS);
      }
      persist();
    },
    open,
    close,
    getCount: () => items.length,
  };
}
