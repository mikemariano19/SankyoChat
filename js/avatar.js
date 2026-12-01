/* Sankyo Chat — Office pixel characters (12 × 18 pixels), drawn with code on a canvas: no image files.
 * A character is { body, skin, hair, hairColor, outfit, shirt, face, extra } (stored in the person's signed
 * profile as `office`). Unknown or missing values fall back to defaults, so an old or odd record still draws.
 * Front = facing the camera (top side of a desk block); back = the back of the head (bottom side). */
(function (root) {
  'use strict';
  const SC = root.SC;
  /** @namespace SC.avatar */
  const AV = {};

  AV.W = 12; AV.H = 18;

  AV.OPTIONS = {
    body: [['m', 'Male'], ['f', 'Female']],
    skin: ['#F8D5B8', '#EBB78A', '#D49A6A', '#B87A4B', '#8D5524', '#5C3A1E'],
    hair: [['short', 'Short'], ['side', 'Side part'], ['spiky', 'Spiky'], ['curly', 'Curly'], ['bob', 'Bob'], ['long', 'Long'],
      ['pony', 'Ponytail'], ['pigtails', 'Pigtails'], ['bun', 'Bun'], ['cap', 'Cap'], ['hijab', 'Hijab'], ['bald', 'Bald']],
    hairColor: [['#2B1B12', 'black'], ['#4A2E1A', 'dark brown'], ['#8B5A2B', 'brown'], ['#7C2D12', 'auburn'], ['#D4A04A', 'blond'],
      ['#E8D5A0', 'platinum'], ['#9CA3AF', 'grey'], ['#E5E7EB', 'white'], ['#B91C1C', 'red'], ['#F472B6', 'pink'], ['#7C3AED', 'purple'], ['#2563EB', 'blue']],
    outfit: [['tshirt', 'T-shirt'], ['polo', 'Polo'], ['blazer', 'Blazer'], ['blouse', 'Blouse'], ['hoodie', 'Hoodie'], ['vest', 'Vest'], ['dress', 'Dress']],
    shirt: [['#FFFFFF', 'white'], ['#93C5FD', 'sky'], ['#1E3A8A', 'navy'], ['#4F46E5', 'indigo'], ['#C4B5FD', 'lilac'], ['#0D9488', 'teal'],
      ['#16A34A', 'green'], ['#65A30D', 'lime'], ['#F59E0B', 'amber'], ['#DC2626', 'red'], ['#7F1D1D', 'maroon'], ['#EC4899', 'pink'], ['#6B7280', 'grey'], ['#111827', 'black']],
    face: [['none', 'None'], ['glasses', 'Glasses'], ['shades', 'Sunglasses'], ['beard', 'Beard'], ['mustache', 'Mustache'], ['blush', 'Blush'], ['freckles', 'Freckles']],
    extra: [['none', 'None'], ['tie', 'Tie'], ['headset', 'Headset'], ['lanyard', 'ID lanyard'], ['earrings', 'Earrings'], ['bow', 'Hair bow'], ['scarf', 'Scarf']],
  };
  const O = AV.OPTIONS;
  const keys = list => list.map(x => x[0]);
  AV.DEFAULT = { body: 'm', skin: 1, hair: 'short', hairColor: 0, outfit: 'tshirt', shirt: 3, face: 'none', extra: 'none' };

  /** A valid character from anything (missing or unknown values get defaults). */
  AV.normalize = function (o) {
    o = o && typeof o === 'object' ? o : {};
    const pick = (k, list) => (keys(list).includes(o[k]) ? o[k] : AV.DEFAULT[k]);
    const idx = (k, n) => (Number.isInteger(o[k]) && o[k] >= 0 && o[k] < n ? o[k] : AV.DEFAULT[k]);
    return {
      body: pick('body', O.body), skin: idx('skin', O.skin.length), hair: pick('hair', O.hair), hairColor: idx('hairColor', O.hairColor.length),
      outfit: pick('outfit', O.outfit), shirt: idx('shirt', O.shirt.length), face: pick('face', O.face), extra: pick('extra', O.extra),
    };
  };
  const rnd = n => Math.floor(Math.random() * n);
  AV.random = function () {
    const r = list => list[rnd(list.length)][0];
    const body = rnd(2) ? 'f' : 'm';
    return AV.normalize({
      body, skin: rnd(O.skin.length), hair: r(O.hair), hairColor: rnd(O.hairColor.length), outfit: r(O.outfit), shirt: rnd(O.shirt.length),
      face: rnd(3) ? 'none' : r(O.face), extra: rnd(2) ? 'none' : r(O.extra),
    });
  };
  /** A stand-in for people who haven't made a character yet: picked from their id, so it's stable on every PC. */
  AV.fromId = function (id) {
    let x = 0;
    for (const ch of String(id || '')) x = (x * 31 + ch.charCodeAt(0)) >>> 0;
    const take = n => { const v = x % n; x = Math.floor(x / n) + 7919; return v; };
    return AV.normalize({ body: take(2) ? 'f' : 'm', skin: take(6), hair: keys(O.hair)[take(9)], hairColor: take(5), outfit: keys(O.outfit)[take(6)], shirt: take(14), face: 'none', extra: 'none' });
  };
  /** "Short · indigo t-shirt · headset" */
  AV.describe = function (o) {
    o = AV.normalize(o);
    const lab = (list, k) => (list.find(x => x[0] === k) || ['', ''])[1];
    return [lab(O.hair, o.hair), `${O.shirt[o.shirt][1]} ${lab(O.outfit, o.outfit).toLowerCase()}`,
      o.face !== 'none' ? lab(O.face, o.face).toLowerCase() : '', o.extra !== 'none' ? lab(O.extra, o.extra).toLowerCase() : ''].filter(Boolean).join(' · ');
  };

  /* ---------- colours ---------- */
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const f = c => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
    return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(c => f(c).toString(16).padStart(2, '0')).join('');
  }
  const INK = '#1F2937', PANTS = '#334155', SHOE = '#1F2937';

  /**
   * Draw a character with its top-left at (x, y), each character pixel = `s` canvas pixels.
   * opts: { back: true } = seen from behind; { seated: true } = no legs (hidden by the desk or chair).
   */
  AV.draw = function (ctx, o, x, y, s = 1, opts = {}) {
    o = AV.normalize(o);
    const back = !!opts.back;
    const skin = O.skin[o.skin], skinD = shade(skin, -0.18);
    const hc = O.hairColor[o.hairColor][0], hcD = shade(hc, -0.25), hcL = shade(hc, 0.18);
    const sc = O.shirt[o.shirt][0], scD = shade(sc, -0.22), scL = shade(sc, 0.25);
    const fem = o.body === 'f';
    const p = (px, py, w = 1, h = 1, c) => { ctx.fillStyle = c; ctx.fillRect(x + px * s, y + py * s, w * s, h * s); };

    /* ---- legs ---- */
    if (!opts.seated) {
      if (o.outfit === 'dress') { p(3, 15, 6, 1, sc); p(4, 16, 1, 1, skin); p(7, 16, 1, 1, skin); }
      else { p(3, 15, 2, 2, PANTS); p(7, 15, 2, 2, PANTS); }
      p(3, 17, 2, 1, SHOE); p(7, 17, 2, 1, SHOE);
    }

    /* ---- long hair behind the body (front view) ---- */
    if (!back && o.hair === 'long') { p(2, 8, 1, 4, hc); p(9, 8, 1, 4, hc); }
    if (!back && o.hair === 'hijab') { p(2, 8, 8, 3, hc); }

    /* ---- torso & arms ---- */
    const sx = fem ? 3 : 2, sw = fem ? 6 : 8; // shoulders
    const sleeveFull = ['blazer', 'hoodie', 'vest'].includes(o.outfit);
    const sleeve = o.outfit === 'vest' ? '#F9FAFB' : sc;
    // body
    p(sx, 9, sw, 1, sc);
    p(3, 10, 6, 5, sc);
    if (o.outfit === 'dress' && !opts.seated) p(3, 14, 6, 1, scD);
    // arms: upper arm sleeves, forearm skin or sleeve
    const armL = fem ? 2 : 1, armR = fem ? 9 : 10;
    p(armL, 10, 1, 2, sleeve); p(armR, 10, 1, 2, sleeve);
    p(armL, 12, 1, 2, sleeveFull ? sleeve : skin); p(armR, 12, 1, 2, sleeveFull ? sleeve : skin);
    p(armL, 14, 1, 1, skin); p(armR, 14, 1, 1, skin);
    // shading down the side of the torso
    p(8, 10, 1, 5, scD);

    if (!back) {
      switch (o.outfit) {
        case 'polo': p(4, 9, 1, 1, scL); p(7, 9, 1, 1, scL); p(5, 9, 2, 1, skin); p(6, 10, 1, 2, scD); break;
        case 'blazer': p(5, 9, 2, 6, '#F9FAFB'); p(4, 10, 1, 2, scD); p(7, 10, 1, 2, scD); break;
        case 'blouse': p(5, 9, 2, 1, skin); p(5, 10, 2, 1, scL); p(4, 9, 1, 1, scL); p(7, 9, 1, 1, scL); break;
        case 'hoodie': p(4, 9, 4, 1, scD); p(5, 10, 1, 2, '#F9FAFB'); p(6, 10, 1, 2, '#F9FAFB'); p(4, 13, 4, 1, scD); break;
        case 'vest': p(5, 9, 2, 6, '#F9FAFB'); p(4, 10, 1, 4, scD); p(7, 10, 1, 4, scD); break;
        case 'dress': p(5, 9, 2, 1, skin); p(3, 12, 6, 1, scD); break;
        default: p(5, 9, 2, 1, skin); // t-shirt neckline
      }
    } else {
      if (o.outfit === 'hoodie') p(4, 9, 4, 2, scD);
      if (o.outfit === 'blazer' || o.outfit === 'vest') p(5, 9, 2, 1, '#F9FAFB');
    }

    /* ---- neck & head ---- */
    p(5, 8, 2, 1, skinD);
    p(3, 2, 6, 6, skin);       // head 6 × 6
    p(2, 4, 1, 2, skin); p(9, 4, 1, 2, skin); // ears

    if (!back) {
      // eyes, mouth
      p(4, 4, 1, 1, INK); p(7, 4, 1, 1, INK);
      if (fem) { p(3, 3, 1, 1, INK); p(8, 3, 1, 1, INK); } // lashes
      p(5, 6, 2, 1, fem ? '#C2414B' : shade(skin, -0.32));
      // face options
      switch (o.face) {
        case 'glasses': p(3, 4, 2, 1, INK); p(6, 4, 2, 1, INK); p(5, 4, 1, 1, INK); p(4, 4, 1, 1, '#93C5FD'); p(7, 4, 1, 1, '#93C5FD'); break;
        case 'shades': p(3, 4, 6, 1, '#0B0F19'); p(4, 3, 1, 1, '#0B0F19'); p(7, 3, 1, 1, '#0B0F19'); break;
        case 'beard': p(3, 6, 1, 2, hc); p(8, 6, 1, 2, hc); p(4, 7, 4, 1, hc); p(4, 6, 1, 1, hc); p(7, 6, 1, 1, hc); break;
        case 'mustache': p(4, 5, 4, 1, hc); break;
        case 'blush': p(3, 5, 1, 1, '#F9A8B8'); p(8, 5, 1, 1, '#F9A8B8'); break;
        case 'freckles': p(4, 5, 1, 1, skinD); p(7, 5, 1, 1, skinD); p(3, 5, 1, 1, shade(skin, -0.1)); break;
      }
    }

    /* ---- hair ---- */
    const H = hc;
    if (back) {
      switch (o.hair) {
        case 'bald': p(4, 2, 2, 1, shade(skin, 0.15)); break;
        case 'hijab': p(2, 1, 8, 9, H); p(3, 1, 6, 1, hcL); break;
        case 'cap': p(3, 1, 6, 3, H); p(4, 1, 4, 1, hcL); p(3, 4, 6, 3, '#2B1B12'); break;
        case 'long': p(2, 1, 8, 11, H); p(3, 1, 6, 1, hcL); break;
        case 'bob': p(2, 1, 8, 7, H); p(3, 1, 6, 1, hcL); break;
        case 'pony': p(3, 1, 6, 7, H); p(5, 8, 2, 4, H); p(5, 7, 2, 1, '#EF4444'); break;
        case 'pigtails': p(3, 1, 6, 7, H); p(1, 4, 2, 4, H); p(9, 4, 2, 4, H); break;
        case 'bun': p(3, 1, 6, 7, H); p(5, 0, 2, 2, hcD); break;
        case 'curly': p(2, 0, 8, 8, H); p(3, 1, 1, 1, hcL); p(6, 2, 1, 1, hcL); p(4, 5, 1, 1, hcL); p(7, 6, 1, 1, hcL); break;
        case 'spiky': p(3, 1, 6, 6, H); p(3, 0, 1, 1, H); p(5, 0, 1, 1, H); p(7, 0, 1, 1, H); break;
        default: p(3, 1, 6, 6, H); p(4, 1, 4, 1, hcL);
      }
    } else {
      switch (o.hair) {
        case 'short': p(3, 1, 6, 2, H); p(3, 3, 1, 1, H); p(8, 3, 1, 1, H); p(4, 1, 3, 1, hcL); break;
        case 'side': p(3, 1, 6, 2, H); p(3, 3, 3, 1, H); p(8, 3, 1, 1, H); p(6, 1, 2, 1, hcL); break;
        case 'spiky': p(3, 1, 6, 2, H); p(3, 0, 1, 1, H); p(5, 0, 1, 1, H); p(7, 0, 1, 1, H); p(2, 1, 1, 1, H); p(9, 1, 1, 1, H); p(8, 3, 1, 1, H); p(3, 3, 1, 1, H); break;
        case 'curly': p(2, 0, 8, 3, H); p(2, 3, 1, 3, H); p(9, 3, 1, 3, H); p(3, 0, 1, 1, hcL); p(6, 0, 1, 1, hcL); p(4, 2, 1, 1, hcD); p(7, 2, 1, 1, hcD); break;
        case 'bob': p(2, 1, 8, 2, H); p(3, 3, 6, 1, H); p(2, 3, 1, 5, H); p(9, 3, 1, 5, H); p(4, 1, 3, 1, hcL); break;
        case 'long': p(2, 1, 8, 2, H); p(3, 3, 2, 1, H); p(7, 3, 2, 1, H); p(2, 3, 1, 5, H); p(9, 3, 1, 5, H); p(4, 1, 3, 1, hcL); break;
        case 'pony': p(3, 1, 6, 2, H); p(3, 3, 1, 1, H); p(8, 3, 1, 1, H); p(9, 2, 1, 5, H); p(9, 1, 1, 1, '#EF4444'); break;
        case 'pigtails': p(3, 1, 6, 2, H); p(3, 3, 1, 1, H); p(8, 3, 1, 1, H); p(1, 3, 1, 5, H); p(10, 3, 1, 5, H); p(2, 3, 1, 1, '#EF4444'); p(9, 3, 1, 1, '#EF4444'); break;
        case 'bun': p(3, 1, 6, 2, H); p(3, 3, 1, 1, H); p(8, 3, 1, 1, H); p(5, 0, 2, 1, hcD); p(4, 1, 1, 1, hcL); break;
        case 'cap': p(3, 1, 6, 2, H); p(2, 3, 8, 1, hcD); p(5, 1, 2, 1, hcL); p(3, 3, 1, 1, hcD); break;
        case 'hijab': p(2, 1, 8, 2, H); p(2, 3, 1, 6, H); p(9, 3, 1, 6, H); p(3, 7, 1, 2, H); p(8, 7, 1, 2, H); p(4, 8, 4, 1, H); p(3, 1, 6, 1, hcL); break;
        case 'bald': p(4, 2, 2, 1, shade(skin, 0.18)); break;
      }
    }

    /* ---- accessories ---- */
    switch (o.extra) {
      case 'tie': if (!back) { p(5, 9, 2, 1, '#B91C1C'); p(5, 10, 2, 3, '#DC2626'); p(5, 13, 2, 1, '#991B1B'); } break;
      case 'headset': p(3, 0, 6, 1, INK); p(2, 1, 1, 1, INK); p(9, 1, 1, 1, INK); p(1, 3, 2, 3, '#374151'); p(9, 3, 2, 3, '#374151'); if (!back) p(3, 6, 2, 1, INK); break;
      case 'lanyard': if (!back) { p(4, 9, 1, 2, '#2563EB'); p(7, 9, 1, 2, '#2563EB'); p(5, 11, 2, 2, '#F9FAFB'); p(5, 12, 2, 1, '#60A5FA'); } else p(4, 9, 4, 1, '#2563EB'); break;
      case 'earrings': p(2, 6, 1, 1, '#FBBF24'); p(9, 6, 1, 1, '#FBBF24'); break;
      case 'bow': p(7, 0, 3, 2, '#EC4899'); p(8, 0, 1, 2, '#BE185D'); break;
      case 'scarf': p(3, 8, 6, 2, '#DC2626'); p(4, 8, 1, 2, '#FCA5A5'); p(7, 8, 1, 2, '#FCA5A5'); if (!back) p(7, 10, 1, 2, '#DC2626'); break;
    }
  };

  /** A small canvas showing one character (for buttons, the chat panel, lists). */
  AV.canvas = function (o, scale = 3, opts = {}) {
    const c = document.createElement('canvas');
    const pad = opts.pad == null ? 1 : opts.pad;
    c.width = (AV.W + pad * 2) * scale; c.height = (opts.crop || AV.H) * scale + pad * scale;
    c.className = 'pix' + (opts.cls ? ' ' + opts.cls : '');
    const ctx = c.getContext('2d');
    AV.draw(ctx, o, pad * scale, pad * scale, scale, opts);
    if (opts.label) { c.setAttribute('role', 'img'); c.setAttribute('aria-label', opts.label); } else c.setAttribute('aria-hidden', 'true');
    return c;
  };

  SC.avatar = AV;
})(window);
