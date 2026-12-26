(() => {
  'use strict';

  // ISO/IEC 18004 QR Code Generator (Byte mode, UTF-8, ECC Level L, Versions 1–10)
  // Zero dependencies. Produces crisp vector SVG suitable for screen & print scanning.

  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i += 1) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(ecCount) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < ecCount; i += 1) {
      const next = new Uint8Array(poly.length + 1);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j += 1) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i += 1) {
      const factor = data[i] ^ rem[0];
      rem.copyWithin(0, 1);
      rem[ecCount - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j += 1) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  // [version, dataCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, alignCenters]
  const VERSIONS_L = [
    null,
    [1, 19, 7, 1, 19, 0, 0, []],
    [2, 34, 10, 1, 34, 0, 0, [6, 18]],
    [3, 55, 15, 1, 55, 0, 0, [6, 22]],
    [4, 80, 20, 1, 80, 0, 0, [6, 26]],
    [5, 108, 26, 1, 108, 0, 0, [6, 30]],
    [6, 136, 18, 2, 68, 0, 0, [6, 34]],
    [7, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
    [8, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
    [9, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
    [10, 274, 18, 2, 68, 2, 69, [6, 28, 50]],
    [11, 324, 20, 4, 81, 0, 0, [6, 30, 54]],
    [12, 370, 24, 2, 92, 2, 93, [6, 32, 58]],
    [13, 428, 26, 4, 107, 0, 0, [6, 34, 62]],
    [14, 461, 30, 3, 115, 1, 116, [6, 26, 46, 66]],
  ];

  // 15-bit BCH format info for ECC-L (01) and masks 0..7, pre-XORed with 0x5412
  function computeFormatBits(mask) {
    const data = (0b01 << 3) | (mask & 7); // ECC-L = 01
    let bits = data << 10;
    const gen = 0b10100110111;
    for (let i = 14; i >= 10; i -= 1) {
      if ((bits >>> i) & 1) {
        bits ^= gen << (i - 10);
      }
    }
    return ((data << 10) | bits) ^ 0x5412;
  }

  // 18-bit Golay version info for versions >= 7
  function computeVersionBits(version) {
    let bits = version << 12;
    const gen = 0b1111100100101;
    for (let i = 17; i >= 12; i -= 1) {
      if ((bits >>> i) & 1) {
        bits ^= gen << (i - 12);
      }
    }
    return (version << 12) | bits;
  }

  function pickVersion(byteLen) {
    for (let v = 1; v < VERSIONS_L.length; v += 1) {
      const dataCw = VERSIONS_L[v][1];
      const countBits = v <= 9 ? 8 : 16;
      const maxBytes = Math.floor((dataCw * 8 - 4 - countBits) / 8);
      if (byteLen <= maxBytes) return VERSIONS_L[v];
    }
    throw new Error('QR payload too large (max 458 UTF-8 bytes).');
  }

  function encodeDataCodewords(bytes, spec) {
    const [version, dataCw] = spec;
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i -= 1) {
        bits.push((val >>> i) & 1);
      }
    };

    // Byte mode indicator: 0100
    pushBits(0b0100, 4);
    // Character count indicator: 8 bits (V1–V9) or 16 bits (V10+)
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i += 1) {
      pushBits(bytes[i], 8);
    }

    const totalBits = dataCw * 8;
    const termLen = Math.min(4, totalBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    const out = new Uint8Array(dataCw);
    let idx = 0;
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j += 1) {
        b = (b << 1) | bits[i + j];
      }
      out[idx] = b;
      idx += 1;
    }

    const padBytes = [0xec, 0x11];
    let p = 0;
    while (idx < dataCw) {
      out[idx] = padBytes[p & 1];
      idx += 1;
      p += 1;
    }
    return out;
  }

  function buildInterleavedCodewords(dataBytes, spec) {
    const [, , ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] = spec;
    const blocks = [];
    const ecs = [];
    let offset = 0;
    for (let i = 0; i < g1Blocks; i += 1) {
      const slice = dataBytes.subarray(offset, offset + g1Data);
      offset += g1Data;
      blocks.push(slice);
      ecs.push(rsComputeRemainder(slice, ecPerBlock));
    }
    for (let i = 0; i < g2Blocks; i += 1) {
      const slice = dataBytes.subarray(offset, offset + g2Data);
      offset += g2Data;
      blocks.push(slice);
      ecs.push(rsComputeRemainder(slice, ecPerBlock));
    }

    const maxDataLen = Math.max(g1Data, g2Data);
    const totalLen = dataBytes.length + (g1Blocks + g2Blocks) * ecPerBlock;
    const out = new Uint8Array(totalLen);
    let pos = 0;

    for (let i = 0; i < maxDataLen; i += 1) {
      for (let b = 0; b < blocks.length; b += 1) {
        if (i < blocks[b].length) {
          out[pos] = blocks[b][i];
          pos += 1;
        }
      }
    }
    for (let i = 0; i < ecPerBlock; i += 1) {
      for (let b = 0; b < ecs.length; b += 1) {
        out[pos] = ecs[b][i];
        pos += 1;
      }
    }
    return out;
  }

  function makeGrid(size) {
    return Array.from({ length: size }, () => new Uint8Array(size));
  }

  function setModule(modules, isFunc, r, c, dark) {
    if (r < 0 || c < 0 || r >= modules.length || c >= modules.length) return;
    modules[r][c] = dark ? 1 : 0;
    isFunc[r][c] = 1;
  }

  function placeFinder(modules, isFunc, top, left) {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= modules.length || c >= modules.length) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        let dark = false;
        if (inOuter) {
          const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          dark = border || center;
        }
        setModule(modules, isFunc, r, c, dark);
      }
    }
  }

  function placeAlignment(modules, isFunc, centerR, centerC) {
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        const dist = Math.max(Math.abs(dr), Math.abs(dc));
        setModule(modules, isFunc, centerR + dr, centerC + dc, dist !== 1);
      }
    }
  }

  function reserveFunctionPatterns(size, spec) {
    const [version, , , , , , , align] = spec;
    const modules = makeGrid(size);
    const isFunc = makeGrid(size);

    placeFinder(modules, isFunc, 0, 0);
    placeFinder(modules, isFunc, 0, size - 7);
    placeFinder(modules, isFunc, size - 7, 0);

    // Alignment patterns
    for (let i = 0; i < align.length; i += 1) {
      for (let j = 0; j < align.length; j += 1) {
        const r = align[i];
        const c = align[j];
        if (isFunc[r][c]) continue;
        placeAlignment(modules, isFunc, r, c);
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i += 1) {
      if (!isFunc[6][i]) setModule(modules, isFunc, 6, i, i % 2 === 0);
      if (!isFunc[i][6]) setModule(modules, isFunc, i, 6, i % 2 === 0);
    }

    // Dark module
    setModule(modules, isFunc, size - 8, 8, true);

    // Reserve format info modules
    for (let i = 0; i < 9; i += 1) {
      if (!isFunc[8][i]) setModule(modules, isFunc, 8, i, false);
      if (!isFunc[i][8]) setModule(modules, isFunc, i, 8, false);
    }
    for (let i = 0; i < 8; i += 1) {
      if (!isFunc[8][size - 1 - i]) setModule(modules, isFunc, 8, size - 1 - i, false);
      if (!isFunc[size - 1 - i][8]) setModule(modules, isFunc, size - 1 - i, 8, false);
    }

    // Version info for V7+
    if (version >= 7) {
      const vBits = computeVersionBits(version);
      for (let i = 0; i < 18; i += 1) {
        const dark = ((vBits >>> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setModule(modules, isFunc, b, a, dark);
        setModule(modules, isFunc, a, b, dark);
      }
    }

    return { modules, isFunc };
  }

  function applyFormatBits(modules, mask) {
    const size = modules.length;
    const fBits = computeFormatBits(mask);

    // First copy (top-left)
    for (let i = 0; i <= 5; i += 1) {
      modules[8][i] = (fBits >>> (14 - i)) & 1;
    }
    modules[8][7] = (fBits >>> 8) & 1;
    modules[8][8] = (fBits >>> 7) & 1;
    modules[7][8] = (fBits >>> 6) & 1;
    for (let i = 0; i <= 5; i += 1) {
      modules[5 - i][8] = (fBits >>> (5 - i)) & 1;
    }

    // Second copy (bottom-left & top-right)
    for (let i = 0; i <= 6; i += 1) {
      modules[size - 1 - i][8] = (fBits >>> (14 - i)) & 1;
    }
    for (let i = 7; i <= 14; i += 1) {
      modules[8][size - 15 + i] = (fBits >>> (14 - i)) & 1;
    }
  }

  function placeDataBits(modules, isFunc, codewords) {
    const size = modules.length;
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let upward = true;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // skip vertical timing pattern column
      for (let vert = 0; vert < size; vert += 1) {
        const r = upward ? size - 1 - vert : vert;
        for (let j = 0; j < 2; j += 1) {
          const c = right - j;
          if (!isFunc[r][c]) {
            let dark = 0;
            if (bitIdx < totalBits) {
              dark = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx += 1;
            }
            modules[r][c] = dark;
          }
        }
      }
      upward = !upward;
    }
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function computePenalty(modules) {
    const size = modules.length;
    let penalty = 0;

    // Rule 1: 5+ consecutive same-color modules in rows/cols
    for (let r = 0; r < size; r += 1) {
      let runLen = 1;
      let prev = modules[r][0];
      for (let c = 1; c < size; c += 1) {
        const cur = modules[r][c];
        if (cur === prev) {
          runLen += 1;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          prev = cur;
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    for (let c = 0; c < size; c += 1) {
      let runLen = 1;
      let prev = modules[0][c];
      for (let r = 1; r < size; r += 1) {
        const cur = modules[r][c];
        if (cur === prev) {
          runLen += 1;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          prev = cur;
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    // Rule 2: 2x2 blocks of same color
    for (let r = 0; r < size - 1; r += 1) {
      for (let c = 0; c < size - 1; c += 1) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }

    // Rule 3: finder-like 1:1:3:1:1 patterns
    const checkPattern = (getVal) => {
      for (let i = 0; i <= size - 11; i += 1) {
        const p1 =
          getVal(i) === 1 &&
          getVal(i + 1) === 0 &&
          getVal(i + 2) === 1 &&
          getVal(i + 3) === 1 &&
          getVal(i + 4) === 1 &&
          getVal(i + 5) === 0 &&
          getVal(i + 6) === 1 &&
          getVal(i + 7) === 0 &&
          getVal(i + 8) === 0 &&
          getVal(i + 9) === 0 &&
          getVal(i + 10) === 0;
        const p2 =
          getVal(i) === 0 &&
          getVal(i + 1) === 0 &&
          getVal(i + 2) === 0 &&
          getVal(i + 3) === 0 &&
          getVal(i + 4) === 1 &&
          getVal(i + 5) === 0 &&
          getVal(i + 6) === 1 &&
          getVal(i + 7) === 1 &&
          getVal(i + 8) === 1 &&
          getVal(i + 9) === 0 &&
          getVal(i + 10) === 1;
        if (p1 || p2) penalty += 40;
      }
    };
    for (let r = 0; r < size; r += 1) checkPattern((c) => modules[r][c]);
    for (let c = 0; c < size; c += 1) checkPattern((r) => modules[r][c]);

    // Rule 4: dark module balance
    let darkCount = 0;
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) darkCount += modules[r][c];
    }
    const pct = (darkCount * 100) / (size * size);
    const k = Math.floor(Math.abs(pct - 50) / 5);
    penalty += k * 10;

    return penalty;
  }

  function encodeMatrix(text) {
    const bytes = new TextEncoder().encode(String(text || ''));
    const spec = pickVersion(bytes.length);
    const version = spec[0];
    const size = 17 + version * 4;
    const dataCodewords = encodeDataCodewords(bytes, spec);
    const allCodewords = buildInterleavedCodewords(dataCodewords, spec);

    const { modules: base, isFunc } = reserveFunctionPatterns(size, spec);
    placeDataBits(base, isFunc, allCodewords);

    let bestMask = 0;
    let bestScore = Infinity;
    let bestModules = null;

    for (let m = 0; m < 8; m += 1) {
      const candidate = base.map((row) => new Uint8Array(row));
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          if (!isFunc[r][c] && maskBit(m, r, c)) {
            candidate[r][c] ^= 1;
          }
        }
      }
      applyFormatBits(candidate, m);
      const score = computePenalty(candidate);
      if (score < bestScore) {
        bestScore = score;
        bestMask = m;
        bestModules = candidate;
      }
    }

    return {
      version,
      size,
      mask: bestMask,
      modules: bestModules,
    };
  }

  function toSvg(text, { size = 192, margin = 4, darkColor = '#000000', lightColor = '#ffffff' } = {}) {
    const matrix = encodeMatrix(text);
    const dim = matrix.size + margin * 2;
    const parts = [];
    for (let r = 0; r < matrix.size; r += 1) {
      for (let c = 0; c < matrix.size; c += 1) {
        if (matrix.modules[r][c]) {
          parts.push(`M${c + margin},${r + margin}h1v1h-1z`);
        }
      }
    }
    const px = Number(size) || 192;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${px}" height="${px}" ` +
      `shape-rendering="crispEdges" role="img" aria-label="QR Code">` +
      `<rect width="${dim}" height="${dim}" fill="${lightColor}"/>` +
      `<path d="${parts.join('')}" fill="${darkColor}"/>` +
      `</svg>`
    );
  }

  window.ThreadsQR = {
    encodeMatrix,
    toSvg,
  };
})();
