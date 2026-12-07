/**
 * Desenha as artes do Posta Aí num canvas (prévia e arquivo final em 1080 px de largura),
 * gera o carrossel e o vídeo curto com as fotos trocando.
 */
import type { CamadaArte, EstiloArte, FonteSalva, StoreInfo } from '../types';
import { ENFEITES, ESTILO_FINAL, ESTILO_SLIDE, FAMILIAS_ARTE, FORMATOS_ARTE, corArte, familiaCss, nomeFonte, type FormatoArte } from '../core/estilosArte';

export interface ConteudoArte {
  titulo: string;
  subtitulo: string;
  chamada: string;
  preco: string;
  itens: string[];
}
import { filtrarPixels, temAjuste } from '../core/filtroFoto';
import { preencher, textoQr, type DadosArte } from '../core/arteLoja';
import { qrMatriz } from '../core/qr';
export { FILTROS_FOTO } from '../core/filtroFoto';
export interface AjusteFoto {
  zoom: number;
  /** -1 a 1: qual parte da foto aparece quando ela sobra */
  fx: number;
  fy: number;
  /** -1 a 1 (0 = como a foto veio) */
  brilho?: number;
  contraste?: number;
  saturacao?: number;
  /** quente (+) ou frio (−) */
  calor?: number;
  /** filtro pronto escolhido (só para mostrar qual está ligado) */
  filtro?: string;
}

/** Foto com os ajustes aplicados, guardada para não refazer a cada desenho (até 1600 px). */
const cacheFiltro = new WeakMap<HTMLImageElement, { chave: string; cv: HTMLCanvasElement }>();
function fotoAjustada(img: HTMLImageElement, a: AjusteFoto): HTMLImageElement | HTMLCanvasElement {
  if (!temAjuste(a) || typeof document === 'undefined') return img;
  const chave = [a.brilho, a.contraste, a.saturacao, a.calor].map((v) => (v ?? 0).toFixed(3)).join('|');
  const c = cacheFiltro.get(img);
  if (c && c.chave === chave) return c.cv;
  const s = Math.min(1, 1600 / Math.max(img.width, img.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(img.width * s));
  cv.height = Math.max(1, Math.round(img.height * s));
  const ctx = cv.getContext('2d');
  if (!ctx) return img;
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  try {
    const dados = ctx.getImageData(0, 0, cv.width, cv.height);
    filtrarPixels(dados.data, a);
    ctx.putImageData(dados, 0, 0);
  } catch {
    return img;
  }
  cacheFiltro.set(img, { chave, cv });
  return cv;
}
export interface OpcoesArte {
  formato: FormatoArte;
  variacao: number;
  loja: StoreInfo;
  logo: HTMLImageElement | null;
  fontes: FonteSalva[];
  foto: HTMLImageElement | null;
  ajuste: AjusteFoto;
  /** prévia: mostra o lugar da foto vazia e a peça escolhida */
  previa?: boolean;
  selecionada?: string | null;
  /** dados da loja para os campos {horarios}, {pix_nome}… e os QR codes */
  dados?: DadosArte;
}

export const AJUSTE_PADRAO: AjusteFoto = { zoom: 1, fx: 0, fy: 0 };

export function carregarImagem(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((ok) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
  });
}

const registradas = new Set<string>();
/** Registra as letras salvas e espera todas as letras das artes carregarem. */
export async function garantirFontes(fontes: FonteSalva[]): Promise<void> {
  for (const f of fontes) {
    if (registradas.has(f.id)) continue;
    try {
      const ff = new FontFace(nomeFonte(f), `url(${f.dados})`);
      await ff.load();
      document.fonts.add(ff);
      registradas.add(f.id);
    } catch {
      /* letra inválida: fica a padrão */
    }
  }
  // só as letras base; as outras são baixadas quando escolhidas (carregarLetras)
  await Promise.all(FAMILIAS_ARTE.filter((f) => f.base).map((f) => document.fonts.load(`${f.peso} 60px ${f.css}`).catch(() => undefined)));
}

