// Cielo estrellado de fondo: estrellas que titilan en capas, nebulosas, estrellas fugaces,
// constelaciones que se dibujan cerca del dedo o el mouse y paralaje al mover o inclinar el celular.
(() => {
  const cv = document.getElementById("cielo");
  if (!cv || !cv.getContext) return;
  const cx = cv.getContext("2d");
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let W = 0, H = 0, dpr = 1, estrellas = [], nebulosa = null, fugaces = [];
  const puntero = { x: -1e4, y: -1e4, activo: false };
  const par = { x: 0, y: 0, tx: 0, ty: 0 };
  // Cada tema de «Personalizar» tiene su propio fondo animado.
  const TEMAS = {
    noche: { manchas: [[0.15, 0.25, 0.55, "120,70,170", 0.22], [0.85, 0.15, 0.45, "60,90,170", 0.18], [0.7, 0.75, 0.6, "150,60,120", 0.16], [0.3, 0.85, 0.4, "217,180,106", 0.07]],
      colores: ["255,255,255", "255,244,220", "220,230,255", "255,226,180", "235,215,255"], linea: "217,180,106", densidad: 1, via: true, fugaces: true },
    plata: { manchas: [[0.82, 0.18, 0.5, "160,180,230", 0.16], [0.15, 0.65, 0.6, "50,70,130", 0.2], [0.5, 1, 0.5, "90,110,170", 0.1]],
      colores: ["255,255,255", "225,232,255", "200,212,240"], linea: "207,216,234", densidad: 0.9, luna: true, fugaces: true },
    bosque: { manchas: [[0.2, 0.3, 0.6, "40,110,80", 0.2], [0.8, 0.55, 0.5, "90,120,50", 0.14], [0.5, 1, 0.6, "20,70,45", 0.28]],
      colores: ["255,255,240", "230,255,220"], linea: "210,189,114", densidad: 0.45, alto: 0.6, arboles: true, part: "luciernaga", n: 46 },
    rosa: { manchas: [[0.2, 0.25, 0.55, "200,90,140", 0.2], [0.8, 0.7, 0.6, "150,60,110", 0.2], [0.6, 0.08, 0.4, "240,170,190", 0.1]],
      colores: ["255,240,245", "255,210,225"], linea: "232,176,191", densidad: 0.55, part: "petalo", n: 30 },
    oceano: { manchas: [[0.5, -0.05, 0.7, "70,150,210", 0.2], [0.2, 0.8, 0.6, "20,70,130", 0.25], [0.85, 0.5, 0.4, "40,170,190", 0.12]],
      colores: ["220,245,255", "180,230,255"], linea: "134,207,224", densidad: 0.4, olas: true, rayos: true, part: "burbuja", n: 34 },
    fuego: { manchas: [[0.5, 1.05, 0.7, "230,90,30", 0.26], [0.15, 0.3, 0.5, "140,40,30", 0.18], [0.85, 0.25, 0.45, "200,110,40", 0.12]],
      colores: ["255,230,200", "255,200,150"], linea: "240,163,94", densidad: 0.45, llamas: true, part: "brasa", n: 70 },
  };
  let T = TEMAS.noche, colores = T.colores, particulas = [];

  function crear() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    T = TEMAS[document.documentElement.dataset.tema] || TEMAS.noche; colores = T.colores;
    const n = Math.round(Math.min(750, (W * H) / 1400) * T.densidad);
    estrellas = Array.from({ length: n }, () => {
      const capa = Math.random() < 0.6 ? 0 : Math.random() < 0.75 ? 1 : 2;
      return {
        x: Math.random() * W, y: Math.random() * H * (T.alto || 1), capa,
        r: [0.7, 1.1, 1.9][capa] * (0.6 + Math.random() * 0.8),
        c: colores[(Math.random() * colores.length) | 0],
        fase: Math.random() * Math.PI * 2, vel: 0.6 + Math.random() * 1.8, brillo: 0,
      };
    });
    // Nebulosas suaves pintadas una vez.
    nebulosa = document.createElement("canvas");
    nebulosa.width = W * dpr; nebulosa.height = H * dpr;
    const nx = nebulosa.getContext("2d"); nx.scale(dpr, dpr);
    for (const [px, py, pr, c, a] of T.manchas) {
      const r = pr * Math.max(W, H), g = nx.createRadialGradient(px * W, py * H, 0, px * W, py * H, r);
      g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.5, `rgba(${c},${a * 0.35})`); g.addColorStop(1, `rgba(${c},0)`);
      nx.fillStyle = g; nx.fillRect(0, 0, W, H);
    }
    if (T.rayos) { // haces de luz que bajan desde la superficie del mar
      for (let i = 0; i < 5; i++) {
        const x0 = W * (0.1 + i * 0.2), g = nx.createLinearGradient(0, 0, 0, H * 0.8);
        g.addColorStop(0, "rgba(170,230,255,0.10)"); g.addColorStop(1, "rgba(170,230,255,0)");
        nx.fillStyle = g; nx.beginPath(); nx.moveTo(x0 - 30, 0); nx.lineTo(x0 + 30, 0); nx.lineTo(x0 + 140, H * 0.8); nx.lineTo(x0 + 40, H * 0.8); nx.fill();
      }
    }
    if (T.luna) { // luna llena plateada con sus mares
      const lx = W * 0.8, ly = H * 0.2, lr = Math.max(40, Math.min(W, H) * 0.09);
      const g = nx.createRadialGradient(lx - lr * 0.3, ly - lr * 0.3, lr * 0.1, lx, ly, lr);
      g.addColorStop(0, "rgba(250,252,255,0.95)"); g.addColorStop(1, "rgba(190,200,225,0.9)");
      nx.fillStyle = g; nx.beginPath(); nx.arc(lx, ly, lr, 0, Math.PI * 2); nx.fill();
      for (const [dx, dy, rr] of [[-0.3, -0.2, 0.22], [0.25, 0.1, 0.3], [-0.1, 0.4, 0.16], [0.35, -0.35, 0.12]]) {
        nx.fillStyle = "rgba(150,160,190,0.35)"; nx.beginPath(); nx.arc(lx + dx * lr, ly + dy * lr, rr * lr, 0, Math.PI * 2); nx.fill();
      }
      T.lunaPos = { lx, ly, lr };
    }
    if (T.arboles) { // siluetas de pinos en dos capas
      for (const [capa, alto, color] of [[0, 0.32, "rgba(14,34,26,0.9)"], [1, 0.22, "rgba(6,16,12,0.97)"]]) {
        nx.fillStyle = color; let x = -20 + capa * 25;
        while (x < W + 40) {
          const h = H * alto * (0.6 + Math.random() * 0.5), w = h * 0.36;
          nx.beginPath(); nx.moveTo(x, H); nx.lineTo(x + w / 2, H - h); nx.lineTo(x + w, H); nx.fill();
          x += w * (0.55 + Math.random() * 0.4);
        }
        nx.fillRect(0, H - H * 0.04, W, H * 0.04);
      }
    }
    particulas = Array.from({ length: T.part ? Math.round(T.n * Math.min(1, (W * H) / (1200 * 800)) + 10) : 0 }, () => nueva(true));
    if (!T.via) return;
    // Una franja tenue, como la Vía Láctea.
    nx.save(); nx.translate(W / 2, H / 2); nx.rotate(-0.5);
    const vg = nx.createLinearGradient(0, -H * 0.18, 0, H * 0.18);
    vg.addColorStop(0, "rgba(200,190,255,0)"); vg.addColorStop(0.5, "rgba(200,190,255,0.06)"); vg.addColorStop(1, "rgba(200,190,255,0)");
    nx.fillStyle = vg; nx.fillRect(-W * 1.5, -H * 0.18, W * 3, H * 0.36); nx.restore();
  }

  function nueva(inicio) {
    const p = { x: Math.random() * W, y: Math.random() * H, f: Math.random() * 6.28, v: 0.5 + Math.random(), s: 0.6 + Math.random() * 0.8 };
    if (T.part === "petalo") { if (!inicio) p.y = -20; p.rot = Math.random() * 6.28; }
    if (T.part === "burbuja" || T.part === "brasa") { if (!inicio) p.y = H + 10; p.vida = 1; }
    if (T.part === "brasa") { p.x = W * (0.1 + Math.random() * 0.8); if (inicio) p.y = H * (0.4 + Math.random() * 0.6); }
    if (T.part === "luciernaga") p.y = H * (0.3 + Math.random() * 0.7);
    return p;
  }
  function pintarParticulas(t) {
    const k = t * 0.001;
    for (let i = 0; i < particulas.length; i++) {
      const p = particulas[i];
      if (T.part === "luciernaga") {
        p.x += Math.sin(k * 0.7 * p.v + p.f) * 0.5; p.y += Math.cos(k * 0.5 * p.v + p.f * 2) * 0.35;
        const a = Math.max(0, Math.sin(k * 1.6 * p.v + p.f)) ** 2, r = 2.2 * p.s;
        if (a > 0.02) { const g = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 7); g.addColorStop(0, `rgba(220,255,130,${0.9 * a})`); g.addColorStop(0.25, `rgba(190,240,90,${0.35 * a})`); g.addColorStop(1, "rgba(190,240,90,0)"); cx.fillStyle = g; cx.beginPath(); cx.arc(p.x, p.y, r * 7, 0, 6.28); cx.fill(); }
      } else if (T.part === "petalo") {
        p.y += 0.45 * p.v; p.x += Math.sin(k * p.v + p.f) * 0.8; p.rot += 0.01 * p.v;
        cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.scale(1, 0.55 + 0.45 * Math.sin(k * 2 * p.v + p.f));
        const g = cx.createRadialGradient(-2, -2, 0, 0, 0, 9 * p.s); g.addColorStop(0, "rgba(255,215,228,0.85)"); g.addColorStop(1, "rgba(220,110,150,0.55)");
        cx.fillStyle = g; cx.beginPath(); cx.ellipse(0, 0, 9 * p.s, 5.5 * p.s, 0, 0, 6.28); cx.fill(); cx.restore();
        if (p.y > H + 20) particulas[i] = nueva(false);
      } else if (T.part === "burbuja") {
        p.y -= 0.5 * p.v; p.x += Math.sin(k * 1.5 * p.v + p.f) * 0.4; const r = 3 + 5 * p.s;
        cx.strokeStyle = "rgba(190,240,255,0.45)"; cx.lineWidth = 1; cx.beginPath(); cx.arc(p.x, p.y, r, 0, 6.28); cx.stroke();
        cx.fillStyle = "rgba(230,250,255,0.5)"; cx.beginPath(); cx.arc(p.x - r * 0.35, p.y - r * 0.35, r * 0.25, 0, 6.28); cx.fill();
        if (p.y < -20) particulas[i] = nueva(false);
      } else if (T.part === "brasa") {
        p.y -= 0.9 * p.v; p.x += Math.sin(k * 2 * p.v + p.f) * 0.6; p.vida -= 0.0025 * p.v;
        const a = Math.max(0, p.vida) * (0.6 + 0.4 * Math.sin(k * 9 * p.v + p.f)), r = 1.6 * p.s;
        const g = cx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 5); g.addColorStop(0, `rgba(255,220,140,${a})`); g.addColorStop(0.3, `rgba(255,130,40,${0.5 * a})`); g.addColorStop(1, "rgba(255,90,20,0)");
        cx.fillStyle = g; cx.beginPath(); cx.arc(p.x, p.y, r * 5, 0, 6.28); cx.fill();
        if (p.vida <= 0 || p.y < -10) particulas[i] = nueva(false);
      }
    }
  }
  function pintarExtras(t) {
    const k = t * 0.001;
    if (T.luna && T.lunaPos) { // halo que respira alrededor de la luna
      const { lx, ly, lr } = T.lunaPos, a = 0.18 + 0.08 * Math.sin(k * 0.8);
      const g = cx.createRadialGradient(lx, ly, lr, lx, ly, lr * 3.2); g.addColorStop(0, `rgba(220,230,255,${a})`); g.addColorStop(1, "rgba(220,230,255,0)");
      cx.fillStyle = g; cx.beginPath(); cx.arc(lx, ly, lr * 3.2, 0, 6.28); cx.fill();
    }
    if (T.olas) { // olas suaves en el fondo de la pantalla
      [["rgba(40,110,170,0.22)", 0.7, 18, 0.5], ["rgba(30,90,150,0.3)", 0.76, 14, -0.7], ["rgba(15,60,110,0.45)", 0.82, 10, 0.9]].forEach(([c, base, amp, vel]) => {
        cx.fillStyle = c; cx.beginPath(); cx.moveTo(0, H);
        for (let x = 0; x <= W + 10; x += 10) cx.lineTo(x, H * base + Math.sin(x * 0.012 + k * vel) * amp + Math.sin(x * 0.03 - k * vel * 1.3) * amp * 0.35);
        cx.lineTo(W, H); cx.fill();
      });
    }
    if (T.llamas) { // resplandor de fuego que late desde abajo
      const a = 0.22 + 0.08 * Math.sin(k * 3) + 0.05 * Math.sin(k * 7.3);
      const g = cx.createRadialGradient(W / 2, H * 1.1, 0, W / 2, H * 1.1, Math.max(W, H) * 0.7);
      g.addColorStop(0, `rgba(255,140,40,${a})`); g.addColorStop(0.5, `rgba(200,60,20,${a * 0.4})`); g.addColorStop(1, "rgba(120,30,10,0)");
      cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    }
  }
  function fugaz() {
    const ang = Math.PI * (0.15 + Math.random() * 0.2), v = 9 + Math.random() * 6;
    fugaces.push({ x: Math.random() * W * 0.8, y: Math.random() * H * 0.4, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, vida: 1 });
  }

  function pintar(t) {
    cx.clearRect(0, 0, W, H);
    cx.drawImage(nebulosa, 0, 0, W, H);
    par.x += (par.tx - par.x) * 0.05; par.y += (par.ty - par.y) * 0.05;
    const cercanas = [];
    for (const e of estrellas) {
      const d = [4, 10, 18][e.capa];
      let x = e.x + par.x * d, y = e.y + par.y * d;
      x = ((x % W) + W) % W; y = ((y % H) + H) % H;
      const tw = quieto ? 0.85 : 0.6 + 0.4 * Math.sin(t * 0.001 * e.vel + e.fase);
      let extra = 0;
      if (puntero.activo) {
        const dx = x - puntero.x, dy = y - puntero.y, dist = Math.hypot(dx, dy);
        if (dist < 140) { extra = (1 - dist / 140) * 0.9; if (e.capa > 0) cercanas.push({ x, y, dist }); }
      }
      e.brillo += (extra - e.brillo) * 0.12;
      const a = Math.min(1, tw + e.brillo), r = e.r * (1 + e.brillo * 0.8);
      cx.fillStyle = `rgba(${e.c},${a})`;
      cx.beginPath(); cx.arc(x, y, r, 0, Math.PI * 2); cx.fill();
      if (e.capa === 2 || e.brillo > 0.3) {
        const g = cx.createRadialGradient(x, y, 0, x, y, r * 5);
        g.addColorStop(0, `rgba(${e.c},${0.25 * a})`); g.addColorStop(1, `rgba(${e.c},0)`);
        cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r * 5, 0, Math.PI * 2); cx.fill();
      }
    }
    // Constelación: une las estrellas más cercanas al puntero.
    if (cercanas.length > 1) {
      cercanas.sort((a, b) => a.dist - b.dist);
      const sel = cercanas.slice(0, 6);
      cx.strokeStyle = `rgba(${T.linea},0.35)`; cx.lineWidth = 0.8; cx.beginPath();
      for (let i = 0; i < sel.length - 1; i++) { cx.moveTo(sel[i].x, sel[i].y); cx.lineTo(sel[i + 1].x, sel[i + 1].y); }
      cx.stroke();
    }
    for (const f of fugaces) {
      const g = cx.createLinearGradient(f.x, f.y, f.x - f.vx * 9, f.y - f.vy * 9);
      g.addColorStop(0, `rgba(255,250,235,${f.vida})`); g.addColorStop(1, "rgba(255,250,235,0)");
      cx.strokeStyle = g; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(f.x, f.y); cx.lineTo(f.x - f.vx * 9, f.y - f.vy * 9); cx.stroke();
      f.x += f.vx; f.y += f.vy; f.vida -= 0.018;
    }
    fugaces = fugaces.filter((f) => f.vida > 0);
    pintarExtras(t); pintarParticulas(t);
  }

  let proxima = 3000;
  function bucle(t) {
    if (!document.hidden) {
      pintar(t);
      if (t > proxima) { if (T.fugaces) fugaz(); proxima = t + 5000 + Math.random() * 9000; }
    }
    requestAnimationFrame(bucle);
  }

  const mover = (x, y) => { puntero.x = x; puntero.y = y; puntero.activo = true; par.tx = (x / W - 0.5) * -2; par.ty = (y / H - 0.5) * -2; };
  addEventListener("pointermove", (e) => mover(e.clientX, e.clientY), { passive: true });
  addEventListener("pointerdown", (e) => mover(e.clientX, e.clientY), { passive: true });
  addEventListener("pointerleave", () => { puntero.activo = false; });
  addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") setTimeout(() => { puntero.activo = false; }, 900); });
  addEventListener("deviceorientation", (e) => {
    if (e.gamma == null) return;
    par.tx = Math.max(-1, Math.min(1, e.gamma / 30)); par.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
  }, { passive: true });
  addEventListener("resize", () => { crear(); if (quieto) pintar(0); });
  addEventListener("tema", () => { fugaces = []; crear(); if (quieto) pintar(0); });

  crear();
  if (quieto) pintar(0); else requestAnimationFrame(bucle);
})();
