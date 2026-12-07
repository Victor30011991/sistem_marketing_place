/**
 * Arte da loja (placa do balcão, story fixo): horários, Pix e catálogo saem do cadastro
 * e entram na arte pelos campos entre chaves ({horarios}, {pix_nome}…), que continuam editáveis.
 */
import type { ConfigOrcamento, HorarioDia, StoreInfo } from '../types';
import { DIAS, linkCardapio, vitrineDe } from './vitrine';
import { contatosLoja, pixSemValor } from './orcamentos';
import { cuponsDe, descontoCurto, livresDoLote, loteDoPanfleto, paraImprimir } from './cupons';

export interface DadosArte {
  loja: string;
  horarios: string;
  pixNome: string;
  /** "CNPJ 63.130.981/0001-01", "(86) 99999-0000"… */
  pixChave: string;
  /** Pix copia e cola sem valor (para o QR) */
  pix: string | null;
  /** link do catálogo (para o QR) */
  catalogo: string;
  /** o mesmo link, curto para ler: temperei.github.io/pedir */
  catalogoTexto: string;
  /** cartão de visitas da loja (para o QR "Catálogo" das placas): de lá a pessoa vai ao catálogo, Instagram e WhatsApp */
  cartao: string;
  /** temperei.github.io */
  cartaoTexto: string;
  /** cartão de visitas marcado como "panfleto" (o pedido chega dizendo de onde veio) */
  cartaoPanfleto: string;
  endereco: string;
  telefone: string;
  /** cupom de panfleto desta arte (na prévia, o primeiro livre do lote) */
  cupom: string;
  /** "10%" */
  cupomDesconto: string;
  instagram: string;
  instagramUrl: string;
  whatsapp: string;
  whatsappUrl: string;
}

/** "08:00" → "8h", "08:30" → "8h30" */
export function hora(h: string): string {
  const [hh, mm] = h.split(':');
  const n = Number(hh);
  if (!Number.isFinite(n)) return h;
  return `${n}h${mm && mm !== '00' ? mm : ''}`;
}

const SEMANA = [1, 2, 3, 4, 5, 6, 0];
/** Junta os dias seguidos com o mesmo horário: "Segunda a sexta: 8h às 18h". */
export function horariosTexto(hs: HorarioDia[] | undefined): string {
  if (!hs || hs.length !== 7) return '';
  const desc = (d: HorarioDia) => (d.aberto ? `${hora(d.abre)} às ${hora(d.fecha)}` : 'Fechado');
  const grupos: { de: number; ate: number; t: string }[] = [];
  for (const d of SEMANA) {
    const t = desc(hs[d]);
    const g = grupos[grupos.length - 1];
    if (g && g.t === t) g.ate = d;
    else grupos.push({ de: d, ate: d, t });
  }
  const nome = (i: number) => DIAS[i].replace('-feira', '');
  return grupos
    .map((g) => `${g.de === g.ate ? nome(g.de) : `${nome(g.de)} a ${nome(g.ate).toLowerCase()}`}: ${g.t}`)
    .join('\n');
}

function chaveLegivel(cfg: ConfigOrcamento): string {
  const c = cfg.pixChave.trim();
  const d = c.replace(/\D/g, '');
  if (cfg.pixTipo === 'cnpj' && d.length === 14) return `CNPJ ${d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}`;
  if (cfg.pixTipo === 'cpf' && d.length === 11) return `CPF ${d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')}`;
  // chave aleatória não diz nada para o cliente: a arte mostra só o nome (o QR leva a chave)
  if (cfg.pixTipo === 'aleatoria') return '';
  if (cfg.pixTipo === 'celular') {
    const n = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d;
    return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : c;
  }
  return c;
}

function cupomDaArte(loja: StoreInfo): { cupom: string; cupomDesconto: string } {
  const l = loteDoPanfleto(cuponsDe(vitrineDe(loja).cupons));
  return l ? { cupom: paraImprimir(l)[0] ?? livresDoLote(l)[0], cupomDesconto: descontoCurto(l) } : { cupom: '', cupomDesconto: '' };
}

/** A mesma arte com o cupom de um panfleto: o código aparece escrito e vai dentro do QR. */
export function comCupom(d: DadosArte, codigo: string): DadosArte {
  const base = d.cartaoPanfleto.replace(/&c=[A-Z0-9]*/, '');
  return { ...d, cupom: codigo, cartaoPanfleto: base.replace('?o=panfleto', `?o=panfleto&c=${codigo}`) };
}

export function dadosArteLoja(loja: StoreInfo, cfg: ConfigOrcamento | null, baseSistema: string): DadosArte {
  const d = dadosSemCupom(loja, cfg, baseSistema);
  return d.cupom ? comCupom(d, d.cupom) : d;
}

