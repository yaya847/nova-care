/* Schéma « PC ouvert » : dessine les pièces RÉELLEMENT détectées, pour n'importe quelle config :
   portable ou tour, 1 à 8+ barrettes, 0 à 3 cartes graphiques, plusieurs SSD NVMe / disques SATA,
   disques externes USB (rangée « périphériques externes »). Statut coloré, rebond au survol, pastilles de conseils. */
(function () {
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const arg = v => e(JSON.stringify(v));
  const T = (fr, en) => (typeof S !== 'undefined' && S.lang === 'en' ? en : fr);
  const short = (s, n) => { s = String(s || '').replace(/\(R\)|\(TM\)|CPU|@.*$/gi, '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  const DEFS = `<defs>
    <linearGradient id="gChassis" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#151f36"/><stop offset="1" stop-color="#0b1222"/></linearGradient>
    <linearGradient id="gPcb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0d2f33"/><stop offset="1" stop-color="#0a2027"/></linearGradient>
    <linearGradient id="gChip" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfd8e6"/><stop offset="1" stop-color="#7d8aa3"/></linearGradient>
    <linearGradient id="gDie" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22e4ff"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient>
    <linearGradient id="gCopper" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c97b4a"/><stop offset="1" stop-color="#e3a56f"/></linearGradient>
    <linearGradient id="gRam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14533f"/><stop offset="1" stop-color="#0d3b2d"/></linearGradient>
    <linearGradient id="gBat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2740"/><stop offset="1" stop-color="#141c30"/></linearGradient>
    <pattern id="pTrace" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M0 20h12l6-6h10M20 40V28l6-6v-8M40 8h-8" stroke="rgba(34,228,255,.10)" stroke-width="1.2" fill="none"/><circle cx="28" cy="14" r="1.6" fill="rgba(34,228,255,.18)"/></pattern>
    <filter id="fGlow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>`;

  function part(p, sel, body, label, lp) {
    const st = p.status || 'unknown';
    return `<g class="part ${sel === p.id ? 'sel' : ''} ${p.empty ? 'empty' : ''} ${p.ghost ? 'ghost' : ''}" data-act="inspPick" data-arg='${arg(p.id)}' tabindex="0">
      <title>${e(p.name)} — ${e(p.sub || '')}</title><g class="ps st-${st}">${body}</g>
      ${label ? `<text class="plabel" x="${lp[0]}" y="${lp[1]}" text-anchor="${lp[2] || 'middle'}">${e(label)}</text>` : ''}</g>`;
  }
  const box = (x, y, w, h, rx, fill, extra = '') => `<rect class="shape" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;

  function chip(x, y, w, h, title) {
    const pins = [];
    for (let i = 0; i < 6; i++) { const t = x + 10 + i * ((w - 20) / 5); pins.push(`<rect x="${t - 2}" y="${y - 5}" width="4" height="5" fill="#9aa6bb"/><rect x="${t - 2}" y="${y + h}" width="4" height="5" fill="#9aa6bb"/>`); }
    return `${pins.join('')}${box(x, y, w, h, 8, 'url(#gChip)')}<rect x="${x + w * 0.25}" y="${y + h * 0.25}" width="${w * 0.5}" height="${h * 0.5}" rx="4" fill="url(#gDie)" opacity=".85"/>
      <text class="pin" x="${x + w / 2}" y="${y + h / 2 + 5}" text-anchor="middle">${e(title)}</text>`;
  }
  function ramStick(x, y, w, h, p) {
    const vertical = h > w;
    if (p.empty) return `${box(x, y, w, h, 5, 'rgba(255,255,255,.02)', 'stroke-dasharray="6 5"')}${vertical ? '' : `<text class="pin dim" x="${x + w / 2}" y="${y + h / 2 + 5}" text-anchor="middle">${T('emplacement libre', 'empty slot')}</text>`}`;
    const chips = [];
    for (let i = 0; i < 4; i++) chips.push(vertical ? `<rect x="${x + 3}" y="${y + 12 + i * (h - 30) / 4}" width="${w - 6}" height="${(h - 30) / 4 - 6}" rx="2" fill="#111"/>` : `<rect x="${x + 14 + i * (w - 30) / 4}" y="${y + 6}" width="${(w - 30) / 4 - 8}" height="${h - 16}" rx="2" fill="#111"/>`);
    const gold = vertical ? `<rect x="${x}" y="${y + h - 8}" width="${w}" height="6" fill="#d6a841"/>` : `<rect x="${x + 6}" y="${y + h - 5}" width="${w - 12}" height="4" fill="#d6a841"/>`;
    return `${box(x, y, w, h, 4, 'url(#gRam)')}${chips.join('')}${gold}`;
  }
  function fan(cx, cy, r) {
    const blades = [0, 72, 144, 216, 288].map(a => `<path d="M0 0 C ${r * 0.2} ${-r * 0.35}, ${r * 0.55} ${-r * 0.5}, ${r * 0.85} ${-r * 0.2} C ${r * 0.5} ${-r * 0.05}, ${r * 0.25} 0, 0 0Z" transform="rotate(${a})" fill="rgba(160,190,240,.35)"/>`).join('');
    return `<circle class="shape" cx="${cx}" cy="${cy}" r="${r}" fill="#0c1426"/><circle cx="${cx}" cy="${cy}" r="${r - 8}" fill="none" stroke="rgba(120,160,255,.15)"/>
      <g transform="translate(${cx} ${cy})"><g class="fan-blades">${blades}</g><circle r="${r * 0.18}" fill="#1a2440" stroke="rgba(34,228,255,.5)"/></g>`;
  }
  function drive(x, y, w, h, p) {
    const lbl = p.external ? 'USB' : p.media === 'HDD' ? 'HDD' : p.bus === 'NVMe' ? 'NVMe' : 'SSD';
    if (p.media === 'HDD') return `${box(x, y, w, h, 10, '#1a2238')}<circle cx="${x + w * 0.42}" cy="${y + h / 2}" r="${Math.min(w, h) * 0.38}" fill="#273352" stroke="rgba(255,255,255,.12)"/><circle cx="${x + w * 0.42}" cy="${y + h / 2}" r="${Math.max(3, Math.min(w, h) * 0.05)}" fill="#8a96ad"/><path d="M${x + w * 0.85} ${y + h * 0.2} L${x + w * 0.48} ${y + h * 0.48}" stroke="#aab4c8" stroke-width="${Math.max(2, h / 30)}" stroke-linecap="round"/><text class="pin light" x="${x + w - 10}" y="${y + h - 10}" text-anchor="end">${lbl}</text>`;
    const nv = p.bus === 'NVMe';
    return `${box(x, y, w, h, nv ? 4 : 10, nv ? '#13233c' : '#18223a')}${[0, 1, 2].map(i => `<rect x="${x + 12 + i * (w - 70) / 3}" y="${y + h * 0.22}" width="${(w - 70) / 3 - 8}" height="${h * 0.56}" rx="3" fill="#0a0f1a"/>`).join('')}<text class="pin light" x="${x + w - 10}" y="${y + h / 2 + 6}" text-anchor="end">${lbl}</text>`;
  }
  function battery(x, y, w, h) {
    return `${box(x, y, w, h, 14, 'url(#gBat)')}${[0, 1, 2, 3].map(i => `<rect x="${x + 18 + i * (w - 36) / 4}" y="${y + 18}" width="${(w - 36) / 4 - 14}" height="${h - 36}" rx="10" fill="rgba(46,230,166,.08)" stroke="rgba(46,230,166,.25)"/>`).join('')}`;
  }
  function osPill(x, y, w, h, p) {
    return `${box(x, y, w, h, h / 2, '#101a30')}<g transform="translate(${x + 16} ${y + h / 2 - 9})"><rect width="8" height="8" fill="#22e4ff"/><rect x="10" width="8" height="8" fill="#22e4ff"/><rect y="10" width="8" height="8" fill="#22e4ff"/><rect x="10" y="10" width="8" height="8" fill="#22e4ff"/></g><text class="pin light" x="${x + 44}" y="${y + h / 2 + 6}">${e(short(p.name.replace('Microsoft ', ''), w > 260 ? 28 : 14))}</text>`;
  }

  // Rangée du bas : disques externes (USB) + Windows
  function bottomLane(view, sel, add, out, y0) {
    const ext = view.parts.filter(p => p.kind === 'disk' && p.external);
    const os = view.parts.find(p => p.id === 'os');
    const items = [...ext.map(d => ['disk', d]), ['os', os]].filter(x => x[1]);
    const W = 1000, gap = 16, w = Math.min(300, (W - 60 - gap * (items.length - 1)) / items.length);
    let x = (W - (w * items.length + gap * (items.length - 1))) / 2;
    if (ext.length) out.push(`<text class="ptitle" x="40" y="${y0 - 8}">${T('PÉRIPHÉRIQUES EXTERNES', 'EXTERNAL DEVICES')}</text>`);
    for (const [k, p] of items) {
      if (k === 'os') add(p, x, y0, w, 44, osPill(x, y0, w, 44, p), null);
      else add(p, x, y0, w, 44, drive(x, y0, w, 44, p), null);
      x += w + gap;
    }
    return y0 + 60;
  }

  function layoutLaptop(view, sel) {
    const P = id => view.parts.find(p => p.id === id);
    const pos = {}, out = [];
    const add = (p, x, y, w, h, body, label, lp) => { if (!p) return; pos[p.id] = { x, y, w, h }; out.push(part(p, sel, body, label, lp)); };
    out.push(`<rect x="30" y="20" width="940" height="540" rx="30" fill="url(#gChassis)" stroke="rgba(120,160,255,.25)" stroke-width="2"/>`);
    [[50, 40], [950, 40], [50, 540], [950, 540], [500, 40]].forEach(([x, y]) => out.push(`<circle cx="${x}" cy="${y}" r="5" fill="#2a3552"/>`));
    out.push(`<text class="ptitle" x="500" y="14" text-anchor="middle">${T('VUE INTÉRIEURE — PORTABLE (CAPOT RETIRÉ)', 'INSIDE VIEW — LAPTOP (BOTTOM COVER OFF)')}</text>`);
    add(P('board'), 60, 50, 600, 310, `${box(60, 50, 600, 310, 16, 'url(#gPcb)')}<rect x="60" y="50" width="600" height="310" rx="16" fill="url(#pTrace)"/>`, T('Carte mère', 'Motherboard'), [76, 80, 'start']);
    out.push(`<path d="M300 145 H460 L700 135 H750" stroke="url(#gCopper)" stroke-width="12" fill="none" stroke-linecap="round" opacity=".9"/>`);
    add(P('cpu'), 250, 100, 90, 90, chip(250, 100, 90, 90, 'CPU'), T('Processeur', 'Processor'), [295, 222]);
    const gpus = view.parts.filter(p => p.kind === 'gpu');
    gpus.filter(g => g.integrated).slice(0, 1).forEach(g => add(g, 105, 108, 76, 76, chip(105, 108, 76, 76, 'iGPU'), T('GPU intégré', 'iGPU'), [143, 222]));
    gpus.filter(g => !g.integrated).slice(0, 2).forEach((g, i) => add(g, 420 + i * 110, 100, 90, 90, chip(420 + i * 110, 100, 90, 90, 'GPU'), i === 0 ? T('Carte graphique', 'Graphics') : null, [465, 222]));
    const rams = view.parts.filter(p => p.kind === 'ram');
    const cols = rams.length > 2 ? 2 : 1, rows = Math.ceil(rams.length / cols);
    const rh = Math.min(38, (95 - (rows - 1) * 8) / rows);
    rams.forEach((r, i) => { const x = 80 + Math.floor(i / rows) * 290, y = 255 + (i % rows) * (rh + 8); add(r, x, y, 260, rh, ramStick(x, y, 260, rh, r), null); });
    if (rams.length) out.push(`<text class="plabel" x="${cols === 1 ? 350 : 80}" y="${cols === 1 ? 255 + rows * (rh + 8) / 2 + 6 : 247}" text-anchor="start">${T('Mémoire vive', 'RAM')}</text>`);
    add(P('cooling'), 745, 55, 150, 150, fan(820, 130, 75), T('Ventilateur', 'Fan'), [820, 232]);
    const internal = view.parts.filter(p => p.kind === 'disk' && !p.external);
    const sata = internal.filter(d => d.bus !== 'NVMe'), nvme = internal.filter(d => d.bus === 'NVMe');
    // Baie de droite : jusqu'à 2 disques SATA ; les NVMe vont sur la carte mère (au-dessus de la batterie)
    sata.slice(0, 2).forEach((d, i) => { const [x, y, w, h] = sata.length === 1 ? [700, 300, 240, 140] : [700, 270 + i * 140, 240, 125]; add(d, x, y, w, h, drive(x, y, w, h, d), i === 0 ? T('Stockage', 'Storage') : null, [820, 290 - (sata.length > 1 ? 30 : 0) + 30]); });
    nvme.slice(0, 2).forEach((d, i) => add(d, 380, 300 + i * 26 - (nvme.length > 1 ? 10 : 0), 260, 22, drive(380, 300 + i * 26 - (nvme.length > 1 ? 10 : 0), 260, 22, d), i === 0 ? 'SSD M.2' : null, [372, 316, 'end']));
    add(P('battery'), 60, 385, 600, 150, battery(60, 385, 600, 150), T('Batterie', 'Battery'), [360, 468]);
    const h = bottomLane(view, sel, add, out, 580);
    return { svg: out.join(''), pos, view: `0 0 1000 ${h}` };
  }

  function layoutDesktop(view, sel) {
    const P = id => view.parts.find(p => p.id === id);
    const pos = {}, out = [];
    const add = (p, x, y, w, h, body, label, lp) => { if (!p) return; pos[p.id] = { x, y, w, h }; out.push(part(p, sel, body, label, lp)); };
    out.push(`<rect x="40" y="20" width="920" height="580" rx="20" fill="url(#gChassis)" stroke="rgba(120,160,255,.25)" stroke-width="2"/>`);
    out.push(`<text class="ptitle" x="500" y="14" text-anchor="middle">${T('VUE INTÉRIEURE — TOUR (PANNEAU LATÉRAL RETIRÉ)', 'INSIDE VIEW — TOWER (SIDE PANEL OFF)')}</text>`);
    // Carte mère
    add(P('board'), 90, 50, 560, 420, `${box(90, 50, 560, 420, 12, 'url(#gPcb)')}<rect x="90" y="50" width="560" height="420" rx="12" fill="url(#pTrace)"/>`, T('Carte mère', 'Motherboard'), [104, 80, 'start']);
    // CPU + iGPU
    add(P('cpu'), 250, 95, 110, 110, chip(250, 95, 110, 110, 'CPU'), T('Processeur', 'Processor'), [305, 230]);
    const gpus = view.parts.filter(p => p.kind === 'gpu');
    gpus.filter(g => g.integrated).slice(0, 1).forEach(g => add(g, 120, 110, 84, 74, chip(120, 110, 84, 74, 'iGPU'), T('GPU intégré', 'iGPU'), [162, 210]));
    // RAM : de 1 à 8 slots, espacement calculé pour tenir dans la zone 400 → 620
    const rams = view.parts.filter(p => p.kind === 'ram');
    const n = Math.max(1, rams.length), zone = 220, sw = Math.min(20, zone / n - 6), step = Math.min(30, zone / n);
    rams.forEach((r, i) => { const x = 400 + i * step, y = 80; add(r, x, y, sw, 170, ramStick(x, y, sw, 170, r), null); });
    if (rams.length) out.push(`<text class="plabel" x="${400 + (n * step) / 2}" y="272" text-anchor="middle">RAM</text>`);
    // SSD NVMe sur la carte mère (jusqu'à 3)
    const internal = view.parts.filter(p => p.kind === 'disk' && !p.external);
    const nvme = internal.filter(d => d.bus === 'NVMe').slice(0, 3);
    nvme.forEach((d, i) => add(d, 250, 248 + i * 26, 190, 22, drive(250, 248 + i * 26, 190, 22, d), i === 0 ? 'M.2' : null, [240, 264, 'end']));
    // Cartes graphiques dédiées (0 à 3) dans la zone 330 → 460
    const ded = gpus.filter(g => !g.integrated).slice(0, 3);
    const gh = ded.length > 2 ? 40 : ded.length === 2 ? 56 : 74, gy0 = 335;
    ded.forEach((g, i) => { const y = gy0 + i * (gh + 8); add(g, 110, y, 480, gh, `${box(110, y, 480, gh, 10, '#141d33')}${fan(230, y + gh / 2, gh / 2 - 6)}${fan(360, y + gh / 2, gh / 2 - 6)}<rect x="110" y="${y + gh - 4}" width="170" height="5" fill="#d6a841"/>`, i === 0 ? T('Carte graphique', 'Graphics card') : null, [520, y + gh / 2 + 6]); });
    // Ventilation (arrière)
    add(P('cooling'), 700, 50, 150, 150, fan(775, 125, 72), T('Ventilation', 'Cooling'), [775, 220]);
    // Cage à disques SATA (jusqu'à 5), hauteur adaptée
    const sata = internal.filter(d => d.bus !== 'NVMe').slice(0, 5);
    const ch = sata.length ? Math.min(70, (310 - (sata.length - 1) * 10) / sata.length) : 0;
    if (sata.length) out.push(`<rect x="690" y="268" width="240" height="${sata.length * (ch + 10) + 20}" rx="10" fill="rgba(255,255,255,.02)" stroke="rgba(120,160,255,.15)" stroke-dasharray="4 4"/><text class="plabel" x="810" y="262" text-anchor="middle">${T('Disques', 'Drives')}</text>`);
    sata.forEach((d, i) => add(d, 700, 278 + i * (ch + 10), 220, ch, drive(700, 278 + i * (ch + 10), 220, ch, d), null));
    // Alimentation
    add(P('psu'), 90, 490, 320, 95, `${box(90, 490, 320, 95, 10, '#151c2e')}${fan(165, 537, 34)}<text class="pin light" x="340" y="572" text-anchor="middle">PSU</text>`, T('Alimentation', 'Power supply'), [215, 545, 'start']);
    const h = bottomLane(view, sel, add, out, 625);
    return { svg: out.join(''), pos, view: `0 0 1000 ${h}` };
  }

  // Pastilles de conseil (+ à ajouter / ✕ inutile) ancrées sur la pièce concernée
  function badges(sugs, pos, selSug) {
    const used = {};
    return sugs.map(s => {
      const p = pos[s.anchor] || pos[Object.keys(pos).find(k => k.startsWith(s.anchor.split(':')[0]))];
      if (!p) return '';
      const n = used[s.anchor] = (used[s.anchor] || 0) + 1;
      const cx = p.x + p.w - 6 - (n - 1) * 30, cy = p.y + 4;
      const add = s.verdict === 'add';
      return `<g class="badge ${add ? 'add' : 'skip'} ${selSug === s.id ? 'sel' : ''}" data-act="inspSug" data-arg='${arg(s.id)}'><title>${e(s.title)}</title>
        <circle cx="${cx}" cy="${cy}" r="13" ${add ? 'fill="url(#gDie)" filter="url(#fGlow)"' : 'fill="#2a3450" stroke="rgba(255,255,255,.25)"'}/>
        <text x="${cx}" y="${cy + 5}" text-anchor="middle" class="btxt">${add ? '+' : '✕'}</text></g>`;
    }).join('');
  }

  window.drawSchema = function (ov, sel, selSug, verified) {
    const parts = ov.parts.map(p => ({ ...p, status: verified[p.id]?.status || p.status, ghost: p.empty && ov.suggestions.some(s => s.anchor === p.id && s.verdict === 'add') }));
    const view = { ...ov, parts };
    const Lay = ov.laptop ? layoutLaptop(view, sel) : layoutDesktop(view, sel);
    return `<svg class="schema" viewBox="${Lay.view}" xmlns="http://www.w3.org/2000/svg">${DEFS}${Lay.svg}${ov.globalDone ? badges(ov.suggestions, Lay.pos, selSug) : ''}</svg>`;
  };
})();
