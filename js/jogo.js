// A tela do minijogo: desenha a corrida, escuta um botão só (tecla, mouse ou dedo) e mostra os pontos.
import { criaCena, adianta, aquece, aro } from './cena.js';
import { v } from './pista.js';
import { percurso, corrida, robo, PASSO, TEMPO, METRO } from './corrida.js';

const FOV = (36 * Math.PI) / 180, TAM = 0.92, CHAVE = 'danilo-recorde';

export function jogo({ secao, canvas, parado, textos }) {
  const $ = (s) => secao.querySelector(s), leve = Math.min(innerWidth, innerHeight) < 600;
  let cena, mapa, trechos, aros, e, bot;
  let modo = 'espera', segura = false, visivel = false, pedido = 0, antes = 0, resto = 0, tempo = 0, escala = 1, monta = 1e4, treme = 0, lado = 1;
  let cam = null, graos = [], recorde = 0;
  try { recorde = +localStorage.getItem(CHAVE) || 0; } catch { /* navegação privada */ }
  const som = criaSom();

  // montado em fatias, uma por quadro: a página continua rolando enquanto o jogo nasce
  const pausa = () => new Promise((ok) => setTimeout(ok, 20));
  let obra = null; const prepara = () => (obra ??= monte());
  async function monte() {
    const foto = fetch(canvas.dataset.piloto).then((r) => r.blob()).then((b) => createImageBitmap(b, { premultiplyAlpha: 'premultiply' })).catch((erro) => { console.warn(erro); return null; });
    await Promise.all([adianta(leve), aquece(canvas, 'canion')]); await pausa();
    try { cena = criaCena(canvas, leve, 'canion'); } catch (erro) { console.warn(erro); }
    if (!cena) { secao.classList.add('sem-jogo'); return false; }
    const c = cena; cena = null; await pausa(); mapa = percurso(); trechos = []; for (const t of mapa.T) { await pausa(); trechos.push(c.trecho(t, leve ? 0.13 : 0.1)); } await pausa(); cena = c; aros = mapa.aros.map(([x, y]) => cena.solto(aro(x, y, 0, 0.72)));
    nova(true); mede(); const im = await foto; if (im) { await pausa(); cena.piloto(im); im.close(); } await pausa(); desenha(0.016); setTimeout(() => { secao.dataset.pronto = 'sim'; }, 1000); return true;
  }
  function mede() {
    if (!cena) return; const dpr = Math.min(devicePixelRatio || 1, leve ? 2 : 1.75) * escala;
    canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr);
  }
  function nova(demo) { e = corrida(mapa, demo ? () => {} : ouve); bot = robo(mapa, 1); cam = null; graos = []; resto = 0; segura = false; }

  // ——— o que acontece na corrida vira aviso, poeira e som
  const aviso = $('.jogo-aviso');
  function diz(texto, tom = '') { const p = document.createElement('p'); p.textContent = texto; p.className = tom; aviso.append(p); while (aviso.children.length > 3) aviso.firstChild.remove(); setTimeout(() => p.remove(), 1500); }
  function poeira(n, f, onde = e.p) { for (let i = 0; i < n; i++) graos.push({ p: [onde[0] - 0.15 + (Math.random() - 0.5) * 0.4, onde[1] + 0.03, onde[2] + (Math.random() - 0.5) * 0.3], v: [e.v * 0.35 * Math.random() - f * 0.4, Math.random() * f, (Math.random() - 0.5) * f], t: 1, d: 0.9 + Math.random() * 0.9 }); }
  function ouve(tipo, ganho, extra) {
    if (tipo === 'mortal') { diz(`${extra > 1 ? textos.mortais[Math.min(extra, 3) - 2] : textos.mortal}  +${ganho}`, 'forte'); som.toca('aro', 1.5); }
    if (tipo === 'aro') { diz(`+${ganho}`); poeira(10, 1.6, [e.p[0], e.p[1] + 0.4, 0]); som.toca('aro', 1); }
    if (tipo === 'limpo') diz(`${textos.limpo}  +${ganho}`);
    if (tipo === 'queda') { diz(extra === 'vao' ? textos.vao : textos.queda, 'ruim'); treme = 1; poeira(26, 2); som.toca('queda'); }
    if (tipo === 'pouso') { treme = Math.max(treme, Math.min(0.6, extra * 0.09)); poeira(Math.min(16, 3 + (extra * 3 | 0)), 0.5 + extra * 0.12); som.toca('pouso', Math.min(1, extra / 5)); }
    if (tipo === 'salto') som.toca('salto');
    if (tipo === 'fim') termina();
  }

  async function comeca() {
    if (!(await prepara())) return;
    nova(false); guia = recorde ? null : robo(mapa, 1); dito = ''; dica.textContent = ''; modo = 'joga'; secao.dataset.modo = 'joga'; aviso.replaceChildren(); som.liga(); canvas.focus({ preventScroll: true });
    const r = secao.getBoundingClientRect(); if (Math.abs(r.top) > 4) scrollTo({ top: scrollY + r.top, behavior: parado ? 'instant' : 'smooth' });
    pede();
  }
  function termina() {
    modo = 'fim'; secao.dataset.modo = 'fim'; const novo = e.pontos > recorde; if (novo) { recorde = e.pontos; try { localStorage.setItem(CHAVE, recorde); } catch { /* sem guardar */ } }
    $('[data-fim=pontos]').textContent = e.pontos.toLocaleString(textos.lang); $('[data-fim=resumo]').textContent = textos.resumo.replace('{m}', e.metros.toLocaleString(textos.lang)).replace('{f}', e.mortais).replace('{k}', Math.round(e.topoV * METRO * 3.6 * 0.6)).replace('{r}', novo ? textos.recordeNovo : textos.recorde.replace('{p}', recorde.toLocaleString(textos.lang)));
    dispatchEvent(new CustomEvent('linha:corrida', { detail: { rastro: e.rastro, pontos: e.pontos } }));
    setTimeout(() => { if (modo === 'fim') $('.jogo-fim button').focus({ preventScroll: true }); }, 700);
  }
  function sai() { if (modo === 'joga') { modo = 'espera'; secao.dataset.modo = 'espera'; som.desliga(); nova(true); $('.jogo-inicio button').focus({ preventScroll: true }); } }

  // ——— um botão só
  const aperta = (ev) => { if (modo !== 'joga') return; ev.preventDefault(); segura = true; }, solta = () => { segura = false; };
  canvas.addEventListener('pointerdown', (ev) => { if (ev.button) return; aperta(ev); if (modo === 'joga') canvas.setPointerCapture(ev.pointerId); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) canvas.addEventListener(n, solta);
  canvas.addEventListener('contextmenu', (ev) => { if (modo === 'joga') ev.preventDefault(); });
  canvas.addEventListener('touchmove', (ev) => { if (modo === 'joga') ev.preventDefault(); }, { passive: false });
  addEventListener('keydown', (ev) => {
    if (modo !== 'joga') return;
    if (ev.key === 'Escape') { sai(); return; }
    if ([' ', 'ArrowDown', 'ArrowUp', 's', 'w'].includes(ev.key) && !(ev.target.closest?.('button') && ev.key === ' ')) { ev.preventDefault(); if (!ev.repeat) segura = true; }
  });
  addEventListener('keyup', (ev) => { if ([' ', 'ArrowDown', 'ArrowUp', 's', 'w'].includes(ev.key)) solta(); });
  addEventListener('blur', solta); document.addEventListener('visibilitychange', () => { if (document.hidden) { solta(); som.desliga(); } else if (modo === 'joga') som.liga(); });
  for (const b of secao.querySelectorAll('[data-jogar]')) b.addEventListener('click', comeca);
  $('[data-sair]').addEventListener('click', sai);
  $('[data-som]').addEventListener('click', (ev) => { const on = som.alterna(); ev.currentTarget.setAttribute('aria-pressed', on); if (modo === 'joga') som.liga(); });

  // na primeira partida de quem ainda não tem recorde, o próprio jogo diz quando segurar e quando soltar
  const dica = $('.jogo-dica'); let guia = null, dito = '', desde = 0;
  function ensina() {
    let q = ''; if (guia && e.tempo > TEMPO - 14 && !e.queda) { const s = guia(e); q = e.chao ? (s ? 'segure' : 'solte') : s ? 'gire' : e.gira > 1 ? 'solte' : ''; }
    if (q !== dito && tempo - desde > 0.22) { dito = q; desde = tempo; dica.textContent = q ? textos[q] : ''; dica.dataset.q = q; }
  }
  const placar = { pontos: $('[data-hud=pontos]'), tempo: $('[data-hud=tempo]'), combo: $('[data-hud=combo]'), barra: $('.jogo-tempo') };
  let mostrado = 0;
  function quadro(agora) {
    pedido = 0; const dt = Math.min(0.1, (agora - antes) / 1000 || 0.016); antes = agora;
    if (!(parado && modo === 'espera')) { tempo += dt; resto += dt; let n = 0; while (resto >= PASSO && n++ < 14) { e.passo(modo === 'joga' ? segura : modo === 'fim' ? false : bot(e)); resto -= PASSO; } if (n >= 14) resto = 0; }
    if (modo === 'espera' && e.fim) nova(true);
    desenha(dt);
    if (modo === 'joga') {
      ensina(); mostrado += (e.pontos - mostrado) * Math.min(1, dt * 12); placar.pontos.textContent = Math.round(mostrado).toLocaleString(textos.lang); placar.tempo.textContent = Math.ceil(e.tempo); placar.combo.textContent = e.combo > 1 ? `×${e.combo}` : ''; placar.barra.style.scale = `${e.tempo / TEMPO} 1`; som.vento(e.chao ? e.v : 0, e.v);
    } else mostrado = 0;
    mediu(dt, agora);
    if (visivel && cena && !(parado && modo === 'espera')) pede();
  }
  function desenha(dt) {
    // piloto
    const t = mapa.T[e.k], c = Math.cos(e.ang), s = Math.sin(e.ang); let P = [...e.p], T = [c, s, 0], N = [-s, c, 0], q;
    if (e.chao) {
      const B = 0.18, a = t.em(e.s - B), b = t.em(e.s + B); T = v.norm(v.sub(b.p, a.p)); P = v.mix(a.p, b.p, 0.5); N = v.norm(v.cruz(v.norm(v.mix(a.s, b.s, 0.5)), T)); P = P.map((x, i) => x + N[i] * 0.012);
      q = modo === 'fim' && e.v < 5 ? 28 + (Math.floor(tempo * 5) % 4) : e.segura ? 12 + Math.round(3 * e.carga) : N[1] < 0.6 || T[1] < -0.3 ? 13 : ((Math.floor(e.s * 4.2) % 12) + 12) % 12;
    } else q = e.gira > 2 ? 26 : e.ar < 0.25 ? 12 : e.vy < 0 && e.ar > 1.1 ? 17 : 16;
    if (e.queda > 0) { const g = (1.05 - e.queda) * 7.5, a = Math.atan2(T[1], T[0]) - Math.min(Math.PI * 2, g); T = [Math.cos(a), Math.sin(a), 0]; N = [-Math.sin(a), Math.cos(a), 0]; P[1] += 0.42 * Math.sin(Math.min(1, g / 6.28) * Math.PI); q = 17; }
    // poeira
    if (e.chao && e.v > 4.5 && Math.random() < dt * (e.segura ? 40 : 16)) poeira(1, 0.45);
    for (const g of graos) { g.t -= dt / g.d; g.v[1] -= dt * 0.7; for (let i = 0; i < 3; i++) { g.p[i] += g.v[i] * dt; g.v[i] *= 1 - dt * 1.6; } } graos = graos.filter((g) => g.t > 0).slice(-150);
    // câmera: mostra o que vem; de pé, no celular, gira para enxergar mais longe
    const a = canvas.width / canvas.height, emPe = a < 0.95, vel = e.chao ? e.v : Math.hypot(e.vx, e.vy), D = (emPe ? 9.4 : 6.0) + vel * (emPe ? 0.24 : 0.20), yaw = emPe ? -0.62 : -0.30, chao = altura(e.p[0] + vel * 0.25), meio = Math.max(chao, e.p[1] - 2.6);
    const alvo = [e.p[0] + (emPe ? 0.55 : 1.7) + vel * (emPe ? 0.02 : 0.05), (meio + e.p[1]) / 2 + (emPe ? -0.2 : 0.35), 0], k = cam ? 1 - Math.exp(-dt * 7) : 1;
    cam = cam ? { alvo: [alvo[0], cam.alvo[1] + (alvo[1] - cam.alvo[1]) * k, 0], D: cam.D + (D - cam.D) * (1 - Math.exp(-dt * 2)) } : { alvo, D };
    lado += ((modo === 'joga' ? 0 : 1) - lado) * (cam ? 1 - Math.exp(-dt * 3) : 1); treme *= Math.exp(-dt * 6); const tr = parado ? 0 : treme * 0.14, A = [cam.alvo[0] - lado * (emPe ? 0.2 : 3.4) + Math.sin(tempo * 61) * tr, cam.alvo[1] - lado * (emPe ? 1.5 : 0.2) + Math.sin(tempo * 53) * tr, 0];
    const olho = [A[0] + Math.sin(yaw) * cam.D, A[1] + (emPe ? 1.9 : 1.0) + cam.D * 0.03, Math.cos(yaw) * cam.D], x0 = olho[0] - 6, x1 = olho[0] + (emPe ? 44 : 30);
    const partes = trechos.filter((r) => r.x1 > x0 && r.x0 < x1); mapa.aros.forEach((r, i) => { if (!e.pegos.has(i) && r[0] > x0 && r[0] < x1) partes.push(aros[i]); });
    cena.desenha({ olho, alvo: A, fov: FOV, desvio: 0, sol: v.norm([0.42, 0.17, -0.9]), raio: 0.021, tempo, monta, partes, base: mapa.base(olho[0] + 8), poeira: graos.flatMap((g) => [...g.p, g.t]), piloto: { p: P, t: T, n: N, quadro: q, tam: TAM, alfa: 1, sombra: e.chao ? 1 : 0 } });
  }
  const altura = (x) => { for (const t of mapa.T) if (x >= t.x0 && x <= t.x1) return t.P[t.porX[Math.round((x - t.x0) / 0.05)]][1]; return mapa.base(x) + 0.5; };
  const med = []; let troca = 0;
  function mediu(dt, agora) { if (document.hidden) return; med.push(dt); if (med.length > 50) { med.shift(); const m = [...med].sort((a, b) => a - b)[25]; if (m > 0.0215 && escala > 0.5 && agora - troca > 1500) { escala *= 0.84; troca = agora; med.length = 0; mede(); } } }
  const pede = () => { if (!pedido && cena && e) pedido = requestAnimationFrame(quadro); };

  new IntersectionObserver(([i]) => { visivel = i.isIntersecting; if (visivel) prepara().then((ok) => { if (ok) { antes = performance.now(); pede(); } }); else if (modo === 'joga') sai(); }, { rootMargin: '10% 0px' }).observe(secao);
  // deixa a cena pronta antes de chegar nela, num momento de folga
  const folga = () => (window.requestIdleCallback ?? ((f) => setTimeout(f, 200)))(() => prepara(), { timeout: 4000 }); setTimeout(folga, 5000);
  new ResizeObserver(() => { mede(); pede(); }).observe(canvas);
  return { get estado() { return e; }, get modo() { return modo; }, get recorde() { return recorde; }, get escala() { return escala; }, get pronto() { return secao.dataset.pronto === 'sim'; }, segura: (x) => { segura = x; }, get robo() { return bot; } };
}