// ----------------------------------------------------------------------- caminhos

const POTE = new Path2D('M30 0h40a4 4 0 0 1 4 4v7a4 4 0 0 1-2 3.5L86 20a12 10 0 0 1 10 9V93a7 7 0 0 1-7 7H11a7 7 0 0 1-7-7V29a12 10 0 0 1 10-9L28 14.5a4 4 0 0 1-2-3.5V4A4 4 0 0 1 30 0z');
const caminhosEnfeite = new Map<string, Path2D>();
const enfeite = (id: string) => {
  if (!caminhosEnfeite.has(id)) caminhosEnfeite.set(id, new Path2D(ENFEITES.find((e) => e.id === id)?.d ?? ''));
  return caminhosEnfeite.get(id)!;
};

interface Caixa {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Caixa centrada com a proporção pedida (largura/altura) dentro da caixa dada. */
function encaixar(b: Caixa, proporcao: number): Caixa {
  if (b.w / b.h > proporcao) {
    const w = b.h * proporcao;
    return { x: b.x + (b.w - w) / 2, y: b.y, w, h: b.h };
  }
  const h = b.w / proporcao;
  return { x: b.x, y: b.y + (b.h - h) / 2, w: b.w, h };
}

/** Recorta o contexto no formato da máscara (o recorte continua depois de voltar a transformação). */
function recortar(ctx: CanvasRenderingContext2D, m: CamadaArte['mascara'], b: Caixa): Caixa {
  ctx.beginPath();
  if (m === 'circulo') {
    const r = Math.min(b.w, b.h) / 2;
    ctx.arc(b.x + b.w / 2, b.y + b.h / 2, r, 0, Math.PI * 2);
    ctx.clip();
    return { x: b.x + b.w / 2 - r, y: b.y + b.h / 2 - r, w: 2 * r, h: 2 * r };
  }
  if (m === 'pote') {
    const p = encaixar(b, 0.8);
    const t = ctx.getTransform();
    ctx.translate(p.x, p.y);
    ctx.scale(p.w / 100, p.h / 100);
    ctx.clip(POTE);
    ctx.setTransform(t);
    return p;
  }
  if (m === 'arco') {
    const r = b.w / 2;
    ctx.moveTo(b.x, b.y + b.h);
    ctx.lineTo(b.x, b.y + r);
    ctx.arc(b.x + r, b.y + r, r, Math.PI, 0);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.closePath();
    ctx.clip();
    return b;
  }
  if (m === 'arredondado') ctx.roundRect(b.x, b.y, b.w, b.h, Math.min(b.w, b.h) * 0.06);
  else ctx.rect(b.x, b.y, b.w, b.h);
  ctx.clip();
  return b;
}

/** Desenha a imagem cobrindo a caixa, com zoom e deslocamento. */
/** Desenha a foto e faz a parte de baixo dela sumir aos poucos, mostrando o fundo (e a textura) por trás. */
function cobrirEsmaecendo(ctx: CanvasRenderingContext2D, origem: HTMLImageElement, r: Caixa, a: AjusteFoto) {
  const w = Math.ceil(r.w), h = Math.ceil(r.h);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const o = cv.getContext('2d')!;
  cobrir(o, origem, { x: 0, y: 0, w, h }, a);
  o.globalCompositeOperation = 'destination-out';
  const g = o.createLinearGradient(0, h * 0.45, 0, h);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.7, 'rgba(0,0,0,.85)');
  g.addColorStop(1, 'rgba(0,0,0,1)');
  o.fillStyle = g;
  o.fillRect(0, h * 0.45, w, h * 0.55 + 1);
  ctx.drawImage(cv, r.x, r.y);
}

