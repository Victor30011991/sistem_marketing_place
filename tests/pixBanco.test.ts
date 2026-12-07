import { describe, expect, it } from 'vitest';
import { cfgOrcamento, chavePix, lerPixBanco, pixCopiaECola, pixSemValor } from '../src/core/orcamentos';

// formato de um QR estático da Nubank (dados de exemplo, CRC calculado)
function comCrc(corpo: string) {
  let c = 0xffff;
  for (const b of Buffer.from(corpo)) {
    c ^= b << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return corpo + c.toString(16).toUpperCase().padStart(4, '0');
}
const f = (id: string, v: string) => id + String(v.length).padStart(2, '0') + v;
const UUID = '0eb7f769-d66f-4e24-b3f2-8d8d0b2e684f';
const banco = comCrc(f('00', '01') + f('26', f('00', 'BR.GOV.BCB.PIX') + f('01', UUID)) + f('52', '0000') + f('53', '986') + f('58', 'BR') + f('59', '00.000.000 LOJA EXEMPLO L') + f('60', 'SAO PAULO') + f('61', '05409000') + f('62', f('05', 'NBJj92uxfQQPKcP9dmzff')) + '6304');

describe('Pix copia e cola do banco', () => {
  it('lê chave aleatória, nome e cidade', () => {
    expect(lerPixBanco(banco)).toMatchObject({ ok: true, tipo: 'aleatoria', chave: UUID, nome: '00.000.000 LOJA EXEMPLO L', cidade: 'SAO PAULO', temValor: false });
  });

  it('aceita o código colado com quebra de linha', () => {
    expect(lerPixBanco(banco.slice(0, 40) + '\n' + banco.slice(40)).ok).toBe(true);
  });

  it('recusa código cortado ou que não é Pix', () => {
    expect(lerPixBanco(banco.slice(0, -1)).ok).toBe(false);
    expect(lerPixBanco('63.130.981/0001-01').ok).toBe(false);
  });

  it('a placa usa o código do banco tal e qual; com valor, monta com a mesma chave', () => {
    const l = lerPixBanco(banco);
    if (!l.ok) throw new Error();
    const cfg = cfgOrcamento({ pixTipo: l.tipo, pixChave: l.chave, pixNome: l.nome, pixCidade: l.cidade, pixOriginal: l.codigo });
    expect(cfg.pixOriginal).toBe(banco);
    expect(pixSemValor(cfg)).toBe(banco);
    const comValor = pixCopiaECola(cfg, 1500, 'PED1')!;
    expect(lerPixBanco(comValor)).toMatchObject({ ok: true, chave: UUID, temValor: true });
  });

  it('se a loja trocou a chave, não usa o código antigo', () => {
    const cfg = cfgOrcamento({ pixTipo: 'celular', pixChave: '86999990000', pixNome: 'X', pixCidade: 'Y', pixOriginal: banco });
    expect(pixSemValor(cfg)).not.toBe(banco);
    expect(lerPixBanco(pixSemValor(cfg)!)).toMatchObject({ ok: true, chave: '+5586999990000' });
  });

  it('o CNPJ digitado vira uma chave diferente da aleatória (era o erro)', () => {
    expect(chavePix('cnpj', '63.130.981/0001-01')).toBe('63130981000101');
    expect(chavePix('cnpj', '63.130.981/0001-01')).not.toBe(UUID);
  });
});
