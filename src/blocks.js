// Block IDs and their visual properties.
// Colors are [r, g, b] in 0..1. Each block has top/side/bottom tints so the
// classic Minecraft "grass green on top, dirt on sides" look emerges naturally.

export const BLOCKS = Object.freeze({
  AIR:    0,
  GRASS:  1,
  DIRT:   2,
  STONE:  3,
  SAND:   4,
  WOOD:   5,
  LEAVES: 6,
  PLANK:  7,
  BRICK:  8,
  GLASS:  9,
});

export const BLOCK_DEFS = {
  0: { name: 'Air',    solid: false, transparent: true },
  1: { name: 'Grass',  solid: true,  transparent: false,
       colors: { top: [0.36, 0.72, 0.30], side: [0.55, 0.42, 0.25], bottom: [0.45, 0.32, 0.20] } },
  2: { name: 'Dirt',   solid: true,  transparent: false,
       colors: { top: [0.50, 0.36, 0.22], side: [0.50, 0.36, 0.22], bottom: [0.50, 0.36, 0.22] } },
  3: { name: 'Stone',  solid: true,  transparent: false,
       colors: { top: [0.55, 0.55, 0.58], side: [0.55, 0.55, 0.58], bottom: [0.55, 0.55, 0.58] } },
  4: { name: 'Sand',   solid: true,  transparent: false,
       colors: { top: [0.93, 0.86, 0.60], side: [0.93, 0.86, 0.60], bottom: [0.90, 0.82, 0.56] } },
  5: { name: 'Wood',   solid: true,  transparent: false,
       colors: { top: [0.55, 0.40, 0.20], side: [0.36, 0.25, 0.13], bottom: [0.55, 0.40, 0.20] } },
  6: { name: 'Leaves', solid: true,  transparent: false,
       colors: { top: [0.22, 0.55, 0.22], side: [0.20, 0.50, 0.20], bottom: [0.16, 0.42, 0.16] } },
  7: { name: 'Plank',  solid: true,  transparent: false,
       colors: { top: [0.75, 0.58, 0.32], side: [0.70, 0.54, 0.30], bottom: [0.70, 0.54, 0.30] } },
  8: { name: 'Brick',  solid: true,  transparent: false,
       colors: { top: [0.70, 0.32, 0.25], side: [0.66, 0.28, 0.22], bottom: [0.62, 0.26, 0.20] } },
  9: { name: 'Glass',  solid: true,  transparent: true,
       colors: { top: [0.80, 0.92, 0.98], side: [0.80, 0.92, 0.98], bottom: [0.80, 0.92, 0.98] } },
};

export const isSolid       = id => !!BLOCK_DEFS[id]?.solid;
export const isTransparent = id => !!BLOCK_DEFS[id]?.transparent;
