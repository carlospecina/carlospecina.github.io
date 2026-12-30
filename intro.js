/**
 * Recorrido 3D del portafolio: entrada automática y casos guiados por el scroll.
 * Una línea de luz recorre la planta, llega a SAP y, al subir la cámara,
 * el recorrido resulta ser el mapa de sistemas de la portada.
 * Si no hay WebGL o fallan las librerías, se queda visible el mapa en SVG.
 */
{
  const RIDE = 5.8;   // segundos siguiendo la línea
  const RISE = 3.6;   // segundos subiendo hasta ver el mapa
  const END = RIDE + RISE;
  const FOV = 42;
  const AQUA = 0x6fe9ff, AMBER = 0xffb52e, NIGHT = 0x04070d;

  const stage = document.getElementById('stage');
  const view = document.getElementById('view');
  const hero = document.getElementById('hero');
  const anchors = [hero, ...stage.querySelectorAll('.step')];
  const counter = document.getElementById('count');
  const canvas = document.getElementById('scene');
  const svgMap = hero.querySelector('.map');
  const labels = [...view.querySelectorAll('.tag')];
  const control = document.getElementById('intro-ctl');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const clamp = (x) => Math.min(1, Math.max(0, x));
  const smooth = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
  const easeOut = (x) => 1 - (1 - clamp(x)) ** 3;

  const start = () => {
    const T = THREE;
    const small = innerWidth < 720;
    const renderer = new T.WebGLRenderer({ canvas, antialias: !small, powerPreference: 'high-performance' });
    renderer.setClearColor(NIGHT);
    const scene = new T.Scene();
    scene.fog = new T.FogExp2(NIGHT, 0.021);
    const camera = new T.PerspectiveCamera(FOV, 1, 0.1, 420);

    // Azar con semilla: la planta es siempre la misma.
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const v = (x, z, y = 0.12) => new T.Vector3(x, y, z);

    /** Trayecto con tramos rectos y esquinas redondeadas, como un plano de metro. */
    const route = (pts, radii = []) => {
      const path = new T.CurvePath();
      let from = pts[0];
      for (let i = 1; i < pts.length - 1; i++) {
        const r = radii[i - 1] || 0.9;
        const a = pts[i].clone().add(pts[i - 1].clone().sub(pts[i]).setLength(r));
        const b = pts[i].clone().add(pts[i + 1].clone().sub(pts[i]).setLength(r));
        path.add(new T.LineCurve3(from, a));
        path.add(new T.QuadraticBezierCurve3(a, pts[i], b));
        from = b;
      }
      path.add(new T.LineCurve3(from, pts[pts.length - 1]));
      path.arcLengthDivisions = 1200;
      // three r128 devuelve null en el extremo por redondeo
      const inner = path.getPoint.bind(path), last = pts[pts.length - 1];
      path.getPoint = (k) => inner(k) || last.clone();
      return path;
    };

    const hub = v(0, 0);
    const main = route([v(-104, 16), v(-66, 16), v(-43.8, -6.2), v(-6.5, -6.2), hub], [4, 4]);
    const mainLen = main.getLength();
    const branches = [
      { path: route([hub, v(6.5, -6.2), v(12.2, -6.2)]), color: AQUA },
      { path: route([hub, v(-6.5, 6.2), v(-12.2, 6.2)]), color: AQUA },
      { path: route([hub, v(6.5, 6.2), v(12.2, 6.2)]), color: AMBER },
    ];

    // Textura de resplandor calculada a mano: Safari altera los píxeles casi transparentes de un canvas
    const GLOW = 128, dots8 = new Uint8Array(GLOW * GLOW * 4).fill(255);
    for (let y = 0; y < GLOW; y++) for (let x = 0; x < GLOW; x++) {
      const d = Math.min(1, Math.hypot(x + 0.5 - GLOW / 2, y + 0.5 - GLOW / 2) / (GLOW / 2));
      dots8[(y * GLOW + x) * 4 + 3] = Math.round(255 * (d < 0.25 ? 1 - d * 2.2 : 0.45 * ((1 - d) / 0.75) ** 1.35));
    }
    const glow = new T.DataTexture(dots8, GLOW, GLOW, T.RGBAFormat);
    glow.magFilter = glow.minFilter = T.LinearFilter; glow.needsUpdate = true;
    const add = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
    const flare = (color, size, opacity = 1) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: glow, color, opacity, ...add, fog: false, depthTest: false }));
      s.scale.setScalar(size); scene.add(s); return s;
    };

    /** Línea de luz: núcleo brillante y reflejo ancho en el piso. */
    const rail = (path, color, seg) => {
      const core = new T.Mesh(new T.TubeGeometry(path, seg, small ? 0.13 : 0.1, 6), new T.MeshBasicMaterial({ color }));
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= seg; i++) {
        const p = path.getPointAt(i / seg), d = path.getTangentAt(i / seg);
        for (const k of [-1, 1]) { pos.push(p.x - d.z * k * 1.1, 0.02, p.z + d.x * k * 1.1); uv.push(0.5, (k + 1) / 2); }
        if (i < seg) { const n = i * 2; idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      const floor = new T.Mesh(g, new T.MeshBasicMaterial({ map: glow, color, opacity: 0.2, side: T.DoubleSide, ...add }));
      scene.add(core, floor);
      return (a, b) => {
        const s0 = Math.floor(a * seg), n = Math.max(0, Math.round(b * seg) - s0);
        core.geometry.setDrawRange(s0 * 36, n * 36); g.setDrawRange(s0 * 6, n * 6);
      };
    };
    const showMain = rail(main, AQUA, 700);
    branches.forEach((b) => { b.show = rail(b.path, b.color, 90); });

    // Piso: retícula y reflejo tenue
    const grid = (size, div, color, opacity) => {
      const m = new T.GridHelper(size, div, color, color);
      m.material.transparent = true; m.material.opacity = opacity; m.position.set(-20, 0, 26); scene.add(m); return m;
    };
    grid(300, 150, 0x1f6a86, 0.34); grid(300, 30, 0x3fb4d6, 0.36);
    const plate = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshBasicMaterial({ color: NIGHT, transparent: true, opacity: 0.8 }));
    plate.rotation.x = -Math.PI / 2; plate.position.set(-20, -0.02, 26); scene.add(plate);

    // Edificios en alambre
    const sawtooth = (w, h, d) => {
      const n = 3, s = new T.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h * 0.62);
      for (let i = 0; i < n; i++) { const x = -w / 2 + (w / n) * i; s.lineTo(x, h); s.lineTo(x + w / n, h * 0.62); }
      s.lineTo(w / 2, 0);
      return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
    };
    const block = (w, h, d) => new T.BoxGeometry(w, h, d).translate(0, h / 2, 0);
    const tank = (r, h) => new T.CylinderGeometry(r, r, h, 14).translate(0, h / 2, 0);
    const fill = new T.MeshBasicMaterial({ color: 0x050c14, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const wire = new T.LineBasicMaterial({ color: 0x55cfe8, transparent: true, opacity: 0.85 });
    const mirror = new T.LineBasicMaterial({ color: 0x3aa4bd, transparent: true, opacity: 0.5 });
    const buildings = [];
    const build = (geo, x, z, turn, born, sinks) => {
      const box = new T.Group(), edges = new T.EdgesGeometry(geo, 20);
      const twin = new T.LineSegments(edges, mirror); twin.scale.y = -1;
      box.add(new T.Mesh(geo, fill), new T.LineSegments(edges, wire), twin);
      box.position.set(x, 0, z); box.rotation.y = turn; box.visible = false;
      scene.add(box); buildings.push({ box, born, sinks });
    };

    // Caso EDI: la línea sale de la última estación, cruza la puerta y se abre a nueve socios
    const LANE = -6.2, GATE = 34;
    const link = route([v(12.7, LANE), v(24, LANE), v(GATE, LANE)]);
    const showLink = rail(link, AQUA, 90);
    const ghostMat = new T.LineDashedMaterial({ color: 0x6fb6c8, transparent: true, opacity: 0, dashSize: 0.5, gapSize: 0.7 });
    const ghost = (path) => { const l = new T.Line(new T.BufferGeometry().setFromPoints(path.getSpacedPoints(80)), ghostMat); l.computeLineDistances(); scene.add(l); };
    ghost(link);
    const partners = Array.from({ length: 9 }, (_, i) => {
      const k = i - 4, dz = k * 4.2, z = LANE + dz, x = 62 - Math.abs(k) * 1.6, turn = 37 + (4 - Math.abs(k)) * 1.2;
      const path = route(k ? [v(GATE, LANE), v(turn, LANE), v(turn + Math.abs(dz), z), v(x - 1.1, z)] : [v(GATE, LANE), v(48, LANE), v(x - 1.1, z)]);
      const h = 4.6 + ((i * 37) % 9) * 0.45, box = new T.Group(), geo = new T.BoxGeometry(1.7, h, 1.7, 1, 4, 1).translate(0, h / 2, 0);
      const edge = new T.LineBasicMaterial({ color: 0x2b4a58, transparent: true });
      const levels = [];
      for (let y = 0; y <= h; y += h / 6) for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]].map((c, n, all) => [c, all[(n + 1) % 4]])) levels.push(new T.Vector3(a[0] * 0.85, y, a[1] * 0.85), new T.Vector3(b[0] * 0.85, y, b[1] * 0.85));
      box.add(new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x050c14, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })),
        new T.LineSegments(new T.EdgesGeometry(geo), edge), new T.LineSegments(new T.BufferGeometry().setFromPoints(levels), edge));
      box.position.set(x, 0, z); scene.add(box);
      const beacon = flare(AQUA, 4.2, 0); beacon.position.set(x, h + 0.2, z);
      const foot = flare(AQUA, 5, 0); foot.position.set(x - 1, 0.3, z);
      ghost(path);
      return { path, show: rail(path, AQUA, 80), edge, beacon, foot, order: Math.abs(k) * 2 - (k < 0 ? 1 : 0), packet: null };
    });
    const doorMat = new T.MeshBasicMaterial({ color: AMBER });
    const door = Array.from({ length: 4 }, (_, i) => {
      const w = 5.4 - i * 0.7, h = 4.2 - i * 0.5, g = new T.Group();
      const bar = (sy, sz, y, z) => { const m = new T.Mesh(new T.BoxGeometry(0.06, sy, sz), doorMat); m.position.set(0, y, z); g.add(m); };
      bar(h, 0.06, h / 2, -w / 2); bar(h, 0.06, h / 2, w / 2); bar(0.06, w, h, 0);
      g.position.set(GATE - 1.8 + i * 1.2, 0, LANE); scene.add(g); return g;
    });
    // Mensajes: llegan en un formato y salen de la puerta en otro
    const raw = new T.LineBasicMaterial({ color: 0xffffff }), ready = new T.LineBasicMaterial({ color: 0xffd27a });
    const packet = (geo, mat) => { const m = new T.LineSegments(new T.EdgesGeometry(geo), mat); m.visible = false; scene.add(m); return m; };
    const inbound = Array.from({ length: 5 }, () => packet(new T.OctahedronGeometry(0.42), raw));
    partners.forEach((q) => { q.packet = packet(new T.BoxGeometry(0.55, 0.55, 0.55), ready); });

    // Caso abapGit: la línea de IA baja a una calle nueva
    const ROAD = 22;
    const toRoad = route([v(12.7, 6.2), v(16, 6.2), v(ROAD, 12.2), v(ROAD, 54.3)]);
    const showRoad = rail(toRoad, AMBER, 110);
    const street = route([v(ROAD, 73.7), v(ROAD, 90), v(ROAD, 116)]);
    const showStreet = rail(street, AQUA, 80);
    // Ramas de desarrollo que salen de SAP y se integran en GitHub
    const forks = [0, 2.6, -2.6, 4.8, -4.8].map((dx, i) => {
      const a = 57.7, b = 70.3, w = Math.abs(dx);
      const path = dx ? route([v(ROAD, a), v(ROAD, a + 0.9), v(ROAD + dx, a + 0.9 + w), v(ROAD + dx, b - 0.9 - w), v(ROAD, b - 0.9), v(ROAD, b)], [0.4, 0.4, 0.4, 0.4]) : route([v(ROAD, a), v(ROAD, 64), v(ROAD, b)]);
      const dots = [0.34, 0.5, 0.66].map((k) => { const m = new T.Mesh(new T.SphereGeometry(0.17, 14, 10), new T.MeshBasicMaterial({ color: i % 2 ? 0xffd27a : 0xffffff })); m.position.copy(path.getPointAt(k)).setY(0.24); scene.add(m); return { m, k }; });
      return { path, show: rail(path, i % 2 ? AMBER : AQUA, 60), dots, spark: flare(0xffffff, 1.3, 0) };
    });

    const samples = [];
    for (const q of [{ path: link }, { path: toRoad }, ...partners]) for (let i = 0; i <= 40; i++) samples.push(q.path.getPointAt(i / 40));
    for (let i = 0; i <= 260; i++) samples.push(main.getPointAt(i / 260));
    branches.forEach((b) => { for (let i = 0; i <= 40; i++) samples.push(b.path.getPointAt(i / 40)); });
    const clear = (x, z, r) => samples.every((p) => (p.x - x) ** 2 + (p.z - z) ** 2 > r * r);
    const taken = [];
    const free = (x, z, r) => taken.every((t) => (t.x - x) ** 2 + (t.z - z) ** 2 > (t.r + r) ** 2);
    const shape = (h) => {
      const k = rnd();
      if (k < 0.34) { const w = 3 + rnd() * 2.4; return { r: w * 0.72, geo: sawtooth(w, h, 2.6 + rnd() * 2) }; }
      if (k < 0.5) { const r = 0.7 + rnd() * 0.7; return { r: r + 0.2, geo: tank(r, h * 1.1) }; }
      const w = 1.6 + rnd() * 2.2, d = 1.6 + rnd() * 2.2; return { r: Math.hypot(w, d) / 2, geo: block(w, h, d) };
    };
    // Naves a los lados del recorrido: aparecen cuando pasa la luz
    for (const row of small ? [0, 1] : [0, 1, 2]) for (let l = 4; l < mainLen - 17; l += 2.3) for (const side of [-1, 1]) {
      const u = l / mainLen, p = main.getPointAt(u), d = main.getTangentAt(u);
      const s = shape(1.2 + row * 0.9 + rnd() * rnd() * (4 + row * 5)), off = 2 + s.r + row * 5.5 + rnd() * 2;
      const x = p.x - d.z * side * off, z = p.z + d.x * side * off;
      if (!clear(x, z, s.r + 1.5) || !free(x, z, s.r * 0.86)) continue;
      taken.push({ x, z, r: s.r }); build(s.geo, x, z, Math.atan2(d.x, d.z), u, true);
    }
    // Conjunto bajo alrededor del mapa
    for (let i = 0; i < (small ? 90 : 170); i++) {
      const x = -14.5 + rnd() * 41, z = -17 + rnd() * 34, s = shape(0.5 + rnd() * 1.3);
      if (!clear(x, z, s.r + 1.5) || !free(x, z, s.r + 0.3) || Math.hypot(x, z) < 4.4 + s.r) continue;
      if (Math.abs(Math.abs(x) - 10) < 3.4 + s.r && Math.abs(z) > 5.5 && Math.abs(z) < 9.6 + s.r) continue; // deja aire a los rótulos
      taken.push({ x, z, r: s.r }); build(s.geo, x, z, rnd() < 0.5 ? 0 : Math.PI / 2, 2 + (x + 14.5) / 41, false);
    }
    // Bodegas bajas entre la planta y los socios
    for (let i = 0; i < (small ? 70 : 150); i++) {
      const x = 15 + rnd() * 52, z = -36 + rnd() * 62, s = shape(0.5 + rnd() * 1.6);
      if (!clear(x, z, s.r + 1.3) || !free(x, z, s.r + 0.3)) continue;
      taken.push({ x, z, r: s.r }); build(s.geo, x, z, rnd() < 0.5 ? 0 : Math.PI / 2, 3, false);
    }
    // La obra lenta: un edificio que sube piso por piso, con su grúa
    const site = new T.Group(); site.position.set(ROAD + 4.6, 0, 46); scene.add(site);
    const FLOORS = 9, floors = Array.from({ length: FLOORS }, (_, i) => {
      const g = new T.Group(), geo = new T.BoxGeometry(3.4, 0.86, 3.4);
      g.add(new T.Mesh(geo, fill), new T.LineSegments(new T.EdgesGeometry(geo), wire)); g.position.y = 0.44 + i * 0.9; site.add(g); return g;
    });
    const bars = (pairs) => new T.LineSegments(new T.BufferGeometry().setFromPoints(pairs.map(([x, y, z]) => new T.Vector3(x, y, z))), new T.LineBasicMaterial({ color: 0xffc65c }));
    const mast = [], jib = [];
    for (let y = 0; y < 11; y++) mast.push([-0.3, y, 0], [-0.3, y + 1, 0], [0.3, y, 0], [0.3, y + 1, 0], [-0.3, y, 0], [0.3, y + 1, 0]);
    for (let x = -2; x < 6; x++) jib.push([x, 0, 0], [x + 1, 0, 0], [x, 0.5, 0], [x + 1, 0.5, 0], [x, 0, 0], [x + 1, 0.5, 0]);
    jib.push([0, 0.5, 0], [0, 1.7, 0], [0, 1.7, 0], [6, 0.5, 0], [0, 1.7, 0], [-2, 0.5, 0], [4.4, 0, 0], [4.4, -2.6, 0]);
    const crane = new T.Group(), arm = bars(jib); arm.position.y = 11; crane.add(bars(mast), arm); crane.position.set(2.7, 0, 0.8); site.add(crane);
    // Terrenos en espera
    const lotMat = new T.LineDashedMaterial({ color: 0x86d7ea, transparent: true, opacity: 0, dashSize: 0.35, gapSize: 0.3 });
    for (let i = 0; i < 5; i++) for (const side of [-1, 1]) {
      if (side > 0 && i === 1) continue;
      const x = ROAD + side * 4.6, z = 40.4 + i * 5.6, a = 1.7;
      if (z > 53) continue;
      const l = new T.Line(new T.BufferGeometry().setFromPoints([[-a, -a], [a, -a], [a, a], [-a, a], [-a, -a], [a, a]].map(([dx, dz]) => new T.Vector3(x + dx, 0.06, z + dz))), lotMat);
      l.computeLineDistances(); scene.add(l);
    }
    // La calle que se levanta en segundos
    for (let i = 0; i < 11; i++) for (const side of [-1, 1]) for (const row of small ? [0] : [0, 1]) {
      const h = 2.6 + row * 2.6 + rnd() * (4 + row * 3), k = rnd(), z = 77.5 + i * 3.7 + row * 1.2;
      const geo = k < 0.3 ? sawtooth(3, h * 0.7, 3) : block(2.4 + rnd() * 0.9, h, 2.3 + rnd() * 0.8);
      build(geo, ROAD + side * (4.4 + row * 4.6), z, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0, false);
      buildings[buildings.length - 1].wave = (z - 77.5) / 40 + row * 0.05;
    }
    for (let i = 0; i < (small ? 40 : 80); i++) {
      const x = -8 + rnd() * 62, z = 30 + rnd() * 84, s = shape(0.5 + rnd() * 1.8);
      if (Math.abs(x - ROAD) < 13 + s.r || !free(x, z, s.r + 0.3)) continue;
      taken.push({ x, z, r: s.r }); build(s.geo, x, z, 0, 3, false);
    }
    // Seriales: dos hilos separados que se trenzan en uno
    const strand = (side, color) => {
      const c = new T.Curve();
      c.getPoint = (u, out = new T.Vector3()) => {
        const near = smooth((u - 0.12) / 0.36), join = smooth((u - 0.74) / 0.16), a = Math.max(0, u - 0.4) * 34;
        const rad = (9 * (1 - near) + 1.15 * near) * (1 - join) + 0.02;
        return out.set(ROAD + Math.cos(a) * rad * side, 1.6 + Math.sin(a) * rad * side, 117 + u * 46);
      };
      const mesh = new T.Mesh(new T.TubeGeometry(c, 420, small ? 0.13 : 0.1, 6), new T.MeshBasicMaterial({ color })); scene.add(mesh);
      const plates = Array.from({ length: 5 }, () => { const m = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1.05, 0.62, 0.05)), new T.LineBasicMaterial({ color: 0xffffff })); scene.add(m); return m; });
      return { c, mesh, plates };
    };
    const strands = [strand(-1, AMBER), strand(1, AQUA)];

    // Apps y web: torre a medio construir
    const appsRoad = route([v(-12.7, 6.2), v(-16, 6.2), v(-22, 12.2), v(-22, 37)]);
    const showApps = rail(appsRoad, AQUA, 80);
    const works = new T.Group(); works.position.set(-22, 0, 41); scene.add(works);
    const dimWire = new T.LineBasicMaterial({ color: 0x4aa9be });
    const planMat = new T.LineDashedMaterial({ color: 0x86d7ea, transparent: true, opacity: 0.55, dashSize: 0.3, gapSize: 0.28 });
    const screens = [];
    for (let i = 0; i < 9; i++) {
      const geo = new T.EdgesGeometry(new T.BoxGeometry(4, 1.16, 4)), done = i < 5;
      const l = new T.LineSegments(geo, done ? dimWire : planMat); if (!done) l.computeLineDistances();
      l.position.y = 0.6 + i * 1.22; works.add(l);
      if (done) {
        const m = new T.Mesh(new T.BoxGeometry(3.98, 1.14, 3.98), fill); m.position.y = l.position.y; works.add(m);
        for (const x of [-1.2, 0, 1.2]) { const w = new T.Mesh(new T.PlaneGeometry(0.85, 0.6), new T.MeshBasicMaterial({ color: AQUA, transparent: true, opacity: 0.1 })); w.position.set(x, l.position.y, -2.02); w.rotation.y = Math.PI; works.add(w); screens.push(w); }
      }
    }
    const crane2 = new T.Group(), arm2 = bars(jib); arm2.position.y = 11; const mast2 = bars(mast); crane2.add(mast2, arm2); crane2.scale.setScalar(1.28); crane2.position.set(4.2, 0, 1); works.add(crane2);

    // API: la planta de un lado, nueve áreas de SAP del otro y una sola entrada
    const api = new T.Group(); scene.add(api);
    const DOOR = -34, ENTRY = -52;
    const put = (geo, x, z, turn = 0) => { const g = new T.Group(); g.add(new T.Mesh(geo, fill), new T.LineSegments(new T.EdgesGeometry(geo, 20), wire)); g.position.set(x, 0, z); g.rotation.y = turn; api.add(g); };
    [[sawtooth(6, 4.4, 5), -66, -6.2], [sawtooth(5, 3.4, 5), -66.5, -14], [sawtooth(5, 3.8, 5), -66, 2.4], [tank(1.3, 5.4), -71.5, -10.4], [tank(1.3, 4.6), -71.5, -2], [block(3, 7.6, 3), -73, -17], [block(3.4, 6, 3.4), -73, 5.4], [tank(1, 3.4), -62.4, 7.6]].forEach(([g, x, z]) => put(g, x, z, Math.PI / 2));
    const coreMat = new T.LineBasicMaterial({ color: 0x2f7284 }), ringPts = (rad, y) => Array.from({ length: 41 }, (_, i) => new T.Vector3(Math.cos(i / 20 * Math.PI) * rad, y, Math.sin(i / 20 * Math.PI) * rad));
    const core = new T.Group(); core.position.set(-27.5, 0, LANE);
    core.add(new T.Mesh(tank(4, 8.6), fill)); for (let y = 0; y <= 8.6; y += 0.86) core.add(new T.Line(new T.BufferGeometry().setFromPoints(ringPts(4.02, y)), coreMat)); api.add(core);
    const coreGlow = flare(AQUA, 17, 0); coreGlow.position.set(-29, 4.4, LANE);
    const areas = Array.from({ length: 9 }, (_, i) => {
      const k = i - 4, dz = k * 3.4, z = LANE + dz, turn = -49.6 + (4 - Math.abs(k)) * 0.5;
      const path = route(k ? [v(ENTRY + 1.5, LANE), v(turn, LANE), v(turn + Math.abs(dz), z), v(DOOR, z)] : [v(ENTRY + 1.5, LANE), v(-44, LANE), v(DOOR, z)], [0.6, 0.6]);
      const mat = new T.MeshBasicMaterial({ color: 0x2b5a68 }), frameBox = new T.Group();
      const edge = (sy, sz, y, zz) => { const m = new T.Mesh(new T.BoxGeometry(0.09, sy, sz), mat); m.position.set(0, y, zz); frameBox.add(m); };
      edge(4.6, 0.09, 2.3, -1.3); edge(4.6, 0.09, 2.3, 1.3); edge(0.09, 2.69, 4.6, 0); frameBox.position.set(DOOR, 0, z); api.add(frameBox);
      const leaf = new T.Group(), lg = new T.BoxGeometry(0.06, 4.5, 2.5, 1, 6, 1).translate(0, -2.25, 0), slats = [];
      for (let y = 0; y <= 4.5; y += 0.5) slats.push(new T.Vector3(-0.05, -y, -1.25), new T.Vector3(-0.05, -y, 1.25));
      leaf.add(new T.Mesh(lg, fill), new T.LineSegments(new T.BufferGeometry().setFromPoints(slats), new T.LineBasicMaterial({ color: 0x3c8496 }))); leaf.position.set(DOOR + 0.1, 4.55, z); api.add(leaf);
      const box = (color) => { const m = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(0.5, 0.5, 0.5)), new T.LineBasicMaterial({ color })); scene.add(m); return m; };
      return { path, show: rail(path, AQUA, 60), mat, leaf, out: box(0xffd27a), back: box(0xffffff), order: Math.abs(k) * 2 - (k < 0 ? 1 : 0) };
    });
    const feed = route([v(-62.6, LANE), v(-58, LANE), v(ENTRY - 1.5, LANE)]), showFeed = rail(feed, AMBER, 30);
    const spur = route([v(-23.4, LANE), v(-18, LANE), v(-12.7, LANE)]), showSpur = rail(spur, AQUA, 30);
    // Antes: rutas improvisadas que no llegan
    const oldMat = new T.LineDashedMaterial({ color: 0xffb98a, transparent: true, opacity: 0, dashSize: 0.45, gapSize: 0.5 });
    const sheetGeo = new T.BufferGeometry().setFromPoints([[-0.3, 0], [0.3, 0], [0.3, 0], [0.3, 0.6], [0.3, 0.6], [0.1, 0.8], [0.1, 0.8], [-0.3, 0.8], [-0.3, 0.8], [-0.3, 0], [0.1, 0.8], [0.1, 0.6], [0.1, 0.6], [0.3, 0.6], [-0.18, 0.44], [0.18, 0.44], [-0.18, 0.3], [0.18, 0.3], [-0.18, 0.16], [0.06, 0.16]].map(([x, y]) => new T.Vector3(x, y, 0)));
    const old = [[-13, -19], [-9, 3.6], [-2, -9.6], [3, 4], [6.4, -16.2]].map(([z0, z1], i) => {
      const path = route([v(-62, z0), v(-55 + i, z0), v(-50 + i * 1.4, z0 + (z1 - z0) * 0.4 + (i % 2 ? 3 : -3)), v(-42, z1), v(DOOR - 1, z1)], [0.5, 0.5, 0.5]);
      const l = new T.Line(new T.BufferGeometry().setFromPoints(path.getSpacedPoints(90)), oldMat); l.computeLineDistances(); api.add(l);
      const sheet = new T.LineSegments(sheetGeo, new T.LineBasicMaterial({ color: 0xffe2cc, transparent: true })); api.add(sheet); return { path, sheet };
    });

    // Pórticos sobre la vía: la cámara pasa por debajo
    const frameMat = new T.MeshBasicMaterial({ color: 0x9df1ff });
    const gates = [0.17, 0.26, 0.345, 0.5, 0.585, 0.67, 0.755, 0.83].map((u) => {
      const p = main.getPointAt(u), d = main.getTangentAt(u), box = new T.Group();
      const bar = (w, h, x, y) => { const m = new T.Mesh(new T.BoxGeometry(w, h, 0.05), frameMat); m.position.set(x, y, 0); box.add(m); };
      bar(0.05, 3.4, -2.3, 1.7); bar(0.05, 3.4, 2.3, 1.7); bar(4.65, 0.05, 0, 3.4);
      box.position.set(p.x, 0, p.z); box.rotation.y = Math.atan2(d.x, d.z); scene.add(box);
      return { box, u };
    });

    // Estaciones y centro
    const ring = (x, z, r, w, color = 0xffffff) => {
      const m = new T.Mesh(new T.TorusGeometry(r, small ? w * 1.6 : w, 10, 56), new T.MeshBasicMaterial({ color }));
      m.rotation.x = Math.PI / 2; m.position.set(x, 0.16, z);
      const disc = new T.Mesh(new T.CircleGeometry(r, 40), new T.MeshBasicMaterial({ color: NIGHT }));
      disc.rotation.x = -Math.PI / 2; disc.position.set(x, 0.24, z); const o = new T.Group(); o.add(m, disc); scene.add(o); return o;
    };
    const stations = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const x of [6.5, 12.2]) {
      stations.push({ o: ring(sx * x, sz * 6.2, 0.52, 0.09), x: sx * x, z: sz * 6.2, at: sx < 0 && sz < 0 ? RIDE - 0.5 + (12.2 - x) * -0.05 : RIDE + 0.55 + (x - 6.5) * 0.06 });
    }
    const centre = ring(0, 0, 2.5, 0.13, AQUA);
    const ports = [ring(ROAD, 56, 1.7, 0.1, AQUA), ring(ROAD, 72, 1.7, 0.1, AMBER)], entry = ring(ENTRY, LANE, 1.5, 0.11, AMBER);
    const shock = new T.Mesh(new T.RingGeometry(0.96, 1, 90), new T.MeshBasicMaterial({ color: AQUA, side: T.DoubleSide, ...add }));
    shock.rotation.x = -Math.PI / 2; shock.position.y = 0.05; scene.add(shock);

    const head = flare(0xffffff, 0.7), halo = flare(AQUA, 3.6, 0.3), hubGlow = flare(AQUA, 9, 0);
    const pulses = [{ path: main, a: 1 - 14 / mainLen, b: 1, color: AQUA }, ...branches.map((b, i) => ({ path: b.path, a: i === 2 ? 0 : 1, b: i === 2 ? 1 : 0, color: b.color }))]
      .map((p, i) => ({ ...p, s: flare(p.color === AMBER ? 0xffe0a0 : 0xffffff, 1.25), k: i * 0.27 }));

    // Polvo de luz
    const dust = new Float32Array((small ? 260 : 600) * 3);
    for (let i = 0; i < dust.length; i += 3) { dust[i] = -110 + rnd() * 140; dust[i + 1] = 0.4 + rnd() * 12; dust[i + 2] = -34 + rnd() * 68; }
    const dustGeo = new T.BufferGeometry(); dustGeo.setAttribute('position', new T.BufferAttribute(dust, 3));
    scene.add(new T.Points(dustGeo, new T.PointsMaterial({ map: glow, color: 0x8fe9ff, size: 0.16, opacity: 0.55, ...add })));

    // Composición con brillo
    const gl2 = renderer.capabilities.isWebGL2;
    const Target = gl2 && !small ? T.WebGLMultisampleRenderTarget : T.WebGLRenderTarget;
    const composer = new T.EffectComposer(renderer, /* stencil: obliga a usar profundidad de 24 bits */ new Target(256, 256, { type: T.HalfFloatType, format: T.RGBAFormat, stencilBuffer: true }));
    composer.addPass(new T.RenderPass(scene, camera));
    const bloom = new T.UnrealBloomPass(new T.Vector2(256, 256), 0.7, 0.5, 0.16);
    [bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical].forEach((x) => { x.texture.type = T.HalfFloatType; });
    // Un solo programa de desenfoque para los cinco niveles (el original compila cinco):
    // mismas proporciones gaussianas, leyendo los píxeles de dos en dos.
    const blurShader = {
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D colorTexture; uniform vec2 texSize, direction; uniform float centre, offsets[5], weights[5];
        void main(){ vec3 c = texture2D(colorTexture, vUv).rgb * centre;
          for (int i = 0; i < 5; i++) { vec2 o = direction / texSize * offsets[i]; c += (texture2D(colorTexture, vUv + o).rgb + texture2D(colorTexture, vUv - o).rgb) * weights[i]; }
          gl_FragColor = vec4(c, 1.0); }`,
    };
    bloom.separableBlurMaterials = bloom.separableBlurMaterials.map((old, level) => {
      const radius = 3 + level * 2, w = Array.from({ length: 12 }, (_, i) => (i < radius ? Math.exp((-0.5 * i * i) / (radius * radius)) : 0));
      const total = w[0] + 2 * w.slice(1).reduce((a, b) => a + b, 0), offsets = [], weights = [];
      for (let i = 1; i < 11; i += 2) { const pair = w[i] + w[i + 1]; weights.push(pair / total); offsets.push(pair ? i + w[i + 1] / pair : 0); }
      const { texSize } = old.uniforms; old.dispose();
      return new T.ShaderMaterial({ ...blurShader, uniforms: { colorTexture: { value: null }, texSize, direction: { value: new T.Vector2(0.5, 0.5) }, centre: { value: w[0] / total }, offsets: { value: offsets }, weights: { value: weights } } });
    });
    composer.addPass(bloom);
    // Grano casi invisible: evita bandas en los degradados oscuros
    composer.addPass(new T.ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse;
        float n(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
        void main(){ vec4 c = texture2D(tDiffuse, vUv); gl_FragColor = vec4(c.rgb + (n(gl_FragCoord.xy) - 0.5) * 0.012, 1.0); }`,
    }));

    let W = 1, H = 1, S = 1, tall = 0, cx = 0, cy = 0, dist = 40, dpr = small ? Math.min(devicePixelRatio, 2) : Math.min(Math.max(devicePixelRatio, 1.25), 1.5);
    const SPARE = 90;
    const resize = () => {
      // En celular la barra del navegador aparece y desaparece: el lienzo mide de más y no cambia con ella
      if (small) { if (view.clientWidth !== W) tall = 0; tall = Math.max(tall, innerHeight); view.style.height = `${tall + SPARE}px`; }
      W = view.clientWidth; H = view.clientHeight; S = small ? W * 1.75 : H; // S: alto de referencia del encuadre
      renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
      composer.setPixelRatio(dpr); composer.setSize(W, H);
      camera.aspect = W / S;
      // El centro 3D cae justo donde está el mapa SVG, en cualquier pantalla.
      const box = svgMap.getBoundingClientRect(), base = stage.getBoundingClientRect();
      cx = box.left - base.left + box.width / 2; cy = box.top - base.top + box.height / 2;
      dist = (25.5 * S) / (2 * Math.tan((FOV * Math.PI) / 360) * box.width);
    };

    const eye = new T.Vector3(), goal = new T.Vector3(), tmp = new T.Vector3(), v1 = new T.Vector3(), v2 = new T.Vector3();
    // Una toma por estación: problema, solución y resultado
    const POSES = [
      { eye: v(8.4, -7.7, 1.05), goal: v(40, -5.4, 3.4), fov: 54 },
      { eye: v(24.6, -10.4, 1.35), goal: v(35.5, -5.9, 2.1), fov: 52 },
      { eye: v(17.5, 10, 18.5), goal: v(50, -3.6, 0.5), fov: 50, far: 1.7 },
      { eye: v(20.6, 33.5, 1.5), goal: v(24.6, 47, 4.6), fov: 56, far: 1.5 },
      { eye: v(9.4, 51.5, 10.8), goal: v(21.4, 64.2, 0), fov: 48, far: 2.15 },
      { eye: v(21.1, 74.6, 1.15), goal: v(22.6, 92, 3), fov: 64, m: { eye: v(19.7, 74.6, 3.4), goal: v(22.3, 93, 1.6), glow: 0.4 } },
      { eye: v(20.6, 112.5, 5), goal: v(24.6, 138, 1.4), fov: 56, far: 1.25, m: { eye: v(21.4, 108, 6), goal: v(22.3, 138, 1) } },
      { eye: v(-14.6, 24.5, 2), goal: v(-21, 41, 6.4), fov: 56, lift: 15, far: 1.35 },
      { eye: v(-60.4, -12.4, 1.5), goal: v(-34, -6.8, 3.2), fov: 58, lift: 24 },
      { eye: v(-61, 9.5, 11.5), goal: v(-44.5, -7, 0.6), fov: 54, far: 1.5, glow: 0.45, m: { eye: v(-70, 13, 19), goal: v(-43, -6.6, 0) } },
      { eye: v(-44.6, -1.8, 1.5), goal: v(-31, -8, 3.3), fov: 62, glow: 0.3, m: { eye: v(-53, 7, 7.5), goal: v(-32.5, -6.4, 2.6) } },
      { eye: v(-4, 74, 66), goal: v(-4, 4, 0), fov: 58, fog: 0.0042, far: 1.35, m: { eye: v(-4, 118, 185), goal: v(-4, 16, 0), fog: 0.0022 } },
    ];
    if (small) for (const q of POSES) if (q.m) Object.assign(q, { far: 1 }, q.m);
    let trip = 0, roll = 0, snap = true;
    const at = (len) => main.getPointAt(clamp(len / mainLen));
    let px = 0, py = 0, mx = 0, my = 0;
    if (!calm && matchMedia('(hover:hover)').matches) hero.addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });

    const GLARE = small ? 0.55 : 0.7, wayA = new T.Vector3(), wayB = new T.Vector3();
    /** Gira la mirada de la toma a hacia el destino de b por el lado de la ciudad, nunca por el vacío. */
    const look = (a, b, g) => {
      wayA.copy(a.goal).sub(a.eye); wayB.copy(b.goal).sub(eye);
      const y0 = Math.atan2(wayA.x, wayA.z), turn = (Math.atan2(wayB.x, wayB.z) - y0 + Math.PI * 4) % (Math.PI * 2);
      const e0 = Math.asin(wayA.y / wayA.length()), e1 = Math.asin(wayB.y / wayB.length()), yaw = y0 + turn * g, el = e0 + (e1 - e0) * g;
      goal.set(Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)).multiplyScalar(20).add(eye);
    };

    /** Dibuja el instante t (en segundos) de la secuencia. */
    const frame = (t) => {
      const ride = clamp(t / RIDE), u = 0.035 + 0.965 * (0.22 * ride + 0.78 * smooth(ride)), len = u * mainLen;
      const rise = smooth((t - RIDE + 0.55) / (RISE + 0.1)), idle = Math.max(0, t - END);
      const tail = 1 - 12.2 / mainLen - 2.6 / mainLen;
      showMain(rise * tail, u);

      const p = main.getPointAt(u);
      head.position.copy(p); halo.position.copy(p);
      const on = 1 - clamp((t - RIDE) / 0.35);
      head.material.opacity = on; halo.material.opacity = on * 0.3;

      for (const b of buildings) {
        if (b.wave !== undefined) { const h = easeOut((trip - 5.12 - b.wave * 0.62) / 0.16); b.box.visible = h > 0.004; b.box.scale.y = Math.max(h, 0.001); continue; }
        const age = b.born <= 1 ? ((u - b.born) * mainLen + 34) / 17 : (t - (RIDE - 2.1) - (b.born - 2) * 1.9) * 1.3;
        const h = easeOut(age) * (b.sinks ? 1 - smooth(rise * 1.6) : 1);
        b.box.visible = h > 0.004; b.box.scale.y = Math.max(h, 0.001);
      }
      for (const g of gates) g.box.visible = u > g.u - 0.14 && rise < 0.35;

      const burst = t - RIDE;
      branches.forEach((b, i) => b.show(0, easeOut((burst - 0.08 - i * 0.12) / 1.25)));
      for (const s of stations) s.o.scale.setScalar(Math.max(0.001, easeOut((t - s.at) / 0.5)));
      centre.scale.setScalar(Math.max(0.001, easeOut(burst / 0.55)));
      shock.visible = burst > 0 && burst < 1.9; shock.scale.setScalar(1 + easeOut(burst / 1.9) * 26); shock.material.opacity = 0.9 * (1 - clamp(burst / 1.9));
      hubGlow.position.set(0, 0.6, 0);
      hubGlow.material.opacity = burst < 0 ? 0 : 0.12 + 0.3 * Math.exp(-burst * 2.2) + 0.03 * Math.sin(t * 1.7);
      for (const o of pulses) {
        const k = ((idle * 0.24 + o.k) % 1); o.s.visible = idle > 0;
        o.s.position.copy(o.path.getPointAt(o.a + (o.b - o.a) * k)); o.s.material.opacity = Math.sin(k * Math.PI);
      }

      // Caso EDI, según el avance del scroll
      ghostMat.opacity = 0.5 * smooth((trip - 0.25) * 2);
      showLink(0, smooth((trip - 1.05) / 0.75));
      door.forEach((d, i) => { const h = easeOut((trip - 1.2 - i * 0.12) / 0.4); d.visible = h > 0.01; d.scale.y = Math.max(h, 0.001); });
      let lit = 0;
      for (const q of partners) {
        const grow = smooth((trip - 2.08 - q.order * 0.055) / 0.34), on9 = smooth((grow - 0.9) * 10);
        q.show(0, grow); if (grow > 0.96) lit++;
        q.edge.color.setRGB(0.17 + 0.3 * on9, 0.29 + 0.65 * on9, 0.35 + 0.65 * on9);
        q.beacon.material.opacity = on9 * (0.75 + 0.2 * Math.sin(t * 2 + q.order)); q.foot.material.opacity = on9 * 0.45;
        const m = (t * 0.3 + q.order * 0.13) % 1; q.packet.visible = grow > 0.98;
        q.packet.position.copy(q.path.getPointAt(m)).setY(0.75); q.packet.rotation.y = t;
      }
      const label = String(trip > 0.6 && !calm ? lit : 9); if (counter.textContent !== label) counter.textContent = label;
      inbound.forEach((m, i) => { const k = (t * 0.2 + i / 5) % 1; m.visible = trip > 1.5 && trip < 2.9; m.position.copy(link.getPointAt(k)).setY(0.85); m.rotation.set(t * 1.3 + i, t + i, 0); });

      // Caso abapGit
      const slow = calm ? 0.42 : (t * 0.035 + 0.25) % 1;
      showRoad(0, smooth((trip - 3.1) / 0.75)); lotMat.opacity = 0.75 * smooth((trip - 3.4) * 2.2);
      site.visible = trip > 3.2; arm.rotation.y = calm ? 0.6 : Math.sin(t * 0.25) * 1.1 + 2.6;
      floors.forEach((f, i) => { const h = clamp(slow * (FLOORS + 1) - i); f.visible = h > 0.02; f.scale.y = Math.max(h, 0.001); f.position.y = 0.9 * i + 0.44 * h; });
      ports.forEach((o, i) => o.scale.setScalar(Math.max(0.001, easeOut((trip - 4.1 - i * 0.3) / 0.3))));
      forks.forEach((q, i) => {
        const grow = smooth((trip - 4.28 - i * 0.07) / 0.42); q.show(0, grow);
        q.dots.forEach((d) => d.m.scale.setScalar(Math.max(0.001, clamp((grow - d.k) * 8))));
        const k = (t * 0.32 + i * 0.21) % 1; q.spark.position.copy(q.path.getPointAt(k)); q.spark.material.opacity = grow > 0.98 ? Math.sin(k * Math.PI) : 0;
      });
      showStreet(0, smooth((trip - 5.05) / 0.7));

      // Seriales
      const weave = smooth((trip - 5.95) / 0.95);
      for (const q of strands) {
        q.mesh.geometry.setDrawRange(0, Math.round(weave * 420) * 36);
        q.plates.forEach((m, i) => { const k = (t * 0.075 + i / 5) % 1; m.visible = weave > 0.98 && k < 0.86 && trip < 7.8; q.c.getPoint(k, m.position); m.position.y += 0.55; });
      }
      // Apps y web, en obra
      showApps(0, smooth((trip - 6.9) / 0.8)); works.visible = trip > 6.7; arm2.rotation.y = calm ? 2.4 : 2.4 + Math.sin(t * 0.2) * 0.8;
      screens.forEach((w, i) => { w.material.opacity = 0.05 + 0.32 * Math.max(0, Math.sin((calm ? 1 : t) * 0.7 + i * 2.1)) ** 6; });
      // API entre MES y ERP
      api.visible = trip > 7.3; const flow = smooth((trip - 9.08) / 0.3);
      showSpur(0, api.visible ? 1 : 0); showFeed(0, flow); entry.scale.setScalar(Math.max(0.001, easeOut((trip - 9.25) / 0.25)));
      oldMat.opacity = 0.75 * smooth((trip - 8.3) * 2) * (1 - smooth((trip - 9.1) * 3));
      old.forEach((q, i) => { const k = Math.min(0.9, ((calm ? 6 : t) * 0.045 + i * 0.21) % 1.15); q.sheet.position.copy(q.path.getPointAt(k)).setY(0.3); q.sheet.rotation.y = Math.atan2(camera.position.x - q.sheet.position.x, camera.position.z - q.sheet.position.z);
        q.sheet.material.opacity = smooth((camera.position.distanceTo(q.sheet.position) - 5) / 4); q.sheet.visible = oldMat.opacity > 0.05 && q.sheet.material.opacity > 0.02; });
      let open = 0;
      for (const q of areas) {
        const grow = smooth((trip - 9.42 - q.order * 0.03) / 0.3), up = smooth((trip - 9.62 - q.order * 0.03) / 0.22); open += up / 9;
        q.show(0, grow); q.leaf.scale.y = 1 - up * 0.94; q.mat.color.setRGB(0.17 + 0.27 * up, 0.35 + 0.56 * up, 0.41 + 0.59 * up);
        const m = ((calm ? 1 : t) * 0.42 + q.order * 0.11) % 1, on1 = grow > 0.98 && api.visible;
        q.out.visible = q.back.visible = on1;
        if (on1) { q.out.position.copy(q.path.getPointAt(m)).setY(0.7); q.back.position.copy(q.path.getPointAt(1 - (m + 0.5) % 1)).setY(1.5); for (const m2 of [q.out, q.back]) m2.visible = camera.position.distanceTo(m2.position) > 4; }
      }
      coreMat.color.setRGB(0.18 + 0.25 * open, 0.45 + 0.46 * open, 0.52 + 0.48 * open); coreGlow.material.opacity = api.visible ? open * 0.3 : 0;

      // Cámara: persecución baja que sube hasta la vista de mapa
      const back = at(len - 5.6), ahead = at(Math.min(len + 6, mainLen)), bend = at(Math.min(len + 13, mainLen));
      tmp.subVectors(ahead, back); if (tmp.lengthSq() < 1) tmp.set(1, 0, 1); tmp.normalize();
      const kick = calm ? 0 : (1 - rise) * on;
      eye.set(back.x + tmp.z * 1.05, 0.66 + Math.sin(t * 31) * 0.012 * kick, back.z - tmp.x * 1.05 + Math.sin(t * 23) * 0.012 * kick);
      goal.copy(back).addScaledVector(tmp, 14).setY(0.98);
      // Se inclina hacia la curva, como una moto
      bend.sub(ahead); const lean = bend.lengthSq() > 1 ? (tmp.x * bend.z - tmp.z * bend.x) / bend.length() : 0;
      roll += (Math.max(-0.42, Math.min(0.42, lean * 0.75)) * (1 - rise) - roll) * (snap ? 1 : 0.09);
      px += (mx - px) * 0.04; py += (my - py) * 0.04;
      const swing = (calm ? 0 : Math.sin(idle * 0.22) * 0.045) + px * 0.12;
      if (rise > 0) {
        const r0 = eye.length(), mix = (m, n) => m + (n - m) * rise;
        const az = mix(Math.atan2(eye.x, eye.z), swing), el = mix(Math.asin(eye.y / r0), 0.98 + py * 0.07);
        const far = r0 * (dist / r0) ** rise; // acercamiento logarítmico: velocidad pareja
        eye.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(far);
        goal.multiplyScalar(1 - smooth(rise * 2.4));
      }
      let fov = FOV + (1 - rise) * 26, k = clamp(trip), mist = 0.0135, shine = GLARE;
      if (trip > 0) {
        // Entre estación y estación: posición, objetivo y lente
        const n = Math.min(Math.floor(trip), POSES.length - 1), f = smooth(trip - n), a = n ? POSES[n - 1] : null, b = POSES[Math.min(n, POSES.length - 1)];
        const from = (q, out) => { out.copy(q.eye).sub(q.goal).multiplyScalar(small ? q.far || 1 : 1).add(q.goal); out.y = Math.max(out.y, 1); return out; };
        if (a) { mist = a.fog || 0.0135; eye.copy(from(a, v1)); goal.copy(a.goal); fov = a.fov; shine = a.glow || GLARE; }
        if (!(n === POSES.length - 1 && trip >= POSES.length)) { eye.lerp(from(b, v2), f); goal.lerp(b.goal, n ? f : smooth((trip - n) * 1.25)); fov += (b.fov - fov) * f; eye.y += Math.sin(f * Math.PI) * (b.lift || 0); if (b.lift) look(a, b, smooth((trip - n) * 1.9)); shine += ((b.glow || GLARE) - shine) * f; mist += ((b.fog || 0.0135) - mist) * f; }
        else { eye.copy(from(b, v2)); goal.copy(b.goal); fov = b.fov; mist = b.fog || 0.0135; shine = b.glow || GLARE; }
      }
      camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(goal); camera.rotateZ(roll);
      camera.fov = fov; camera.near = Math.max(0.1, Math.min(4, (eye.y - 4) * 0.12)); scene.fog.density = Math.min(0.021, 0.62 / dist) * (1 - k) + mist * k;
      const ox = cx + ((small ? 0.5 : 0.67) * W - cx) * k, oy = cy + ((small ? 0.31 * tall : 0.5 * H) - cy) * k;
      camera.setViewOffset(W, S, W / 2 - ox, S / 2 - oy, W, H);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();

      // Una estación pegada a la cámara se vería como una mancha blanca
      if (trip > 0.2) for (const s of stations) s.o.scale.multiplyScalar(Math.max(0.001, smooth((camera.position.distanceTo(s.o.children[0].position) - 6) / 3)));
      // Los destellos ignoran la profundidad: cada grupo se apaga cuando la cámara está en otra escena
      const veil = 1 - smooth((trip - 8.2) * 3) * (1 - smooth((trip - 11.3) * 2.5));
      const map = Math.max(1 - smooth((trip - 0.1) * 4), smooth((trip - 11.2) * 2)), git = smooth((trip - 3.9) * 3) * (1 - smooth((trip - 5.2) * 3));
      for (const q of partners) for (const f of [q.beacon, q.foot]) f.material.opacity *= veil;
      for (const o of pulses) o.s.material.opacity *= map;
      for (const q of forks) q.spark.material.opacity *= git;
      hubGlow.material.opacity *= map;
      bloom.strength = shine;
      composer.render();
      control.style.opacity = 1 - smooth(trip * 6); control.style.visibility = trip > 0.16 ? 'hidden' : 'visible';
      const fade = clamp((t - END + 0.9) / 0.7) * (1 - smooth(trip * 3));
      for (const el of labels) {
        const shown = el.dataset.on ? 1 - smooth((Math.abs(trip - el.dataset.on) - 0.12) * 3.2) : fade;
        el.style.visibility = shown > 0.01 ? 'visible' : 'hidden';
        const [x, z, dx, dy, y = 0.2] = el.dataset.at.split(' ').map(Number);
        tmp.set(x, y, z).project(camera);
        el.style.opacity = shown;
        if (shown <= 0.01) continue;
        if (el.dataset.on && Math.abs(tmp.x) > 1.25) { el.style.visibility = 'hidden'; continue; }
        const w = el.offsetWidth, h = el.offsetHeight, hold = (n, max) => Math.max(8, Math.min(max, n));
        el.style.transform = `translate(${hold(((tmp.x + 1) / 2) * W + (w * dx) / 100, W - w - 8)}px,${hold(((1 - tmp.y) / 2) * H + (h * dy) / 100, H)}px)`;
      }
    };

    // Reproducción
    /** Avance del recorrido: 0 en la portada y 1, 2, 3 en el centro de cada estación. */
    const progress = () => {
      const mid = innerHeight / 2, c = anchors.map((el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2; });
      if (c[0] >= mid - 40) return 0;
      for (let i = 1; i < c.length; i++) if (c[i] > mid) return i - 1 + clamp((mid - (i === 1 ? Math.min(c[0], mid) : c[i - 1])) / (c[i] - c[i - 1]));
      return anchors.length - 1;
    };
    const narrow = matchMedia('(max-width:719px)'), cards = anchors.slice(1).map((el) => el.firstElementChild);
    /** En celular cada tarjeta espera abajo y se desvanece antes de subir sobre la escena. */
    const reveal = (where) => cards.forEach((el, i) => {
      const d = where - i - 1, gone = i === cards.length - 1 ? 0 : smooth((d - 0.18) / 0.14);
      el.style.opacity = narrow.matches ? smooth((d + 0.52) / 0.16) * (1 - gone) : '';
    });
    // Si al recargar ya había bajado, la entrada se da por vista: se queda donde estaba, sin adelantarla
    const KEY = 'portafolio-abajo';
    let below = !!location.hash, touched = false, settle = 0;
    try { const nav = performance.getEntriesByType('navigation')[0]; below = below || (nav && nav.type !== 'navigate' && sessionStorage.getItem(KEY) === '1'); } catch (e) { /* sin almacenamiento */ }
    addEventListener('pagehide', () => { try { sessionStorage.setItem(KEY, progress() > 0.05 ? '1' : '0'); } catch (e) { /* sin almacenamiento */ } });
    for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(type, () => { touched = true; }, { passive: true, once: true });
    let t = calm || below ? END : 0, last = 0, visible = true, raf = 0, slow = 0;
    const setControl = () => { control.hidden = calm; hero.dataset.play = t < END ? '1' : '0'; };
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      const gap = now - last;
      // El reloj arranca cuando el equipo ya dibuja parejo
      if (settle < 3) { settle += gap < 60 ? 1 : 0.2; last = now; return; }
      const want = progress();
      // El navegador restauró la posición por su cuenta: aparecer ahí, sin viaje
      if (!touched && want > 0.05 && (t < END || Math.abs(want - trip) > 0.02)) { seek(END); last = now; return; }
      const moving = Math.abs(want - trip) > 0.002;
      reveal(want);
      if (t > END && gap < 30 && !moving) return; // en reposo basta con ~30 cuadros por segundo
      last = now;
      const before = t, dt = Math.min(gap / 1000, 0.05);
      t += dt * (trip > 0.98 && t < END ? 4 : 1); // en los casos la entrada ya no se ve: termina de armar el mapa
      trip += (want - trip) * (1 - Math.exp(-dt * 7)); snap = false;
      if (before < END && t >= END) setControl();
      // Equipo lento: menos resolución y, si no alcanza, sin brillo
      if (gap > 55 && gap < 400) { if (++slow === 25) { dpr = Math.max(0.75, dpr * 0.65); resize(); } if (slow === 70) bloom.enabled = false; }
      frame(t);
    };
    const run = () => { cancelAnimationFrame(raf); if (!calm && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const seek = (to, where = progress()) => { t = to; trip = calm ? Math.round(where) : where; snap = true; setControl(); reveal(where); frame(t); frame(t); }; // la segunda pasada ya usa la cámara en su lugar

    control.addEventListener('click', () => { scrollTo({ top: 0, behavior: 'instant' }); seek(t < END ? END : 0); run(); });
    document.addEventListener('visibilitychange', run);
    const watcher = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }); watcher.observe(stage);
    if (calm) addEventListener('scroll', () => { if (Math.round(progress()) !== trip) seek(END); }, { passive: true });
    const sizer = new ResizeObserver(() => { resize(); frame(t); }); sizer.observe(view);
    canvas.addEventListener('webglcontextlost', () => { cancelAnimationFrame(raf); stage.classList.remove('gl'); document.documentElement.classList.remove('wait'); });

    renderer.compile(scene, camera); // todo listo antes de empezar, sin tirones a media animación
    resize(); seek(t); stage.classList.add('on'); document.documentElement.classList.remove('wait'); run();
    window.portfolioIntro = { seek, END };
  };

  // El alto del recorrido se fija ya, para que el navegador restaure bien la posición al recargar
  stage.classList.add('gl');
  // Primero se pinta la portada; después se arma la escena
  requestAnimationFrame(() => setTimeout(() => {
    try {
      start();
    } catch (e) {
      stage.classList.remove('gl'); document.documentElement.classList.remove('wait');
      console.warn('Entrada 3D no disponible:', e);
    }
  }));
}
