import { describe, expect, it } from 'vitest';
import { dadosArteLoja, hora, horariosTexto, preencher, textoQr } from '../src/core/arteLoja';
import { pixSemValor } from '../src/core/orcamentos';
import { defaultStore } from '../src/core/defaults';
import type { ConfigOrcamento, HorarioDia } from '../src/types';

const d = (abre: string, fecha: string): HorarioDia => ({ aberto: true, abre, fecha });
const F: HorarioDia = { aberto: false, abre: '', fecha: '' };

describe('arte da loja', () => {
  it('horas curtas', () => {
    expect(hora('08:00')).toBe('8h');
    expect(hora('13:30')).toBe('13h30');
  });

  it('junta os dias com o mesmo horário', () => {
    const hs = [F, d('08:00', '18:00'), d('08:00', '18:00'), d('08:00', '18:00'), d('08:00', '18:00'), d('08:00', '18:00'), d('08:00', '13:00')];
    expect(horariosTexto(hs)).toBe('Segunda a sexta: 8h às 18h\nSábado: 8h às 13h\nDomingo: Fechado');
    expect(horariosTexto(undefined)).toBe('');
  });

  it('preenche os campos e some com a linha vazia', () => {
    const dados = { loja: 'Temperei', horarios: 'Seg: 8h', pixNome: 'Samara', pixChave: '', pix: null, catalogo: 'https://x/pedir', catalogoTexto: 'x/pedir', cartao: 'https://x/', cartaoTexto: 'x', cartaoPanfleto: 'https://x/?o=panfleto#/loja', endereco: 'Rua A, 1', telefone: '(86) 9999', cupom: '', cupomDesconto: '', instagram: '@t', instagramUrl: '', whatsapp: '', whatsappUrl: '' };
    expect(preencher('{pix_nome}\n{pix_chave}', dados)).toBe('Samara');
    expect(preencher('Confira o catálogo da {loja}!', dados)).toBe('Confira o catálogo da Temperei!');
    expect(preencher('Siga {instagram} · {whatsapp}', dados)).toBe('Siga @t ·');
    expect(preencher('{desconhecido}', dados)).toBe('{desconhecido}');
    expect(textoQr('catalogo', '', dados)).toBe('https://x/pedir');
    expect(textoQr('pix', '', dados)).toBeNull();
    expect(textoQr('link', 'https://g.page/x', dados)).toBe('https://g.page/x');
  });

  it('Pix sem valor e chave legível', () => {
    const cfg = { pixTipo: 'cnpj', pixChave: '63.130.981/0001-01', pixNome: 'Samara Alves', pixCidade: 'Parnaíba' } as ConfigOrcamento;
    const pix = pixSemValor(cfg)!;
    expect(pix).toContain('br.gov.bcb.pix');
    expect(pix).not.toMatch(/54\d\d\d+\.\d\d/);
    const l = defaultStore();
    const dd = dadosArteLoja({ ...l, vitrine: { ...(l.vitrine ?? {}), linkCurto: 'temperei.github.io' } } as typeof l, cfg, 'https://a.github.io/s/');
    expect(dd.pixChave).toBe('CNPJ 63.130.981/0001-01');
    expect(dd.catalogo).toBe('https://temperei.github.io/pedir');
    expect(dd.catalogoTexto).toBe('temperei.github.io/pedir');
    expect(dd.cartao).toBe('https://temperei.github.io/');
    expect(dd.cartaoTexto).toBe('temperei.github.io');
    expect(textoQr('cartao', '', dd)).toBe('https://temperei.github.io/');
    expect(textoQr(undefined, '', dd)).toBe('https://temperei.github.io/');
    const sem = dadosArteLoja(l, cfg, 'https://a.github.io/s/');
    expect(sem.cartao).toMatch(/cardapio\/#\/loja$/);
  });
});

describe('panfleto', () => {
  it('QR do panfleto vai para o cartão marcado como panfleto, com endereço e telefone', async () => {
    const d = dadosArteLoja({ ...defaultStore(), endereco: 'Av. X, 10' }, null, 'https://a.github.io/s/');
    expect(textoQr('panfleto', undefined, d)).toBe('https://a.github.io/s/cardapio/?o=panfleto#/loja');
    expect(preencher('{endereco}\n{telefone}', d)).toContain('Av. X, 10');
  });
  it('estilo panfleto existe e tem QR panfleto', async () => {
    const { ESTILOS_PRONTOS, FORMATOS_ARTE } = await import('../src/core/estilosArte');
    const e = ESTILOS_PRONTOS.find((x) => x.id === 'panfleto')!;
    expect(e.camadas.some((c) => c.tipo === 'qr' && c.qr === 'panfleto')).toBe(true);
    expect(FORMATOS_ARTE.panfleto.w / FORMATOS_ARTE.panfleto.h).toBeCloseTo(74 / 105, 2);
  });
});