function cobrir(ctx: CanvasRenderingContext2D, origem: HTMLImageElement, b: Caixa, a: AjusteFoto) {
  const img = fotoAjustada(origem, a);
  const s = Math.max(b.w / img.width, b.h / img.height) * Math.max(1, a.zoom);
  const dw = img.width * s, dh = img.height * s;
  const ox = dw - b.w, oy = dh - b.h;
  ctx.drawImage(img, b.x - (ox * (a.fx + 1)) / 2, b.y - (oy * (a.fy + 1)) / 2, dw, dh);
}

// ----------------------------------------------------------------------- texto

function quebrar(ctx: CanvasRenderingContext2D, texto: string, largura: number): string[] {
  const linhas: string[] = [];
  for (const par of texto.split('\n')) {
    let atual = '';
    for (const p of par.split(/\s+/).filter(Boolean)) {
      const t = atual ? `${atual} ${p}` : p;
      if (atual && ctx.measureText(t).width > largura) {
        linhas.push(atual);
        atual = p;
      } else atual = t;
    }
    linhas.push(atual);
  }
  return linhas;
}

function texto(ctx: CanvasRenderingContext2D, c: CamadaArte, valor: string, b: Caixa, W: number, op: OpcoesArte) {
  const { css, peso } = familiaCss(c.familia, op.fontes);
  const t = c.maiusculas ? valor.toLocaleUpperCase('pt-BR') : valor;
  const alt = css.includes('Bebas') ? 1.0 : css.includes('Caveat') || css.includes('Dancing') ? 1.0 : 1.12;
  let tam = (c.tamanho ?? 0.06) * W;
  let linhas: string[] = [];
  for (let i = 0; i < 30; i++) {
    ctx.font = `${peso} ${tam}px ${css}`;
    linhas = quebrar(ctx, t, b.w);
    const larga = Math.max(...linhas.map((l) => ctx.measureText(l).width));
    if ((linhas.length * tam * alt <= b.h * 1.05 && larga <= b.w * 1.01) || tam < (c.tamanho ?? 0.06) * W * 0.35) break;
    tam *= 0.93;
  }
  ctx.fillStyle = corArte(c.cor ?? 'escuro', op.loja, op.variacao);
  ctx.textBaseline = 'middle';
  const al = c.alinhar ?? 'centro';
  ctx.textAlign = al === 'esquerda' ? 'left' : al === 'direita' ? 'right' : 'center';
  const x = al === 'esquerda' ? b.x : al === 'direita' ? b.x + b.w : b.x + b.w / 2;
  if (c.sombra) {
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = tam * 0.18;
    ctx.shadowOffsetY = tam * 0.04;
  }
  const total = linhas.length * tam * alt;
  const yDe = (i: number) => b.y + b.h / 2 - total / 2 + tam * alt * (i + 0.5);
  if (c.fundoTexto) {
    // faixa atrás de cada linha, como o texto dos stories
    const cor = ctx.fillStyle;
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = corArte(c.fundoTexto, op.loja, op.variacao);
    const pad = tam * 0.28;
    linhas.forEach((l, i) => {
      const lw = ctx.measureText(l).width;
      const x0 = al === 'esquerda' ? x : al === 'direita' ? x - lw : x - lw / 2;
      ctx.beginPath();
      ctx.roundRect(x0 - pad, yDe(i) - tam * 0.62, lw + 2 * pad, tam * 1.24, tam * 0.22);
      ctx.fill();
    });
    ctx.restore();
    ctx.fillStyle = cor;
  }
  if (c.contorno) {
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(30,20,15,0.9)';
    ctx.lineWidth = Math.max(2, tam * 0.09);
    ctx.lineJoin = 'round';
    linhas.forEach((l, i) => ctx.strokeText(l, x, yDe(i)));
    ctx.restore();
  }
  linhas.forEach((l, i) => ctx.fillText(l, x, yDe(i)));
  ctx.shadowColor = 'transparent';
}