// sons feitos na hora, sem arquivos; começam desligados
function criaSom() {
  let ligado = false, ctx, vento, ganho;
  const faz = () => { if (ctx) return; ctx = new AudioContext(); const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; faz.ruido = b;
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; vento = ctx.createBiquadFilter(); vento.type = 'bandpass'; vento.Q.value = 0.7; ganho = ctx.createGain(); ganho.gain.value = 0; s.connect(vento).connect(ganho).connect(ctx.destination); s.start(); };
  const nota = (tipo, f0, f1, dur, vol) => { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = tipo; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(ctx.destination); o.start(); o.stop(t + dur); };
  return {
    alterna() { ligado = !ligado; if (!ligado) this.desliga(); return ligado; },
    liga() { if (!ligado) return; faz(); ctx.resume(); }, desliga() { ctx?.suspend(); },
    vento(roda, v) { if (!ligado || !ctx) return; ganho.gain.setTargetAtTime(Math.min(0.09, v * 0.006), ctx.currentTime, 0.08); vento.frequency.setTargetAtTime((roda ? 260 : 700) + v * 70, ctx.currentTime, 0.08); },
    toca(q, k = 1) { if (!ligado || !ctx) return; if (q === 'aro') { nota('triangle', 660 * k, 660 * k, 0.12, 0.12); setTimeout(() => nota('triangle', 990 * k, 990 * k, 0.28, 0.12), 80); } if (q === 'pouso') nota('sine', 130, 42, 0.18, 0.1 + 0.25 * k); if (q === 'salto') nota('sine', 180, 420, 0.16, 0.08); if (q === 'queda') nota('sawtooth', 160, 38, 0.45, 0.12); },
  };
}
