// O envio do logo da academia: que arquivo vale, a redução no navegador (PNG com
// transparência, no máximo 480 × 240 px, com teto de peso), o envio ao Storage da
// própria academia e a remoção do logo antigo.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('firebase/storage', () => ({
  ref: vi.fn((storage, path) => ({ path })),
  uploadBytes: vi.fn(async () => {}),
  getDownloadURL: vi.fn(async (r) => `https://firebasestorage.googleapis.com/v0/b/b/o/${encodeURIComponent(r.path)}?alt=media&token=t`),
  deleteObject: vi.fn(async (r) => {
    if (r.path.includes('sumiu')) throw Object.assign(new Error('x'), { code: 'storage/object-not-found' });
    if (r.path.includes('falha')) throw Object.assign(new Error('x'), { code: 'storage/unauthorized' });
  }),
}));
const bitmap = vi.hoisted(() => ({ atual: null }));
vi.mock('../leadPhoto.js', () => ({ loadBitmap: vi.fn(async () => bitmap.atual) }));

const { ref, uploadBytes, deleteObject } = await import('firebase/storage');
const { logoFileProblem, logoScale, processLogoBlob, uploadGymLogo, deleteGymLogo } = await import('../gymLogo.js');

const arquivo = (type, size = 1000) => ({ type, size });
const urlDe = (path) => `https://firebasestorage.googleapis.com/v0/b/b/o/${encodeURIComponent(path)}?alt=media&token=t`;

describe('logoFileProblem', () => {
  it('aceita PNG e WebP', () => {
    expect(logoFileProblem(arquivo('image/png'))).toBeNull();
    expect(logoFileProblem(arquivo('image/webp'))).toBeNull();
  });

  it('recusa SVG, JPEG, GIF e o que não é imagem', () => {
    for (const tipo of ['image/svg+xml', 'image/jpeg', 'image/gif', 'text/html', '']) {
      expect(logoFileProblem(arquivo(tipo))).toBe('Use um arquivo PNG ou WebP.');
    }
  });

  it('recusa o que passa de 5 MB e a falta de arquivo', () => {
    expect(logoFileProblem(arquivo('image/png', 5 * 1024 * 1024))).toBeNull();
    expect(logoFileProblem(arquivo('image/png', 5 * 1024 * 1024 + 1))).toBe('O arquivo passa de 5 MB. Use um logo menor.');
    expect(logoFileProblem(null)).toBe('Escolha um arquivo.');
  });
});

describe('logoScale', () => {
  it('reduz até caber em 480 × 240, sem aumentar imagem pequena', () => {
    expect(logoScale(960, 240)).toBe(0.5);
    expect(logoScale(480, 600)).toBe(0.4);
    expect(logoScale(100, 50)).toBe(1);
    expect(logoScale(480, 240)).toBe(1);
  });
});

describe('processLogoBlob', () => {
  const canvases = [];
  let pesos;
  beforeEach(() => {
    canvases.length = 0;
    pesos = [];
    bitmap.atual = { width: 1200, height: 300, close: vi.fn() };
    globalThis.document = {
      createElement: () => {
        const c = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb, tipo) => cb({ size: pesos.shift(), type: tipo }) };
        canvases.push(c);
        return c;
      },
    };
  });

  it('devolve um PNG reduzido para a largura máxima', async () => {
    pesos = [40_000];
    const blob = await processLogoBlob(arquivo('image/png'));
    expect(blob.type).toBe('image/png');
    expect(canvases).toHaveLength(1);
    expect([canvases[0].width, canvases[0].height]).toEqual([480, 120]);
    expect(bitmap.atual.close).toHaveBeenCalledTimes(1);
  });

  it('se ficar pesado, tenta uma vez numa escala menor', async () => {
    pesos = [600 * 1024, 200 * 1024];
    const blob = await processLogoBlob(arquivo('image/webp'));
    expect(blob.size).toBe(200 * 1024);
    expect(canvases.map((c) => c.width)).toEqual([480, 288]);
  });

  it('se continuar pesado, recusa em vez de subir o arquivo e ainda libera a imagem', async () => {
    pesos = [900 * 1024, 700 * 1024];
    await expect(processLogoBlob(arquivo('image/png'))).rejects.toThrow('pesado demais');
    expect(bitmap.atual.close).toHaveBeenCalledTimes(1);
  });

  it('um logo pequeno sobe no tamanho que tem', async () => {
    bitmap.atual = { width: 200, height: 60, close: vi.fn() };
    pesos = [3000];
    await processLogoBlob(arquivo('image/png'));
    expect([canvases[0].width, canvases[0].height]).toEqual([200, 60]);
  });
});

describe('uploadGymLogo', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('sobe um PNG na pasta de logo da academia e devolve o link e o caminho', async () => {
    const blob = { size: 1 };
    const { url, path } = await uploadGymLogo({}, 'stronix', 'dark', blob);
    expect(path).toMatch(/^tenants\/stronix\/logo\/escuro-[a-z0-9]+\.png$/);
    expect(ref).toHaveBeenCalledWith({}, path);
    expect(uploadBytes).toHaveBeenCalledWith({ path }, blob, { contentType: 'image/png' });
    expect(url).toContain(encodeURIComponent(path));
  });

  it('o logo claro vai com o prefixo próprio', async () => {
    const { path } = await uploadGymLogo({}, 'stronix', 'light', {});
    expect(path).toMatch(/^tenants\/stronix\/logo\/claro-/);
  });
});

describe('deleteGymLogo', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('apaga o arquivo de um logo da própria academia, pela URL gravada', async () => {
    await deleteGymLogo({}, urlDe('tenants/stronix/logo/escuro-abc.png'), 'stronix');
    expect(deleteObject).toHaveBeenCalledWith({ path: 'tenants/stronix/logo/escuro-abc.png' });
  });

  it('não apaga nada de outra academia, de outra pasta, nem sem URL', async () => {
    await deleteGymLogo({}, urlDe('tenants/outra/logo/escuro-abc.png'), 'stronix');
    await deleteGymLogo({}, urlDe('tenants/stronix/leads/L1/avatar.jpg'), 'stronix');
    await deleteGymLogo({}, '', 'stronix');
    await deleteGymLogo({}, null, 'stronix');
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('tolera o arquivo que já sumiu e repassa outro erro', async () => {
    await expect(deleteGymLogo({}, urlDe('tenants/stronix/logo/sumiu-1.png'), 'stronix')).resolves.toBeUndefined();
    await expect(deleteGymLogo({}, urlDe('tenants/stronix/logo/falha-1.png'), 'stronix')).rejects.toThrow();
  });
});
