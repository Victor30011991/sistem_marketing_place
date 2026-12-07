import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('cupons de panfleto', () => {
  it('gera códigos únicos, publica só o resumo e cada um vale uma vez', async () => {
    const m = await import('../src/core/cupons');
    const l = m.novoLote('VIZ', 40);
    expect(l.lote!.codigos).toHaveLength(40);
    expect(new Set(l.lote!.codigos).size).toBe(40);
    expect(l.lote!.codigos.every((c) => /^VIZ[2-9A-HJKMNP-Z]{4}$/.test(c))).toBe(true);
    const pub = m.cuponsParaCardapio([l]);
    expect(pub[0].c).toBe('');
    expect(JSON.stringify(pub)).not.toContain(l.lote!.codigos[0]);
    const [a, b] = l.lote!.codigos;
    expect(m.avaliarCupom(pub, a.toLowerCase(), 5000)).toEqual({ ok: true, codigo: a, desconto: 500 });
    expect(m.avaliarCupom(pub, 'VIZ', 5000).ok).toBe(false);
    const usado = m.marcarUsados([l], [a])!;
    const pub2 = m.cuponsParaCardapio(usado);
    expect(m.avaliarCupom(pub2, a, 5000).ok).toBe(false);
    expect(m.avaliarCupom(pub2, b, 5000).ok).toBe(true);
    expect(m.marcarUsados(usado, [a])).toBeNull();
    expect(m.cuponsDe(JSON.parse(JSON.stringify(usado)))[0].lote!.usados).toEqual([a]);
  });
  it('resumo igual ao do catálogo', async () => {
    const { resumoCodigo } = await import('../src/core/cupons');
    const m: { exports: { resumoCodigo?: (c: string) => string } } = { exports: {} };
    new Function('module', readFileSync('public/cardapio/lib.js', 'utf8'))(m);
    const L = m.exports as { resumoCodigo: (c: string) => string };
    for (const c of ['VIZ7K3P', 'A', 'PANF2222']) expect(L.resumoCodigo(c)).toBe(resumoCodigo(c));
  });
});
