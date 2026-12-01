/* Sankyo Chat — Office floor plan (from Mike's drawing). Plain data: to move a desk, change its numbers here.
 * Units are floor pixels; a person is 12 × 18 of them. "Fit" zoom scales the whole floor to the screen, "Zoom"
 * fills the width (at least 2 screen pixels per floor pixel) and scrolls up and down.
 * Seat ids: column (L or R), block row 1–6 from the top, then seat 1–6 (1–3 = top side left to right, facing
 * the camera; 4–6 = bottom side, back to the camera). The two single desks are M1 and M2: the bosses' seats. */
(function (root) {
  'use strict';
  const SC = root.SC;

  const L = {
    w: 284, h: 500,
    wall: 6,
    /** right-hand corridor (different floor), x from here to the right wall; the dashed line marks its edge */
    corridorX: 230,
    /** a desk block: 3 × 2 desks, each desk this size */
    desk: { w: 24, d: 14 },
    /** 12 blocks: x, y = top-left corner of the block (2 columns × 6 rows) */
    blocks: [
      { id: 'L1', x: 26, y: 66 }, { id: 'R1', x: 138, y: 66 },
      { id: 'L2', x: 26, y: 140 }, { id: 'R2', x: 138, y: 140 },
      { id: 'L3', x: 26, y: 214 }, { id: 'R3', x: 138, y: 214 },
      { id: 'L4', x: 26, y: 288 }, { id: 'R4', x: 138, y: 288 },
      { id: 'L5', x: 26, y: 362 }, { id: 'R5', x: 138, y: 362 },
      { id: 'L6', x: 26, y: 436 }, { id: 'R6', x: 138, y: 436 },
    ],
    /** single desks in the corridor: desk rectangle; the boss sits to its right, between the desk and the wall.
     *  boss = always sitting there (reserved; nobody else can take the chair). `look` uses js/avatar.js options. */
    singles: [
      { id: 'M1', x: 236, y: 150, w: 14, h: 40,
        boss: { name: 'Boss', look: { body: 'm', skin: 1, hair: 'side', hairColor: 6, outfit: 'blazer', shirt: 2, face: 'none', extra: 'tie' } } },
      { id: 'M2', x: 236, y: 270, w: 14, h: 40,
        boss: { name: 'Boss', look: { body: 'm', skin: 1, hair: 'short', hairColor: 0, outfit: 'blazer', shirt: 10, face: 'none', extra: 'tie' } } },
    ],
    /** doors: side = which wall; from/to along that wall */
    doors: [
      { id: 'A', label: 'Side entrance', side: 'left', from: 30, to: 56 },
      { id: 'B', label: 'Main entrance', side: 'bottom', from: 240, to: 272 },
    ],
    /** windows on the right wall (y ranges) */
    windows: [[74, 150], [200, 276], [326, 402]],
    printers: [
      { id: 'P1', label: 'Printer 1', x: 250, y: 12, w: 22, h: 34 },
      { id: 'P2', label: 'Printer 2', x: 250, y: 410, w: 22, h: 34 },
      { id: 'P3', label: 'Printer 3', x: 46, y: 8, w: 34, h: 20 }, // turned sideways, against the top wall
    ],
    plants: [],
    /** where the "Corridor" label sits */
    corridorLabelY: 112,
    /** where people walk in */
    entrance: { x: 256, y: 488 },
  };

  /** Every seat: { id, x, y (chair centre), facing: 'front'|'back'|'side', block, boss? } */
  L.seats = (function () {
    const out = [];
    for (const b of L.blocks) {
      for (let i = 0; i < 3; i++) out.push({ id: `${b.id}-${i + 1}`, x: b.x + L.desk.w * i + L.desk.w / 2, y: b.y - 8, facing: 'front', block: b.id });
      for (let i = 0; i < 3; i++) out.push({ id: `${b.id}-${i + 4}`, x: b.x + L.desk.w * i + L.desk.w / 2, y: b.y + L.desk.d * 2 + 8, facing: 'back', block: b.id });
    }
    for (const m of L.singles) out.push({ id: m.id, x: m.x + m.w + 14, y: m.y + m.h / 2, facing: 'side', block: m.id, boss: m.boss || null });
    return out;
  })();

  SC.officeLayout = L;
})(window);
