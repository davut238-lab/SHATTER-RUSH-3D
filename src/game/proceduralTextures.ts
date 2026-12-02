import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export interface ProceduralTextureLibrary {
  skyDeck: PbrTextureSet;
  cyberDeck: PbrTextureSet;
  lavaDeck: PbrTextureSet;
  chromeSphere: PbrTextureSet;
  woodCrate: PbrTextureSet;
  barrel: PbrTextureSet;
  hazardMetal: PbrTextureSet;
  glassPanel: { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture };
  boostChevron: THREE.CanvasTexture;
  cyberBuilding: { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture };
  lavaFlow: { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture };
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureLibrary(maxAnisotropy: number): ProceduralTextureLibrary {
  const allTextures: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    allTextures.push(t);
    return t;
  };

  // 1. SKY BRIDGE DECK: Industrial Steel Grate & Bolted Plates
  const skyDeck = (() => {
    const size = 512;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cBump, ctxB] = makeCanvas(size, size);
    const [cRough, ctxR] = makeCanvas(size, size);

    // Base brushed steel
    ctxM.fillStyle = '#5a6675';
    ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#707070';
    ctxR.fillRect(0, 0, size, size);

    // Diamond-tread & industrial grate slots
    for (let y = 0; y < size; y += 32) {
      for (let x = 0; x < size; x += 32) {
        const isCenter = x >= 96 && x < size - 96;
        if (isCenter) {
          // Grate recess
          ctxM.fillStyle = '#333d4a';
          ctxM.fillRect(x + 4, y + 6, 24, 20);
          ctxM.strokeStyle = '#8896a8';
          ctxM.lineWidth = 2;
          ctxM.strokeRect(x + 4, y + 6, 24, 20);

          ctxB.fillStyle = '#252525';
          ctxB.fillRect(x + 4, y + 6, 24, 20);
          ctxB.strokeStyle = '#e8e8e8';
          ctxB.lineWidth = 2;
          ctxB.strokeRect(x + 4, y + 6, 24, 20);

          ctxR.fillStyle = '#b0b0b0';
          ctxR.fillRect(x + 4, y + 6, 24, 20);
        } else {
          // Side bolted steel plate
          ctxM.fillStyle = '#6f7d8f';
          ctxM.fillRect(x + 1, y + 1, 30, 30);
          ctxB.fillStyle = '#a8a8a8';
          ctxB.fillRect(x + 1, y + 1, 30, 30);
          ctxR.fillStyle = '#555555';
          ctxR.fillRect(x + 1, y + 1, 30, 30);
        }
      }
    }

    // Center racing lane guide lines
    ctxM.fillStyle = '#e0f2fe';
    ctxM.fillRect(size / 2 - 4, 0, 8, size);
    ctxM.fillStyle = '#06b6d4';
    ctxM.fillRect(88, 0, 8, size);
    ctxM.fillRect(size - 96, 0, 8, size);

    // Transverse expansion seams & rivets
    for (let y = 0; y < size; y += 128) {
      ctxM.fillStyle = '#262f3b';
      ctxM.fillRect(0, y, size, 6);
      ctxB.fillStyle = '#181818';
      ctxB.fillRect(0, y, size, 6);

      for (let rx = 20; rx < size; rx += 48) {
        ctxM.fillStyle = '#9aa8ba';
        ctxM.beginPath();
        ctxM.arc(rx, y + 16, 4, 0, Math.PI * 2);
        ctxM.fill();
        ctxB.fillStyle = '#ffffff';
        ctxB.beginPath();
        ctxB.arc(rx, y + 16, 4, 0, Math.PI * 2);
        ctxB.fill();
      }
    }

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy, 1, 4)),
      bumpMap: track(finalizeTexture(cBump, false, maxAnisotropy, 1, 4)),
      roughnessMap: track(finalizeTexture(cRough, false, maxAnisotropy, 1, 4)),
    };
  })();

  // 2. NEON CYBER CITY DECK: Carbon-Fiber + Wet Reflective Asphalt
  const cyberDeck = (() => {
    const size = 512;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cBump, ctxB] = makeCanvas(size, size);
    const [cRough, ctxR] = makeCanvas(size, size);
    const [cEmis, ctxE] = makeCanvas(size, size);

    ctxM.fillStyle = '#141926';
    ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#707070';
    ctxB.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#585858';
    ctxR.fillRect(0, 0, size, size);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);

    // Carbon-fiber diagonal micro-weave
    for (let y = 0; y < size; y += 16) {
      for (let x = 0; x < size; x += 16) {
        const alt = ((x + y) / 16) % 2 === 0;
        ctxM.fillStyle = alt ? '#1b2234' : '#111622';
        ctxM.fillRect(x, y, 16, 16);
        ctxB.fillStyle = alt ? '#959595' : '#555555';
        ctxB.fillRect(x, y, 14, 14);
      }
    }

    // Wet rain puddle glossy streaks (low roughness = very reflective)
    for (let i = 0; i < 42; i++) {
      const px = Math.random() * size;
      const py = Math.random() * size;
      const rw = 24 + Math.random() * 75;
      const rh = 48 + Math.random() * 140;
      const grad = ctxR.createRadialGradient(px, py, 2, px, py, Math.max(rw, rh));
      grad.addColorStop(0, '#0a0a0a');
      grad.addColorStop(0.65, '#1e1e1e');
      grad.addColorStop(1, 'rgba(90,90,90,0)');
      ctxR.fillStyle = grad;
      ctxR.beginPath();
      ctxR.ellipse(px, py, rw, rh, 0, 0, Math.PI * 2);
      ctxR.fill();
    }

    // Glowing cyan & magenta cyber circuit lane strips
    ctxM.fillStyle = '#06b6d4';
    ctxM.fillRect(28, 0, 10, size);
    ctxM.fillRect(size - 38, 0, 10, size);
    ctxE.fillStyle = '#06b6d4';
    ctxE.fillRect(28, 0, 10, size);
    ctxE.fillRect(size - 38, 0, 10, size);

    // Dashed magenta center telemetry track
    ctxM.fillStyle = '#ec4899';
    ctxE.fillStyle = '#ec4899';
    for (let y = 16; y < size; y += 96) {
      ctxM.fillRect(size / 2 - 5, y, 10, 56);
      ctxE.fillRect(size / 2 - 5, y, 10, 56);
    }

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy, 1, 4)),
      bumpMap: track(finalizeTexture(cBump, false, maxAnisotropy, 1, 4)),
      roughnessMap: track(finalizeTexture(cRough, false, maxAnisotropy, 1, 4)),
      emissiveMap: track(finalizeTexture(cEmis, true, maxAnisotropy, 1, 4)),
    };
  })();

  // 3. LAVA CANYON DECK: Cracked Dark Obsidian & Rusted Iron
  const lavaDeck = (() => {
    const size = 512;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cBump, ctxB] = makeCanvas(size, size);
    const [cRough, ctxR] = makeCanvas(size, size);
    const [cEmis, ctxE] = makeCanvas(size, size);

    ctxM.fillStyle = '#251e1e';
    ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#858585';
    ctxB.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#929292';
    ctxR.fillRect(0, 0, size, size);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);

    // Obsidian basalt plates & rusted iron edges
    ctxM.fillStyle = '#472a20';
    ctxM.fillRect(0, 0, 74, size);
    ctxM.fillRect(size - 74, 0, 74, size);

    // Surface mineral speckles
    for (let i = 0; i < 1200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const s = 2 + Math.random() * 6;
      const shade = 28 + Math.floor(Math.random() * 34);
      ctxM.fillStyle = `rgb(${shade + 10}, ${shade}, ${shade - 2})`;
      ctxM.fillRect(x, y, s, s);
      ctxB.fillStyle = `rgb(${shade * 2 + 50}, ${shade * 2 + 50}, ${shade * 2 + 50})`;
      ctxB.fillRect(x, y, s, s);
    }

    // Glowing magma fissures running through cracked obsidian
    ctxM.strokeStyle = '#ff6a00';
    ctxE.strokeStyle = '#ff5500';
    ctxB.strokeStyle = '#121212';
    for (let c = 0; c < 14; c++) {
      let cx = 80 + Math.random() * (size - 160);
      let cy = Math.random() * size;
      ctxM.lineWidth = 3;
      ctxE.lineWidth = 4;
      ctxB.lineWidth = 6;
      ctxM.beginPath();
      ctxE.beginPath();
      ctxB.beginPath();
      ctxM.moveTo(cx, cy);
      ctxE.moveTo(cx, cy);
      ctxB.moveTo(cx, cy);
      for (let step = 0; step < 6; step++) {
        cx += (Math.random() - 0.5) * 65;
        cy += (Math.random() - 0.5) * 85;
        ctxM.lineTo(cx, cy);
        ctxE.lineTo(cx, cy);
        ctxB.lineTo(cx, cy);
      }
      ctxM.stroke();
      ctxE.stroke();
      ctxB.stroke();
    }

    // Riveted iron rail bands
    ctxM.fillStyle = '#d97706';
    ctxE.fillStyle = '#f97316';
    ctxM.fillRect(70, 0, 6, size);
    ctxM.fillRect(size - 76, 0, 6, size);
    ctxE.fillRect(70, 0, 6, size);
    ctxE.fillRect(size - 76, 0, 6, size);

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy, 1, 4)),
      bumpMap: track(finalizeTexture(cBump, false, maxAnisotropy, 1, 4)),
      roughnessMap: track(finalizeTexture(cRough, false, maxAnisotropy, 1, 4)),
      emissiveMap: track(finalizeTexture(cEmis, true, maxAnisotropy, 1, 4)),
    };
  })();

  // 4. PLAYER CHROME RACING SPHERE: Mirror Steel with Machined Precision Seams
  const chromeSphere = (() => {
    const size = 512;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cBump, ctxB] = makeCanvas(size, size);
    const [cRough, ctxR] = makeCanvas(size, size);

    ctxM.fillStyle = '#e2e8f0';
    ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#909090';
    ctxB.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#181818';
    ctxR.fillRect(0, 0, size, size);

    // Subtle micro-brushed directional streaks
    for (let y = 0; y < size; y += 2) {
      const alpha = 0.04 + Math.random() * 0.05;
      ctxM.fillStyle = `rgba(255,255,255,${alpha})`;
      ctxM.fillRect(0, y, size, 1);
    }

    // Precision dark-titanium panel seams so rolling speed is vividly visible
    ctxM.fillStyle = '#334155';
    ctxM.fillRect(0, size / 2 - 14, size, 28);
    ctxB.fillStyle = '#202020';
    ctxB.fillRect(0, size / 2 - 14, size, 28);
    ctxR.fillStyle = '#707070';
    ctxR.fillRect(0, size / 2 - 14, size, 28);

    // Bright cyan glowing inlaid telemetry ticks along equator
    ctxM.fillStyle = '#22d3ee';
    for (let x = 0; x < size; x += 64) {
      ctxM.fillRect(x + 12, size / 2 - 4, 34, 8);
    }

    // Meridian seam lines
    for (let x = 0; x < size; x += 128) {
      ctxM.fillStyle = '#475569';
      ctxM.fillRect(x, 0, 5, size);
      ctxB.fillStyle = '#242424';
      ctxB.fillRect(x, 0, 5, size);
    }

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy, 1, 1)),
      bumpMap: track(finalizeTexture(cBump, false, maxAnisotropy, 1, 1)),
      roughnessMap: track(finalizeTexture(cRough, false, maxAnisotropy, 1, 1)),
    };
  })();

  // 5. WOODEN BARRICADE CRATE: Reinforced Planks & Stencil
  const woodCrate = (() => {
    const size = 256;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cBump, ctxB] = makeCanvas(size, size);
    const [cRough, ctxR] = makeCanvas(size, size);

    ctxM.fillStyle = '#9a6434';
    ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#c8c8c8';
    ctxR.fillRect(0, 0, size, size);

    // Horizontal wood grain planks
    for (let y = 0; y < size; y += 32) {
      const tone = 135 + Math.floor(Math.random() * 35);
      ctxM.fillStyle = `rgb(${tone}, ${Math.floor(tone * 0.63)}, ${Math.floor(tone * 0.34)})`;
      ctxM.fillRect(0, y, size, 30);
      ctxM.fillStyle = '#452811';
      ctxM.fillRect(0, y + 30, size, 2);
      ctxB.fillStyle = '#202020';
      ctxB.fillRect(0, y + 30, size, 2);

      // Grain streaks
      for (let g = 0; g < 18; g++) {
        ctxM.fillStyle = 'rgba(60,30,10,0.16)';
        ctxM.fillRect(0, y + Math.random() * 28, size, 1.5);
      }
    }

    // Diagonal structural brace
    ctxM.strokeStyle = '#6c421e';
    ctxM.lineWidth = 26;
    ctxM.beginPath();
    ctxM.moveTo(20, 20);
    ctxM.lineTo(size - 20, size - 20);
    ctxM.stroke();

    // Outer frame border
    ctxM.strokeStyle = '#5a3518';
    ctxM.lineWidth = 24;
    ctxM.strokeRect(12, 12, size - 24, size - 24);
    ctxB.strokeStyle = '#e0e0e0';
    ctxB.lineWidth = 24;
    ctxB.strokeRect(12, 12, size - 24, size - 24);

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy)),
      bumpMap: track(finalizeTexture(cBump, false, maxAnisotropy)),
      roughnessMap: track(finalizeTexture(cRough, false, maxAnisotropy)),
    };
  })();

  // 6. EXPLOSIVE BARREL: Crimson Painted Steel Drum with Hazard Stripes
  const barrel = (() => {
    const size = 256;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cBump, ctxB] = makeCanvas(size, size);
    const [cRough, ctxR] = makeCanvas(size, size);

    ctxM.fillStyle = '#c81e1e';
    ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#5c5c5c';
    ctxR.fillRect(0, 0, size, size);

    // Rolled horizontal stiffening ribs
    [76, 176].forEach((ry) => {
      ctxM.fillStyle = '#8f1212';
      ctxM.fillRect(0, ry - 6, size, 12);
      ctxB.fillStyle = '#f5f5f5';
      ctxB.fillRect(0, ry - 5, size, 10);
    });

    // Yellow/black caution center band
    ctxM.fillStyle = '#facc15';
    ctxM.fillRect(0, 104, size, 48);
    ctxM.fillStyle = '#18181b';
    for (let x = -64; x < size + 64; x += 40) {
      ctxM.beginPath();
      ctxM.moveTo(x, 104);
      ctxM.lineTo(x + 20, 104);
      ctxM.lineTo(x + 4, 152);
      ctxM.lineTo(x - 16, 152);
      ctxM.closePath();
      ctxM.fill();
    }

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy)),
      bumpMap: track(finalizeTexture(cBump, false, maxAnisotropy)),
      roughnessMap: track(finalizeTexture(cRough, false, maxAnisotropy)),
    };
  })();

  // 7. HAZARD METAL (Hammers & Moving Pillars)
  const hazardMetal = (() => {
    const size = 256;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cBump, ctxB] = makeCanvas(size, size);
    const [cRough, ctxR] = makeCanvas(size, size);

    ctxM.fillStyle = '#2d3542';
    ctxM.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, size, size);
    ctxR.fillStyle = '#4c4c4c';
    ctxR.fillRect(0, 0, size, size);

    // Industrial yellow/charcoal warning stripes
    ctxM.fillStyle = '#f59e0b';
    ctxM.fillRect(0, 0, size, 58);
    ctxM.fillStyle = '#14181f';
    for (let x = -64; x < size + 64; x += 48) {
      ctxM.beginPath();
      ctxM.moveTo(x, 0);
      ctxM.lineTo(x + 24, 0);
      ctxM.lineTo(x - 8, 58);
      ctxM.lineTo(x - 32, 58);
      ctxM.closePath();
      ctxM.fill();
    }

    // Scratched gunmetal body + rivets
    for (let i = 0; i < 60; i++) {
      ctxM.strokeStyle = 'rgba(220,235,255,0.12)';
      ctxM.beginPath();
      const sx = Math.random() * size;
      const sy = 64 + Math.random() * (size - 64);
      ctxM.moveTo(sx, sy);
      ctxM.lineTo(sx + 18 + Math.random() * 25, sy + (Math.random() - 0.5) * 10);
      ctxM.stroke();
    }
    for (let rx = 24; rx < size; rx += 48) {
      ctxB.fillStyle = '#ffffff';
      ctxB.beginPath();
      ctxB.arc(rx, 80, 5, 0, Math.PI * 2);
      ctxB.fill();
      ctxB.beginPath();
      ctxB.arc(rx, size - 24, 5, 0, Math.PI * 2);
      ctxB.fill();
    }

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy)),
      bumpMap: track(finalizeTexture(cBump, false, maxAnisotropy)),
      roughnessMap: track(finalizeTexture(cRough, false, maxAnisotropy)),
    };
  })();

  // 8. TEMPERED GLASS PANEL TEXTURE
  const glassPanel = (() => {
    const size = 256;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cRough, ctxR] = makeCanvas(size, size);

    const grad = ctxM.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#c8f5ff');
    grad.addColorStop(0.45, '#7dd3fc');
    grad.addColorStop(0.55, '#e0faff');
    grad.addColorStop(1, '#38bdf8');
    ctxM.fillStyle = grad;
    ctxM.fillRect(0, 0, size, size);

    // Subtle safety glass frost border & diagonal highlight bands
    ctxM.strokeStyle = 'rgba(255,255,255,0.85)';
    ctxM.lineWidth = 10;
    ctxM.strokeRect(5, 5, size - 10, size - 10);

    ctxM.fillStyle = 'rgba(255,255,255,0.28)';
    ctxM.beginPath();
    ctxM.moveTo(30, 0);
    ctxM.lineTo(86, 0);
    ctxM.lineTo(0, 86);
    ctxM.lineTo(0, 30);
    ctxM.closePath();
    ctxM.fill();

    ctxR.fillStyle = '#121212';
    ctxR.fillRect(0, 0, size, size);
    ctxR.strokeStyle = '#888888';
    ctxR.lineWidth = 12;
    ctxR.strokeRect(6, 6, size - 12, size - 12);

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy)),
      roughnessMap: track(finalizeTexture(cRough, false, maxAnisotropy)),
    };
  })();

  // 9. BOOST PAD CHEVRONS
  const boostChevron = (() => {
    const size = 256;
    const [cMap, ctx] = makeCanvas(size, size);
    ctx.fillStyle = '#061523';
    ctx.fillRect(0, 0, size, size);

    for (let y = 24; y < size; y += 84) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 22;
      ctx.lineCap = 'square';
      ctx.beginPath();
      ctx.moveTo(34, y + 48);
      ctx.lineTo(size / 2, y);
      ctx.lineTo(size - 34, y + 48);
      ctx.stroke();

      ctx.strokeStyle = '#e0faff';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(34, y + 48);
      ctx.lineTo(size / 2, y);
      ctx.lineTo(size - 34, y + 48);
      ctx.stroke();
    }

    return track(finalizeTexture(cMap, true, maxAnisotropy, 1, 2));
  })();

  // 10. CYBER CITY SKYSCRAPER WINDOWS
  const cyberBuilding = (() => {
    const size = 256;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cEmis, ctxE] = makeCanvas(size, size);

    ctxM.fillStyle = '#0c101d';
    ctxM.fillRect(0, 0, size, size);
    ctxE.fillStyle = '#000000';
    ctxE.fillRect(0, 0, size, size);

    const palette = ['#06b6d4', '#ec4899', '#38bdf8', '#fde047', '#a855f7'];
    for (let y = 10; y < size - 10; y += 16) {
      const litRow = Math.random() > 0.28;
      for (let x = 10; x < size - 10; x += 22) {
        if (litRow && Math.random() > 0.35) {
          const col = palette[Math.floor(Math.random() * palette.length)];
          ctxM.fillStyle = col;
          ctxM.fillRect(x, y, 14, 8);
          ctxE.fillStyle = col;
          ctxE.fillRect(x, y, 14, 8);
        } else {
          ctxM.fillStyle = '#182035';
          ctxM.fillRect(x, y, 14, 8);
        }
      }
    }

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy, 1, 3)),
      emissiveMap: track(finalizeTexture(cEmis, true, maxAnisotropy, 1, 3)),
    };
  })();

  // 11. MOLTEN LAVA RIVER
  const lavaFlow = (() => {
    const size = 512;
    const [cMap, ctxM] = makeCanvas(size, size);
    const [cEmis, ctxE] = makeCanvas(size, size);

    ctxM.fillStyle = '#240904';
    ctxM.fillRect(0, 0, size, size);
    ctxE.fillStyle = '#330800';
    ctxE.fillRect(0, 0, size, size);

    for (let i = 0; i < 65; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = 35 + Math.random() * 90;
      const g = ctxM.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, '#fef08a');
      g.addColorStop(0.35, '#f97316');
      g.addColorStop(0.7, '#b91c1c');
      g.addColorStop(1, 'rgba(36,9,4,0)');
      ctxM.fillStyle = g;
      ctxM.fillRect(0, 0, size, size);

      ctxE.fillStyle = g;
      ctxE.fillRect(0, 0, size, size);
    }

    // Dark floating basalt crust islands
    for (let i = 0; i < 45; i++) {
      ctxM.fillStyle = '#1c1210';
      ctxE.fillStyle = '#0a0200';
      const bx = Math.random() * size;
      const by = Math.random() * size;
      const rx = 12 + Math.random() * 34;
      const ry = 20 + Math.random() * 55;
      ctxM.beginPath();
      ctxM.ellipse(bx, by, rx, ry, Math.random() * Math.PI, 0, Math.PI * 2);
      ctxM.fill();
      ctxE.beginPath();
      ctxE.ellipse(bx, by, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
      ctxE.fill();
    }

    return {
      map: track(finalizeTexture(cMap, true, maxAnisotropy, 6, 18)),
      emissiveMap: track(finalizeTexture(cEmis, true, maxAnisotropy, 6, 18)),
    };
  })();

  // 12. SOFT RADIAL CONTACT SHADOW DISC
  const contactShadow = (() => {
    const size = 128;
    const [canvas, ctx] = makeCanvas(size, size);
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.36)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return track(tex);
  })();

  return {
    skyDeck,
    cyberDeck,
    lavaDeck,
    chromeSphere,
    woodCrate,
    barrel,
    hazardMetal,
    glassPanel,
    boostChevron,
    cyberBuilding,
    lavaFlow,
    contactShadow,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
