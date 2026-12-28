// Pegar um frasco e pendurar num horário: a linha do dia sobe com o lucro e a nota do dono se imprime.
import { linha, folha, ritmo } from './linha2d.js';
const SERVICOS = { corte: [45, 6, 0], barba: [35, 7, 1], navalha: [55, 11, 2], 'corte-barba': [75, 12, 1], miudos: [30, 4, 0] };     // preço, gasto com material, lâminas
const HORAS = [9, 10, 11, 14, 15, 16, 17], LAMINAS = 6, META = 300;
export function barbearia({ secao, parado, textos }) {
  const palco = secao.querySelector('.loja'), c = palco.querySelector('canvas'), dia = palco.querySelector('.dia'), nota = secao.querySelector('.nota'), linhas = nota.querySelector('tbody'), diz = secao.querySelector('.loja-diz'), frascos = [...palco.querySelectorAll('[data-frasco]')], placa = palco.querySelector('.lucro');
  const marcados = new Map([[1, { s: 'corte', deles: true }]]), dinheiro = (n) => textos.moeda + ' ' + n.toLocaleString(textos.lang); let mao = null, arrasta = null, alturas = HORAS.map(() => 0), vel = HORAS.map(() => 0), P = [], mostrado = 0;
  const vagas = HORAS.map((h, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'vaga'; b.innerHTML = `<span>${textos.hora.replace('{h}', h > 12 && textos.lang === 'en' ? h - 12 : h)}</span><i></i>`; b.addEventListener('click', () => toca(i)); dia.append(b); return b; });
  const total = () => { let preco = 0, gasto = 0, lam = LAMINAS; for (const { s } of marcados.values()) { preco += SERVICOS[s][0]; gasto += SERVICOS[s][1]; lam -= SERVICOS[s][2]; } return { preco, gasto, lucro: preco - gasto, lam }; };
  function escolhe(k) { mao = mao === k ? null : k; for (const f of frascos) f.setAttribute('aria-pressed', f.dataset.frasco === mao); palco.classList.toggle('na-mao', !!mao); if (mao) diz.textContent = textos.escolhido.replace('{s}', textos.servicos[mao]); }
  function toca(i) {
    const m = marcados.get(i);
    if (m && !mao) { if (m.deles) { diz.textContent = textos.ocupado; return; } marcados.delete(i); diz.textContent = textos.saiu.replace('{h}', HORAS[i]); atualiza(i); return; }
    if (!mao) { diz.textContent = textos.pegue; return; }
    marca(i, mao);
  }
  function marca(i, s) {
    if (marcados.get(i)?.deles) { diz.textContent = textos.ocupado; return false; }
    const velho = marcados.get(i); marcados.delete(i); if (total().lam < SERVICOS[s][2]) { if (velho) marcados.set(i, velho); diz.textContent = textos.semLamina; return false; }
    marcados.set(i, { s }); if (mao) escolhe(mao); const t = total(); atualiza(i); diz.textContent = textos.marcado.replace('{s}', textos.servicos[s]).replace('{h}', HORAS[i]).replace('{l}', dinheiro(t.lucro)); if (!parado) navigator.vibrate?.(12); return true;
  }
  function atualiza(novo) {
    const t = total(); linhas.replaceChildren(...HORAS.flatMap((h, i) => { const m = marcados.get(i); if (!m) return []; const tr = document.createElement('tr'); if (i === novo) tr.className = 'nova'; tr.innerHTML = `<th scope="row">${h}h</th><td>${textos.servicos[m.s]}</td><td>${dinheiro(SERVICOS[m.s][0])}</td>`; return tr; }));
    for (const [k, x] of Object.entries({ entrou: t.preco, gasto: t.gasto, lucro: t.lucro })) nota.querySelector(`[data-nota=${k}]`).textContent = dinheiro(x);
    const est = nota.querySelector('[data-nota=estoque]'); est.textContent = t.lam > 1 ? textos.laminas.replace('{n}', t.lam) : textos.pedir.replace('{n}', t.lam); est.classList.toggle('falta', t.lam <= 1);
    vagas.forEach((b, i) => { const m = marcados.get(i); b.dataset.cheia = m?.s ?? ''; b.setAttribute('aria-label', (m ? (m.deles ? textos.vOcupada : textos.vCheia) : textos.vLivre).replace('{h}', HORAS[i]).replace('{s}', m ? textos.servicos[m.s] : '')); b.querySelector('i').style.backgroundImage = m ? `url(${c.dataset.pasta}frasco-${m.s}.webp)` : ''; if (i === novo && !parado && m) b.querySelector('i').animate([{ rotate: '-22deg' }, { rotate: '15deg' }, { rotate: '-9deg' }, { rotate: '4deg' }, { rotate: '0deg' }], { duration: 1300, easing: 'ease-out' }); });
    pede();
  }
  const pede = ritmo(palco, (dt) => {
    const { g, w, h } = folha(c), D = dia.getBoundingClientRect(), R = palco.getBoundingClientRect(), x0 = D.left - R.left, dw = D.width, base = D.bottom - R.top, alt = D.height; if (!w) return false;
    let soma = 0, mexe = false; P = HORAS.map((_, i) => { const m = marcados.get(i); if (m) soma += SERVICOS[m.s][0] - SERVICOS[m.s][1]; const alvo = Math.min(1, soma / META); if (parado) alturas[i] = alvo; else { vel[i] += ((alvo - alturas[i]) * 90 - vel[i] * 9) * dt; alturas[i] += vel[i] * dt; if (Math.abs(vel[i]) + Math.abs(alvo - alturas[i]) > 0.001) mexe = true; } return [x0 + (dw * (i + 0.5)) / HORAS.length, base - alt * alturas[i]]; });
    const nos = [[-40, base + 6], [x0 - dw * 0.02, base], ...P, [P.at(-1)[0] + dw / HORAS.length * 0.8, P.at(-1)[1] - 6]], pts = []; for (let i = 0; i < nos.length - 1; i++) for (let k = 0; k < 12; k++) { const u = k / 12, s = u * u * (3 - 2 * u); pts.push([nos[i][0] + (nos[i + 1][0] - nos[i][0]) * u, nos[i][1] + (nos[i + 1][1] - nos[i][1]) * s]); } pts.push(nos.at(-1));
    linha(g, pts, w < 700 ? 13 : 18); vagas.forEach((b, i) => { b.style.translate = `${P[i][0] - x0 - b.offsetWidth / 2}px ${P[i][1] - (base - alt) - 34}px`; });
    const f = nos.at(-1), l = total().lucro; mostrado += parado ? l - mostrado : (l - mostrado) * Math.min(1, dt * 9); placa.querySelector('b').textContent = dinheiro(Math.round(mostrado)); placa.style.translate = `${Math.min((w < 700 ? w : nota.getBoundingClientRect().left - R.left) - placa.offsetWidth - 12, f[0] - placa.offsetWidth * 0.75)}px ${f[1] - placa.offsetHeight - 44}px`;
    return mexe || Math.abs(l - mostrado) > 0.4 || !!arrasta;
  });
  // arrastar: o frasco sai da prateleira e segue a mão; soltar perto de um horário marca
  for (const f of frascos) {
    const k = f.dataset.frasco; let ini = null, moveu = false;
    f.addEventListener('pointerdown', (e) => { if (e.button) return; ini = [e.clientX, e.clientY]; moveu = false; f.setPointerCapture(e.pointerId); });
    f.addEventListener('pointermove', (e) => {
      if (!ini) return; if (!moveu && Math.hypot(e.clientX - ini[0], e.clientY - ini[1]) < 8) return;
      if (!moveu) { moveu = true; const r = f.getBoundingClientRect(); arrasta = document.createElement('i'); arrasta.className = 'frasco-mao'; arrasta.style.cssText = `background-image:url(${c.dataset.pasta}frasco-${k}.webp);width:${r.width}px;height:${r.height}px`; document.body.append(arrasta); palco.classList.add('na-mao'); arrasta.ini = [r.left - ini[0], r.top - ini[1]]; }
      arrasta.style.translate = `${e.clientX + arrasta.ini[0]}px ${e.clientY + arrasta.ini[1]}px`; const i = acha(e, arrasta); vagas.forEach((b, j) => b.classList.toggle('perto', j === i));
    });
    const larga = (e) => { if (!ini) return; ini = null; if (!moveu) return; const i = acha(e, arrasta); arrasta.remove(); arrasta = null; palco.classList.toggle('na-mao', !!mao); vagas.forEach((b) => b.classList.remove('perto')); if (i >= 0 && e.type === 'pointerup') marca(i, k); };
    f.addEventListener('pointerup', larga); f.addEventListener('pointercancel', larga); f.addEventListener('click', (e) => { if (moveu && e.detail) { moveu = false; return; } escolhe(k); });
  }
  function acha(e, el) { const r = palco.getBoundingClientRect(), x = e.clientX - r.left, y = Math.min(e.clientY, el.getBoundingClientRect().top + 30) - r.top; let m = 95, k = -1; P.forEach((p, i) => { const d = Math.hypot((p[0] - x) * 1.6, (p[1] - y) * 0.7); if (d < m) { m = d; k = i; } }); return k; }
  atualiza(-1); return { marca, escolhe, total, get pontos() { return P; } };
}