/** Selo (preço, novidade…): forma colorida com o texto encaixado dentro. */
function selo(ctx: CanvasRenderingContext2D, c: CamadaArte, valor: string, b: Caixa, W: number, op: OpcoesArte) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  ctx.save();
  ctx.fillStyle = corArte(c.cor ?? 'destaque', op.loja, op.variacao);
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = W * 0.012;
  ctx.shadowOffsetY = W * 0.004;
  ctx.beginPath();
  const forma = c.formaSelo ?? 'circulo';
  if (forma === 'estrela') {
    const pontas = 14;
    const rx = b.w / 2, ry = b.h / 2;
    for (let i = 0; i < pontas * 2; i++) {
      const ang = (Math.PI * i) / pontas - Math.PI / 2;
      const f = i % 2 ? 0.86 : 1;
      const px = cx + Math.cos(ang) * rx * f, py = cy + Math.sin(ang) * ry * f;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
  } else if (forma === 'etiqueta') {
    const r = Math.min(b.w, b.h) * 0.18;
    ctx.moveTo(b.x + b.h * 0.35, b.y);
    ctx.lineTo(b.x + b.w - r, b.y);
    ctx.quadraticCurveTo(b.x + b.w, b.y, b.x + b.w, b.y + r);
    ctx.lineTo(b.x + b.w, b.y + b.h - r);
    ctx.quadraticCurveTo(b.x + b.w, b.y + b.h, b.x + b.w - r, b.y + b.h);
    ctx.lineTo(b.x + b.h * 0.35, b.y + b.h);
    ctx.lineTo(b.x, cy);
    ctx.closePath();
  } else ctx.ellipse(cx, cy, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (forma === 'etiqueta') {
    ctx.fillStyle = corArte('creme', op.loja, op.variacao);
    ctx.beginPath();
    ctx.arc(b.x + b.h * 0.3, cy, Math.min(b.w, b.h) * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  const dentro = forma === 'etiqueta' ? { x: b.x + b.h * 0.42, y: b.y + b.h * 0.12, w: b.w - b.h * 0.5, h: b.h * 0.76 } : { x: b.x + b.w * 0.16, y: b.y + b.h * 0.2, w: b.w * 0.68, h: b.h * 0.6 };
  texto(ctx, { ...c, cor: c.cor === 'creme' || c.cor === 'branco' ? 'escuro' : 'creme', sombra: false, contorno: false, fundoTexto: undefined, alinhar: 'centro' }, valor, dentro, W, op);
}

function lista(ctx: CanvasRenderingContext2D, c: CamadaArte, itens: string[], b: Caixa, W: number, op: OpcoesArte) {
  if (!itens.length) return;
  const n = itens.length;
  const fh = b.h / n;
  const pad = W * 0.06;
  itens.forEach((it, i) => {
    const y = b.y + i * fh;
    ctx.globalAlpha = i % 2 ? 0.25 : 0.5;
    ctx.fillStyle = corArte(c.faixa ?? 'escuro', op.loja, op.variacao);
    ctx.fillRect(b.x, y, b.w, fh);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = corArte('creme', op.loja, op.variacao);
    if (i) ctx.fillRect(b.x, y - 1.5, b.w, 3);
    ctx.globalAlpha = 1;
    texto(ctx, { ...c, tamanho: Math.min(c.tamanho ?? 0.04, (fh / W) * 0.32), alinhar: i % 2 ? 'direita' : 'esquerda', sombra: true }, it, { x: b.x + pad, y: y + fh * 0.1, w: b.w - 2 * pad, h: fh * 0.8 }, W, op);
  });
}

// ----------------------------------------------------------------------- arte

const valorDe = (c: CamadaArte, k: ConteudoArte, d?: DadosArte) => preencher(c.campo && c.campo !== 'livre' ? (k[c.campo] ?? '') : (c.texto ?? ''), d);

/** Textura de papel: grão fino e cantos um pouco mais escuros. Sempre o mesmo grão (não muda a cada desenho). */
let grao: HTMLCanvasElement | null = null;
function texturaPapel(ctx: CanvasRenderingContext2D, W: number, H: number) {
  if (!grao && typeof document !== 'undefined') {
    grao = document.createElement('canvas');
    grao.width = grao.height = 256;
    const g = grao.getContext('2d')!;
    const img = g.createImageData(256, 256);
    let s = 12345;
    const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = rnd();
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v > 0.5 ? 255 : 60;
      img.data[i + 3] = Math.round(Math.abs(v - 0.5) * 46);
    }
    g.putImageData(img, 0, 0);
  }
  ctx.save();
  if (grao) {
    ctx.fillStyle = ctx.createPattern(grao, 'repeat')!;
    ctx.fillRect(0, 0, W, H);
  }
  // manchas suaves e cantos escuros, como papel de verdade
  const manchas: [number, number, number][] = [[0.2, 0.15, 0.35], [0.8, 0.45, 0.3], [0.35, 0.8, 0.4]];
  for (const [mx, my, r] of manchas) {
    const g = ctx.createRadialGradient(mx * W, my * H, 0, mx * W, my * H, r * Math.max(W, H));
    g.addColorStop(0, 'rgba(255,250,240,0.10)');
    g.addColorStop(1, 'rgba(255,250,240,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const v = ctx.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.45, W / 2, H * 0.45, Math.max(W, H) * 0.75);
  v.addColorStop(0, 'rgba(60,35,10,0)');
  v.addColorStop(1, 'rgba(60,35,10,0.28)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** QR code com a margem branca, sempre escuro sobre branco (para a câmera ler em qualquer fundo). */
function desenharQr(ctx: CanvasRenderingContext2D, c: CamadaArte, b: Caixa, W: number, op: OpcoesArte) {
  const s = Math.min(b.w, b.h);
  const q = { x: b.x + (b.w - s) / 2, y: b.y + (b.h - s) / 2, w: s, h: s };
  const t = textoQr(c.qr, c.link, op.dados);
  if (!t) {
    if (!op.previa) return;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.roundRect(q.x, q.y, q.w, q.h, s * 0.05);
    ctx.fill();
    ctx.fillStyle = '#5a4636';
    ctx.font = `600 ${W * 0.028}px "DM Sans Variable", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const falta = c.qr === 'pix' ? ['Cadastre a', 'chave Pix'] : c.qr === 'link' ? ['Digite', 'o link'] : ['Falta o', c.qr === 'instagram' ? 'Instagram' : 'WhatsApp'];
    falta.forEach((l, i) => ctx.fillText(l, q.x + s / 2, q.y + s / 2 + (i - 0.5) * W * 0.034));
    return;
  }
  let m: boolean[][];
  try {
    m = qrMatriz(t, 'M');
  } catch {
    return;
  }
  const n = m.length + 4;
  const mod = s / n;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(q.x, q.y, q.w, q.h, s * 0.04);
  ctx.fill();
  const tinta = corArte(c.cor ?? 'escuro', op.loja, op.variacao);
  const lum = (hex: string) => {
    const v = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
    return (0.299 * ((v >> 16) & 255) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255)) / 255;
  };
  ctx.fillStyle = lum(tinta) < 0.45 ? tinta : '#1E1A17';
  m.forEach((lin, r) =>
    lin.forEach((on, k) => {
      if (on) ctx.fillRect(q.x + (k + 2) * mod, q.y + (r + 2) * mod, mod + 0.6, mod + 0.6);
    }),
  );
}

/** Logo sem o fundo claro (JPG com fundo bege/branco): a cor do canto some. */
const cacheSemFundo = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function logoSemFundo(img: HTMLImageElement): HTMLImageElement | HTMLCanvasElement {
  if (typeof document === 'undefined') return img;
  const c = cacheSemFundo.get(img);
  if (c) return c;
  const s = Math.min(1, 900 / Math.max(img.width, img.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(img.width * s));
  cv.height = Math.max(1, Math.round(img.height * s));
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, cv.width, cv.height);
  try {
    const d = g.getImageData(0, 0, cv.width, cv.height);
    const p = d.data;
    // cor do fundo: média dos quatro cantos
    const cantos = [0, (cv.width - 1) * 4, (cv.height - 1) * cv.width * 4, (cv.height * cv.width - 1) * 4];
    if (cantos.some((i) => p[i + 3] < 200)) return (cacheSemFundo.set(img, cv), cv); // já é PNG transparente
    const bg = [0, 1, 2].map((k) => cantos.reduce((a, i) => a + p[i + k], 0) / 4);
    for (let i = 0; i < p.length; i += 4) {
      const dist = Math.abs(p[i] - bg[0]) + Math.abs(p[i + 1] - bg[1]) + Math.abs(p[i + 2] - bg[2]);
      if (dist < 40) p[i + 3] = 0;
      else if (dist < 80) p[i + 3] = Math.round((p[i + 3] * (dist - 40)) / 40);
    }
    g.putImageData(d, 0, 0);
  } catch {
    /* imagem de outro site: fica como veio */
  }
  cacheSemFundo.set(img, cv);
  return cv;
}

export function desenharArte(ctx: CanvasRenderingContext2D, estilo: EstiloArte, k: ConteudoArte, op: OpcoesArte, escala = 1) {
  const { w: W, h: H } = FORMATOS_ARTE[op.formato];
  ctx.save();
  ctx.setTransform(escala, 0, 0, escala, 0, 0);
  ctx.fillStyle = corArte(estilo.fundo, op.loja, op.variacao);
  ctx.fillRect(0, 0, W, H);
  if (estilo.textura === 'papel') texturaPapel(ctx, W, H);
  for (const c of estilo.camadas) {
    const b: Caixa = { x: c.x * W, y: c.y * H, w: c.w * W, h: c.h * H };
    ctx.save();
    ctx.globalAlpha = c.opacidade ?? 1;
    if (c.girar) {
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.rotate((c.girar * Math.PI) / 180);
      ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
    }
    if (c.tipo === 'foto') {
      const r = recortar(ctx, c.mascara, b);
      if (op.foto) {
        if (c.esmaecer) cobrirEsmaecendo(ctx, op.foto, r, op.ajuste);
        else cobrir(ctx, op.foto, r, op.ajuste);
      } else {
        ctx.fillStyle = corArte('escuro', op.loja, op.variacao);
        ctx.globalAlpha = 0.25;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        if (op.previa) {
          ctx.globalAlpha = 0.7;
          ctx.fillStyle = '#fff';
          ctx.font = `600 ${W * 0.035}px "DM Sans Variable", Arial, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('📷 Sua foto aqui', r.x + r.w / 2, r.y + r.h * 0.82);
        }
      }
      if (c.escurecer) {
        ctx.globalAlpha = c.escurecer;
        ctx.fillStyle = '#000';
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
    } else if (c.tipo === 'logo') {
      if (op.logo && c.mascara === 'retangulo') {
        // logo inteira, sem cortar em círculo
        const img = c.semFundo ? logoSemFundo(op.logo) : op.logo;
        const q = encaixar(b, img.width / img.height);
        ctx.drawImage(img, q.x, q.y, q.w, q.h);
      } else if (op.logo) {
        const s = Math.min(b.w, b.h);
        const q = { x: b.x + (b.w - s) / 2, y: b.y + (b.h - s) / 2, w: s, h: s };
        recortar(ctx, 'circulo', q);
        cobrir(ctx, op.logo, q, AJUSTE_PADRAO);
      }
    } else if (c.tipo === 'forma') {
      ctx.fillStyle = corArte(c.cor ?? 'primaria', op.loja, op.variacao);
      ctx.beginPath();
      if ((c.raio ?? 0) >= 1) ctx.ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2, b.h / 2, 0, 0, Math.PI * 2);
      else ctx.roundRect(b.x, b.y, b.w, b.h, (c.raio ?? 0) * Math.min(W, H));
      ctx.fill();
    } else if (c.tipo === 'enfeite' && c.enfeite) {
      const e = ENFEITES.find((x) => x.id === c.enfeite);
      const q = b; // estica para a caixa, como desenho à mão
      const t = ctx.getTransform();
      ctx.translate(q.x, q.y);
      ctx.scale(q.w / 100, q.h / 100);
      ctx.strokeStyle = ctx.fillStyle = corArte(c.cor ?? 'branco', op.loja, op.variacao);
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (e?.cheio) ctx.fill(enfeite(c.enfeite));
      else ctx.stroke(enfeite(c.enfeite));
      ctx.setTransform(t);
    } else if (c.tipo === 'qr') {
      desenharQr(ctx, c, b, W, op);
    } else if (c.tipo === 'texto') {
      const v = valorDe(c, k, op.dados).trim();
      if (v) texto(ctx, c, v, b, W, op);
    } else if (c.tipo === 'lista') {
      lista(ctx, c, k.itens.slice(0, 7), b, W, op);
    } else if (c.tipo === 'selo') {
      const v = valorDe(c, k, op.dados).trim();
      if (v) selo(ctx, c, v, b, W, op);
    }
    ctx.restore();
    if (op.previa && op.selecionada === c.id) {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.setLineDash([16, 10]);
      ctx.shadowColor = 'rgba(0,0,0,.6)';
      ctx.shadowBlur = 6;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      // alça para aumentar e diminuir (canto de baixo, à direita)
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x + b.w, b.y + b.h, W * 0.022, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.55)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Peça de cima que está no ponto (frações da arte). */
export function camadaEm(estilo: EstiloArte, x: number, y: number): CamadaArte | null {
  for (let i = estilo.camadas.length - 1; i >= 0; i--) {
    const c = estilo.camadas[i];
    if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return c;
  }
  return null;
}

function canvasDe(formato: FormatoArte): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = FORMATOS_ARTE[formato].w;
  cv.height = FORMATOS_ARTE[formato].h;
  return [cv, cv.getContext('2d')!];
}
const paraBlob = (cv: HTMLCanvasElement) => new Promise<Blob>((ok, erro) => cv.toBlob((b) => (b ? ok(b) : erro(new Error('Não foi possível gerar a imagem.'))), 'image/jpeg', 0.92));

export async function arteEmImagem(estilo: EstiloArte, k: ConteudoArte, op: OpcoesArte): Promise<Blob> {
  const [cv, ctx] = canvasDe(op.formato);
  desenharArte(ctx, estilo, k, { ...op, previa: false, selecionada: null });
  return paraBlob(cv);
}

/** Capa + um slide por item + slide final. */
export async function carrosselEmImagens(estilo: EstiloArte, k: ConteudoArte, op: OpcoesArte, fim: { titulo: string; subtitulo: string }): Promise<Blob[]> {
  const out = [await arteEmImagem(estilo, k, op)];
  const base = { ...op, foto: null };
  for (let i = 0; i < k.itens.length; i++) out.push(await arteEmImagem(ESTILO_SLIDE, { titulo: k.itens[i], subtitulo: k.titulo, chamada: '', preco: String(i + 1).padStart(2, '0'), itens: [] }, base));
  out.push(await arteEmImagem(ESTILO_FINAL, { titulo: fim.titulo, subtitulo: fim.subtitulo, chamada: '', preco: '', itens: [] }, base));
  return out;
}

export function tipoVideo(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const [mime, ext] of [
    ['video/mp4;codecs=avc1.42E01E', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9', 'webm'],
    ['video/webm', 'webm'],
  ] as const)
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  return null;
}

/** Vídeo curto: a arte com as fotos trocando (1,6 s cada, com transição e zoom suave). */
export async function videoDasFotos(estilo: EstiloArte, k: ConteudoArte, op: OpcoesArte, fotos: HTMLImageElement[], progresso: (p: number) => void): Promise<{ blob: Blob; ext: string }> {
  const tipo = tipoVideo();
  if (!tipo) throw new Error('Este navegador não grava vídeo. Use o Chrome ou o Safari atualizados.');
  const [cv, ctx] = canvasDe(op.formato);
  const [cv2, ctx2] = canvasDe(op.formato);
  const fps = 30;
  const porFoto = 1.6, troca = 0.4;
  const lista = fotos.length ? fotos : [null];
  const total = lista.length * porFoto + 0.6;
  const stream = cv.captureStream(fps);
  const rec = new MediaRecorder(stream, { mimeType: tipo.mime, videoBitsPerSecond: 6_000_000 });
  const partes: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && partes.push(e.data);
  const fim = new Promise<void>((ok) => (rec.onstop = () => ok()));
  const quadro = (t: number) => {
    const i = Math.min(lista.length - 1, Math.floor(t / porFoto));
    const dentro = t - i * porFoto;
    const aj = (d: number) => ({ ...op.ajuste, zoom: op.ajuste.zoom * (1 + 0.08 * Math.min(1, d / porFoto)) });
    desenharArte(ctx, estilo, k, { ...op, previa: false, selecionada: null, foto: lista[i], ajuste: aj(dentro) });
    const prox = lista[i + 1];
    if (prox !== undefined && dentro > porFoto - troca) {
      desenharArte(ctx2, estilo, k, { ...op, previa: false, selecionada: null, foto: prox, ajuste: aj(0) });
      ctx.globalAlpha = (dentro - (porFoto - troca)) / troca;
      ctx.drawImage(cv2, 0, 0);
      ctx.globalAlpha = 1;
    }
  };
  quadro(0);
  rec.start(250);
  const inicio = performance.now();
  await new Promise<void>((ok) => {
    const passo = () => {
      const t = (performance.now() - inicio) / 1000;
      if (t >= total) return ok();
      quadro(t);
      progresso(t / total);
      requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  });
  rec.stop();
  await fim;
  stream.getTracks().forEach((s) => s.stop());
  progresso(1);
  return { blob: new Blob(partes, { type: tipo.mime.split(';')[0] }), ext: tipo.ext };
}

/** Folhas A4 deitadas com 8 panfletos cada (4 × 2) e marcas de corte, num PDF.
 *  Uma arte só: 8 cópias. Várias (um cupom por panfleto): 8 por folha, na ordem. */
export async function folhaPanfletos(artes: Blob[]): Promise<Blob> {
  const W = 3508, H = 2480, cw = 877, ch = 1240;
  const lista = artes.length === 1 ? Array(8).fill(artes[0]) as Blob[] : artes;
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  for (let f = 0; f * 8 < lista.length; f++) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 8 && f * 8 + k < lista.length; k++) {
      const img = await createImageBitmap(lista[f * 8 + k]);
      ctx.drawImage(img, (k % 4) * cw, Math.floor(k / 4) * ch, cw, ch);
      img.close();
    }
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.lineWidth = 3;
    const t = 36;
    ctx.beginPath();
    for (let i = 1; i < 4; i++) {
      ctx.moveTo(i * cw, 0); ctx.lineTo(i * cw, t);
      ctx.moveTo(i * cw, H - t); ctx.lineTo(i * cw, H);
    }
    ctx.moveTo(0, ch); ctx.lineTo(t, ch);
    ctx.moveTo(W - t, ch); ctx.lineTo(W, ch);
    ctx.stroke();
    if (f > 0) pdf.addPage('a4', 'landscape');
    pdf.addImage(cv.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, 297, 210);
  }
  return pdf.output('blob');
}
