/**
 * Cupons do catálogo: a loja cadastra, o cliente digita no pedido e o desconto vai na mensagem,
 * no pedido da nuvem (escrito nas observações) e na venda do PDV.
 */
import type { CupomCardapio } from '../types';
import { newId } from './normalize';
import { formatBRL } from './money';

export const CUPONS_MAX = 30;
/** códigos por lote de panfleto (20 folhas de 8) */
export const LOTE_MAX = 160;
/** sem 0/O, 1/I/L: fácil de ler e digitar */
const LETRAS_LOTE = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

/** Resumo do código (FNV-1a 32 bits, base 36). O catálogo publica só isto, não os códigos dos panfletos. Igual ao lib.js. */
export function resumoCodigo(c: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < c.length; i++) {
    h ^= c.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** Mais `n` códigos únicos para o lote: começo + 4 letras (ex.: VIZ7K3P). */
export function gerarCodigos(prefixo: string, n: number, ja: string[] = [], sorte: () => number = Math.random): string[] {
  const pre = limparCodigo(prefixo).slice(0, 12) || 'CUPOM';
  const usados = new Set(ja);
  const out: string[] = [];
  const max = Math.max(0, Math.min(n, LOTE_MAX - ja.length));
  let tentativas = 0;
  while (out.length < max && tentativas++ < max * 50) {
    let c = pre;
    for (let i = 0; i < 4; i++) c += LETRAS_LOTE[Math.floor(sorte() * LETRAS_LOTE.length)];
    if (!usados.has(c)) {
      usados.add(c);
      out.push(c);
    }
  }
  return out;
}

export function novoLote(prefixo = 'VIZ', n = 40): CupomCardapio {
  return { id: newId(), codigo: limparCodigo(prefixo), tipo: 'pct', valor: 10, minimo: 0, ativo: true, nota: 'Panfleto porta a porta', lote: { codigos: gerarCodigos(prefixo, n), usados: [] } };
}

/** Códigos do lote ainda não usados. */
export function livresDoLote(c: CupomCardapio): string[] {
  if (!c.lote) return [];
  const u = new Set(c.lote.usados);
  return c.lote.codigos.filter((x) => !u.has(x));
}

/** Livres que ainda não foram impressos. */
export function paraImprimir(c: CupomCardapio): string[] {
  const imp = new Set(c.lote?.impressos ?? []);
  return livresDoLote(c).filter((x) => !imp.has(x));
}

/** Lote de panfleto que a arte usa: o primeiro valendo com código livre. */
export function loteDoPanfleto(cupons: CupomCardapio[], hoje = hojeISO()): CupomCardapio | null {
  return cupons.find((c) => c.lote && cupomValendo(c, hoje) && livresDoLote(c).length > 0) ?? null;
}

/** "10%" ou "R$ 5,00" */
export function descontoCurto(c: CupomCardapio): string {
  return c.tipo === 'pct' ? `${c.valor}%` : formatBRL(c.valor);
}

/** Acha o lote de um código ("VIZ7K3P" → o cupom VIZ). */
export function loteDoCodigo(cupons: CupomCardapio[], codigo: string): CupomCardapio | null {
  const cod = limparCodigo(codigo);
  return cupons.find((c) => c.lote?.codigos.includes(cod)) ?? null;
}

/** Marca como usados os códigos de panfleto que apareceram em pedidos. Devolve null se nada mudou. */
export function marcarUsados(cupons: CupomCardapio[], codigos: string[]): CupomCardapio[] | null {
  let mudou = false;
  const out = cupons.map((c) => {
    if (!c.lote) return c;
    const novos = codigos.map(limparCodigo).filter((x) => c.lote!.codigos.includes(x) && !c.lote!.usados.includes(x));
    if (!novos.length) return c;
    mudou = true;
    return { ...c, lote: { ...c.lote, usados: [...new Set([...c.lote.usados, ...novos])] } };
  });
  return mudou ? out : null;
}

/** "primeira 10" → "PRIMEIRA10": só letras e números, até 20. */
export function limparCodigo(c: string): string {
  return c
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 20);
}

export function novoCupom(): CupomCardapio {
  return { id: newId(), codigo: '', tipo: 'pct', valor: 10, minimo: 0, ativo: true };
}