function dadosSemCupom(loja: StoreInfo, cfg: ConfigOrcamento | null, baseSistema: string): DadosArte {
  const v = vitrineDe(loja);
  const dominio = (v.linkCurto ?? '').trim();
  const catalogo = dominio ? `https://${dominio}/pedir` : linkCardapio(baseSistema);
  const cartao = dominio ? `https://${dominio}/` : linkCardapio(baseSistema).replace(/\?.*$/, '') + '#/loja';
  const { insta, whats } = contatosLoja(loja);
  const w = whats.replace(/\D/g, '');
  return {
    loja: loja.nomeFantasia?.trim() || 'Nossa loja',
    horarios: horariosTexto(v.horarios),
    pixNome: cfg?.pixNome.trim() ?? '',
    pixChave: cfg?.pixChave.trim() ? chaveLegivel(cfg) : '',
    pix: cfg ? pixSemValor(cfg) : null,
    catalogo,
    catalogoTexto: catalogo.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    cartao,
    cartaoPanfleto: `${linkCardapio(baseSistema)}?o=panfleto#/loja`,
    endereco: (loja.endereco ?? '').trim(),
    telefone: whats || (loja.telefone ?? '').trim(),
    ...cupomDaArte(loja),
    cartaoTexto: cartao.replace(/^https?:\/\//, '').replace(/\/$/, '').replace(/#\/loja$/, ''),
    instagram: insta,
    instagramUrl: insta ? `https://instagram.com/${insta.slice(1)}` : '',
    whatsapp: whats,
    whatsappUrl: w ? `https://wa.me/${w.length <= 11 ? '55' + w : w}` : '',
  };
}

export const CAMPOS_LOJA: { chave: string; rotulo: string }[] = [
  { chave: '{loja}', rotulo: 'Nome da loja' },
  { chave: '{horarios}', rotulo: 'Horários' },
  { chave: '{pix_nome}', rotulo: 'Nome do Pix' },
  { chave: '{pix_chave}', rotulo: 'Chave Pix' },
  { chave: '{cartao}', rotulo: 'Link do cartão de visitas' },
  { chave: '{catalogo}', rotulo: 'Link direto do catálogo' },
  { chave: '{instagram}', rotulo: 'Instagram' },
  { chave: '{endereco}', rotulo: 'Endereço' },
  { chave: '{telefone}', rotulo: 'Telefone' },
  { chave: '{cupom}', rotulo: 'Cupom do panfleto' },
  { chave: '{cupom_desconto}', rotulo: 'Desconto do cupom' },
  { chave: '{whatsapp}', rotulo: 'WhatsApp' },
];

/** Troca os campos entre chaves pelos dados da loja. Campo vazio some com a linha. */
export function preencher(texto: string, d: DadosArte | undefined): string {
  if (!d || !texto.includes('{')) return texto;
  const mapa: Record<string, string> = {
    loja: d.loja,
    horarios: d.horarios,
    pix_nome: d.pixNome,
    pix_chave: d.pixChave,
    catalogo: d.catalogoTexto,
    cartao: d.cartaoTexto,
    endereco: d.endereco,
    telefone: d.telefone,
    cupom: d.cupom,
    cupom_desconto: d.cupomDesconto,
    instagram: d.instagram,
    whatsapp: d.whatsapp,
  };
  return texto
    .split('\n')
    .map((l) => {
      let vazio = false;
      const r = l.replace(/\{([a-z_]+)\}/g, (m, k: string) => {
        if (!(k in mapa)) return m;
        if (!mapa[k]) vazio = true;
        return mapa[k];
      });
      return vazio && !r.replace(/[\s:·-]/g, '') ? null : vazio ? r.replace(/\s+/g, ' ').trim() : r;
    })
    .filter((l): l is string => l !== null)
    .join('\n');
}

/** O que vai dentro de cada QR. */
export type FonteQr = 'pix' | 'cartao' | 'panfleto' | 'catalogo' | 'instagram' | 'whatsapp' | 'link';
export const FONTES_QR: { id: FonteQr; rotulo: string }[] = [
  { id: 'cartao', rotulo: 'Cartão de visitas (catálogo, Instagram e WhatsApp)' },
  { id: 'panfleto', rotulo: 'Cartão de visitas, contando como panfleto' },
  { id: 'catalogo', rotulo: 'Catálogo direto' },
  { id: 'pix', rotulo: 'Pix da loja' },
  { id: 'instagram', rotulo: 'Instagram' },
  { id: 'whatsapp', rotulo: 'WhatsApp' },
  { id: 'link', rotulo: 'Outro link' },
];
export function textoQr(fonte: FonteQr | undefined, link: string | undefined, d: DadosArte | undefined): string | null {
  if (!d) return null;
  switch (fonte ?? 'cartao') {
    case 'pix': return d.pix;
    case 'cartao': return d.cartao;
    case 'panfleto': return d.cartaoPanfleto;
    case 'catalogo': return d.catalogo;
    case 'instagram': return d.instagramUrl || null;
    case 'whatsapp': return d.whatsappUrl || null;
    case 'link': {
      const l = (link ?? '').trim();
      return l && /^[\x20-\x7e]+$/.test(l) ? l : null;
    }
  }
}
