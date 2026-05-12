// Hotbar + status HUD. Renders each slot as a CSS gradient using the block's
// top/side colors so the user can recognize blocks at a glance.
import { BLOCKS, BLOCK_DEFS } from './blocks.js';

const HOTBAR = [
  BLOCKS.GRASS,  BLOCKS.DIRT,   BLOCKS.STONE,
  BLOCKS.SAND,   BLOCKS.WOOD,   BLOCKS.LEAVES,
  BLOCKS.PLANK,  BLOCKS.BRICK,  BLOCKS.GLASS,
];

const rgb = ([r, g, b]) => `rgb(${(r*255)|0}, ${(g*255)|0}, ${(b*255)|0})`;

export class UI {
  constructor() {
    this.selected = 0;
    this.hotbarEl = document.getElementById('hotbar');
    this.statusEl = document.getElementById('status');
    this._buildHotbar();
    addEventListener('keydown', e => {
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= HOTBAR.length) {
        this.selected = n - 1;
        this._refresh();
      }
    });
  }

  currentBlock() { return HOTBAR[this.selected]; }

  scroll(dir) {
    this.selected = (this.selected + dir + HOTBAR.length) % HOTBAR.length;
    this._refresh();
  }

  _buildHotbar() {
    this.hotbarEl.innerHTML = '';
    for (let i = 0; i < HOTBAR.length; i++) {
      const def = BLOCK_DEFS[HOTBAR[i]];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = def.name;
      slot.style.background =
        `linear-gradient(135deg, ${rgb(def.colors.top)} 0%, ${rgb(def.colors.side)} 60%, ${rgb(def.colors.bottom)} 100%)`;
      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(i + 1);
      slot.appendChild(num);
      this.hotbarEl.appendChild(slot);
    }
    this._refresh();
  }

  _refresh() {
    [...this.hotbarEl.children].forEach((el, i) => {
      el.classList.toggle('selected', i === this.selected);
    });
  }

  updateStatus(player, fps) {
    const p = player.position;
    const blockName = BLOCK_DEFS[this.currentBlock()].name;
    this.statusEl.textContent =
      `xyz ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}  ` +
      `| ${player.flying ? 'flying' : (player.onGround ? 'ground' : 'falling')}  ` +
      `| holding ${blockName}  ` +
      `| ${fps} fps`;
  }
}