export function cuponsDe(raw: unknown): CupomCardapio[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, CUPONS_MAX).flatMap((x): CupomCardapio[] => {
    if (!x || typeof x !== 'object') return [];
    const o = x as Record<string, unknown>;
    const tipo = o.tipo === 'valor' ? 'valor' : 'pct';
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
    const valor = tipo === 'pct' ? Math.min(90, n(o.valor)) : n(o.valor);
    const c: CupomCardapio = {
      id: typeof o.id === 'string' && o.id ? o.id : newId(),
      codigo: limparCodigo(typeof o.codigo === 'string' ? o.codigo : ''),
      tipo,
      valor,
      minimo: n(o.minimo),
      ativo: o.ativo !== false,
    };
    if (typeof o.ate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.ate)) c.ate = o.ate;
    if (typeof o.nota === 'string' && o.nota.trim()) c.nota = o.nota.trim().slice(0, 80);
    const l = o.lote as Record<string, unknown> | undefined;
    if (l && typeof l === 'object' && Array.isArray(l.codigos)) {
      const lista = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((x): x is string => typeof x === 'string').map(limparCodigo).filter(Boolean))] : []);
      const codigos = lista(l.codigos).slice(0, LOTE_MAX);
      c.lote = { codigos, usados: lista(l.usados).filter((x) => codigos.includes(x)) };
      const imp = lista(l.impressos).filter((x) => codigos.includes(x));
      if (imp.length) c.lote.impressos = imp;
    }
    return [c];
  });
}

/** Dia local AAAA-MM-DD. */
export function hojeISO(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function cupomValendo(c: CupomCardapio, hoje = hojeISO()): boolean {
  return c.ativo && !!c.codigo && c.valor > 0 && (!c.ate || c.ate >= hoje);
}

/** Para o catálogo público: c = código, t = p (%) ou v (centavos), v = valor, m = mínimo, a = até. */
export interface CupomPublicado {
  /** código (vazio nos lotes de panfleto) */
  c: string;
  /** lote de panfleto: resumos dos códigos que ainda valem */
  h?: string[];
  t: 'p' | 'v';
  v: number;
  m: number;
  a?: string;
}

export function cuponsParaCardapio(cupons: CupomCardapio[], hoje = hojeISO()): CupomPublicado[] {
  const vistos = new Set<string>();
  return cupons
    .filter((c) => cupomValendo(c, hoje))
    .filter((c) => (c.lote ? livresDoLote(c).length > 0 : !vistos.has(c.codigo) && vistos.add(c.codigo)))
    .map((c): CupomPublicado => ({
      c: c.lote ? '' : c.codigo,
      ...(c.lote ? { h: livresDoLote(c).map(resumoCodigo) } : {}),
      t: c.tipo === 'pct' ? 'p' : 'v',
      v: c.valor,
      m: c.minimo,
      ...(c.ate ? { a: c.ate } : {}),
    }));
}

/** Mesma conta do catálogo (lib.js avaliarCupom). */
export function avaliarCupom(cupons: CupomPublicado[], codigo: string, sub: number, hoje = hojeISO()): { ok: true; codigo: string; desconto: number } | { ok: false; erro: string } {
  const cod = limparCodigo(codigo);
  if (!cod) return { ok: false, erro: 'Digite o cupom.' };
  const r = resumoCodigo(cod);
  const c = cupons.find((x) => (x.h ? x.h.includes(r) : x.c === cod));
  if (!c) return { ok: false, erro: 'Esse cupom não existe ou já foi usado. Confira as letras.' };
  if (c.a && c.a < hoje) return { ok: false, erro: 'Esse cupom já venceu.' };
  if (c.m > 0 && sub < c.m) return { ok: false, erro: `Esse cupom vale para pedidos a partir de ${formatBRL(c.m)}.` };
  const desconto = Math.min(sub, c.t === 'p' ? Math.round((sub * c.v) / 100) : c.v);
  return { ok: true, codigo: cod, desconto };
}

export function textoCupom(c: CupomCardapio): string {
  const quanto = c.tipo === 'pct' ? `${c.valor}% de desconto` : `${formatBRL(c.valor)} de desconto`;
  const min = c.minimo > 0 ? ` em pedidos a partir de ${formatBRL(c.minimo)}` : '';
  const ate = c.ate ? ` até ${c.ate.split('-').reverse().slice(0, 2).join('/')}` : '';
  return `${quanto}${min}${ate}`;
}

/** O catálogo escreve "Cupom PRIMEIRA10 (− R$ 5,00)" nas observações do pedido. */
export function cupomDoTexto(obs: string): { cupom: string; desconto: number } | null {
  const m = /Cupom ([A-Z0-9]{1,20}) \(− R\$\s?([\d.]+,\d{2})\)/.exec(obs);
  if (!m) return null;
  const centavos = Math.round(Number(m[2].replace(/\./g, '').replace(',', '.')) * 100);
  return Number.isFinite(centavos) && centavos > 0 ? { cupom: m[1], desconto: centavos } : null;
}

/** Final da mensagem de saudade com o cupom e o link do catálogo ("volte e ganhe"). */
export function conviteCupom(c: CupomCardapio | null, link: string): string {
  const partes: string[] = [];
  if (c) partes.push(`Para matar a saudade: use o cupom *${c.codigo}* no pedido e ganhe ${textoCupom(c)}.`);
  if (link) partes.push(`Nosso catálogo: ${link}`);
  return partes.length ? '\n\n' + partes.join('\n') : '';
}
