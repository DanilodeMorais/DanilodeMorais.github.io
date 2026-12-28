// Liga a rolagem à descida: onde o piloto está, para onde a câmera olha e quando ela atravessa o "o".
import { criaPista, v } from './pista.js';
import { criaCena } from './cena.js';

const suave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const FOV = (34 * Math.PI) / 180, TAM = 0.92;                  // TAM: lado do quadro do piloto, em unidades da pista

export function abertura({ secao, canvas, botao, parado }) {
  const estreita = () => innerWidth / innerHeight < 0.8;
  const cena = criaCena(canvas, Math.min(innerWidth, innerHeight) < 600);
  if (!cena) return null;
  let pista, repouso, s0, vert = null, escala = 1, visivel = true, pedido = 0;
  let p = 0, monta = parado ? 1e3 : 0, antes = 0, tempo = 0, chegada = parado ? 1 : 0;
  const mouse = [0, 0], mSuave = [0, 0];

  function mede() {
    const e = estreita();
    if (e !== vert) { vert = e; pista = criaPista(e ? ['da', 'ni', 'lo'] : ['danilo']); cena.pista(pista); cena.trilhos(pista); }
    const dpr = Math.min(devicePixelRatio || 1, e ? 2 : 1.75) * escala;
    canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr);
    const a = canvas.width / canvas.height, L = pista.info.linhas, t = Math.tan(FOV / 2);
    const x0 = e ? -0.75 : -2.35, x1 = Math.max(...L.map((l) => l[1] + 0.2 * l[2])) + (e ? 0.55 : 0.75), y1 = L[0][2] + (e ? 2.2 : 2.1), w = x1 - x0;
    // em pé, o nome ocupa o que sobra entre o menu e a frase, seja qual for a altura da tela
    const alt = canvas.clientHeight || 1, emb = e ? (secao.querySelector('.fala').offsetHeight + 34) / alt : 0, cima = e ? 66 / alt : 0;
    const D = Math.max(w / 2 / (t * a), y1 / 2 / t / (e ? Math.max(0.45, 1 - emb - cima) : 0.62)), sol = [pista.info.ponto[0] + 0.13, pista.info.ponto[1] + 0.50, 0];
    const olho = [(x0 + x1) / 2, sol[1] - D * Math.tan((e ? 7.5 : 6.2) * Math.PI / 180), D];
    repouso = { olho, alvo: [olho[0], olho[1], 0], desvio: (y1 / 2 - olho[1]) / (D * t) - (e ? emb - cima : 0.16), sol: v.norm(v.sub(sol, olho)), raio: 0.155 / D, D };
    s0 = 0; while (pista.em(s0).p[0] < (e ? -0.45 : -1.75)) s0 += 0.02;
  }

  function estado(dt) {
    const L = pista.comprimento, fim = L + 4.2, alvoS = s0 + (fim - s0) * (0.35 * suave(0.02, 0.8, p) + 0.65 * Math.min(1, Math.max(0, (p - 0.02) / 0.78)));
    const s = alvoS - (1 - chegada) * 3.4, B = 0.392 * TAM / 2;                      // B: meia distância entre eixos
    let P, T, N, quadro, sombra = 1;
    const inc = pista.em(Math.min(s, L));
    if (s <= L - B) {
      const a = pista.em(s - B), b = pista.em(s + B);
      T = v.norm(v.sub(b.p, a.p)); P = v.mix(a.p, b.p, 0.5); N = v.norm(v.cruz(v.norm(v.mix(a.s, b.s, 0.5)), T));
      P = P.map((c, i) => c + N[i] * 0.012);
      const corre = T[1] < -0.25 || inc.n[1] < 0.35;                                    // descendo ou de lado no looping: para de pedalar e agacha
      quadro = corre ? 12 + Math.round(3 * suave(0.9, -0.6, inc.n[1])) : (((Math.floor(s * 5.2) % 12) + 12) % 12);
    } else {                                                                            // saiu da rampa
      const f = s - (L - B), q = pista.em(L - B); T = q.t; P = q.p.map((c, i) => c + q.t[i] * f * 1.25); P[1] -= f * f * 0.16;
      const g = Math.atan2(T[1], T[0]) - f * 0.22; T = [Math.cos(g), Math.sin(g), 0]; N = [-Math.sin(g), Math.cos(g), 0];
      quadro = 16 + Math.min(3, Math.floor(f * 2.2)); sombra = 0;
    }
    const piloto = { p: P, t: T, n: N, quadro, tam: TAM, alfa: monta > s + 1.5 ? 1 : 0, sombra };

    // câmera: repouso → ao lado do piloto → de frente para o "o" → através dele
    const k1 = suave(0.02, 0.17, p), k2 = suave(0.70, 0.85, p), k3 = Math.min(1, Math.max(0, (p - 0.83) / 0.17)), yaw = -0.34 + Math.sin(p * 11) * 0.42, d = vert ? 6.4 : 5.0;
    const seg = v.mix(pista.em(Math.max(0, s - 0.6)).p, pista.em(Math.min(L, s + 0.9)).p, 0.5), F = pista.info.furo, fz = -0.27;
    const mx = mSuave[0], my = mSuave[1];
    let olho = v.mix(repouso.olho, [seg[0] + Math.sin(yaw) * d + mx * 0.5, seg[1] + 0.55 + Math.cos(p * 7) * 0.5 - my * 0.3, seg[2] * 0.6 + Math.cos(yaw) * d], k1);
    let alvo = v.mix(repouso.alvo, [seg[0] + 0.15, seg[1] + 0.35, seg[2]], k1), desvio = repouso.desvio * (1 - k1);
    olho = olho.map((c, i) => c + [mx * 0.55, -my * 0.28, 0][i] * (1 - k1));
    const longe = 4.2 * Math.pow(1 - k3, 2.2) + fz + 0.03;
    olho = v.mix(olho, [F[0], F[1], longe], k2); alvo = v.mix(alvo, [F[0], F[1], fz - 3], k2);
    return { olho, alvo, fov: FOV, desvio, sol: repouso.sol, raio: repouso.raio, tempo, monta, dFuro: L - 5.5, piloto, furo: [F[0], F[1], fz], raios: [0.53, 0.53] };
  }

  const medidas = []; let ultimaTroca = 0;
  function quadro(agora) {
    pedido = 0;
    const dt = Math.min(0.25, (agora - antes) / 1000 || 0.016); antes = agora;
    if (!parado) {
      tempo += dt; monta += dt * (pista.comprimento + 3) / 2.6; chegada = Math.min(1, chegada + dt / 2.3 * (monta > 6 ? 1 : 0));
      const r = secao.getBoundingClientRect(), alvo = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
      p += (alvo - p) * (1 - Math.exp(-dt * 9)); if (Math.abs(alvo - p) < 1e-4) p = alvo;
      for (const i of [0, 1]) mSuave[i] += (mouse[i] - mSuave[i]) * (1 - Math.exp(-dt * 4));
      // se o aparelho não acompanha, perde nitidez antes de perder fluidez
      if (document.visibilityState === 'visible') { medidas.push(dt); if (medidas.length > 50) { medidas.shift(); const md = [...medidas].sort((a, b) => a - b)[25]; if (md > 0.0215 && escala > 0.55 && agora - ultimaTroca > 1500) { escala *= 0.84; ultimaTroca = agora; medidas.length = 0; mede(); } } }
    }
    secao.style.setProperty('--p', p.toFixed(4)); secao.dataset.trecho = p < 0.03 ? 'nome' : p < 0.2 ? '' : p < 0.36 ? '1' : p < 0.4 ? '' : p < 0.55 ? '2' : p < 0.59 ? '' : p < 0.72 ? '3' : p > 0.97 ? 'fim' : '';
    rodaFilme(); const e = estado(dt); e.piloto.alfa *= chegada > 0 || parado ? 1 : 0; cena.desenha(e);
    if (!parado && visivel && !coberta()) pede();
  }
  // depois da travessia o jogo cobre este quadro: não há por que desenhar os dois
  const capa = secao.nextElementSibling, coberta = () => p >= 1 && capa?.dataset.pronto === 'sim';
  addEventListener('scroll', () => pede(), { passive: true });
  const pede = () => { if (!pedido && (visivel || !antes)) pedido = requestAnimationFrame(quadro); };

  mede(); pede();
  new ResizeObserver(() => { mede(); pede(); }).observe(canvas);
  new IntersectionObserver(([i]) => { visivel = i.isIntersecting; if (visivel) pede(); }).observe(secao);
  if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', (e) => { mouse[0] = (e.clientX / innerWidth) * 2 - 1; mouse[1] = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  const img = new Image(); img.onload = () => { cena.piloto(img); pede(); }; img.src = canvas.dataset.piloto;
  const fundo = new Image(); fundo.onload = () => { cena.janela(fundo); pede(); }; fundo.src = canvas.dataset.janela;
  // a cena do cânion só anda quando a câmera chega perto dela, uma vez por passagem
  const filme = parado ? null : Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  if (filme) filme.src = canvas.dataset.filme;
  let ultimoQuadro = -1;
  function rodaFilme() {
    if (!filme) return;
    if (p > 0.72 && filme.paused && !filme.ended) filme.play().catch(() => {});
    if (p < 0.62 && filme.currentTime > 0) { filme.pause(); filme.currentTime = 0; }
    if (filme.readyState > 1 && filme.currentTime !== ultimoQuadro && (p > 0.62 || filme.currentTime === 0) && !filme.seeking) { ultimoQuadro = filme.currentTime; cena.janela(filme); }
  }

  // o botão desce sozinho; qualquer gesto do visitante devolve o comando a ele
  let solto = 0;
  const para = () => { solto = 0; };
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown']) addEventListener(ev, para, { passive: true });
  botao?.addEventListener('click', () => {
    if (parado) { secao.nextElementSibling?.scrollIntoView(); return; }
    const de = scrollY, ate = secao.offsetTop + secao.offsetHeight - innerHeight, t0 = performance.now(), dur = 15000 * (1 - p) + 500, eu = (solto = t0);
    const passo = (t) => { if (solto !== eu) return; const u = Math.min(1, (t - t0) / dur); scrollTo({ top: de + (ate - de) * (u * u * (3 - 2 * u) * 0.5 + u * 0.5), behavior: 'instant' }); if (u < 1) requestAnimationFrame(passo); };
    requestAnimationFrame(passo);
  });
  return { get p() { return p; }, get escala() { return escala; }, get pronta() { return chegada >= 1; } };
}
