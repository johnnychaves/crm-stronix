import { describe, it, expect } from 'vitest';
import {
  enderecoPermitido, ehJpeg, baixarJpeg, decidirFoto, lerFotos, caminhoDaFoto, urlDeDownload, ORIGEM_DA_FOTO, MAX_FOTO_BYTES,
} from '../_catracaFoto.js';

const BOA = 'https://axabc123xyz.compat.objectstorage.sa-saopaulo-1.oraclecloud.com/nextfitprod/clientes/123/foto.jpg';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
const resposta = (corpo, { status = 200, headers = {} } = {}) => new Response(corpo, { status, headers });

describe('enderecoPermitido', () => {
  it('aceita só https no armazenamento da Next Fit, no bucket nextfitprod', () => {
    expect(enderecoPermitido(BOA)).toBe(true);
    expect(enderecoPermitido(BOA.replace('https:', 'http:'))).toBe(false);
    expect(enderecoPermitido(BOA.replace('/nextfitprod/', '/outro/'))).toBe(false);
    expect(enderecoPermitido(BOA.replace('sa-saopaulo-1', 'us-ashburn-1'))).toBe(false);
    expect(enderecoPermitido('https://169.254.169.254/nextfitprod/x.jpg')).toBe(false);
    expect(enderecoPermitido('https://evil.com/axabc123xyz.compat.objectstorage.sa-saopaulo-1.oraclecloud.com/nextfitprod/x.jpg')).toBe(false);
    expect(enderecoPermitido(BOA.replace('https://', 'https://user:pass@'))).toBe(false);
    expect(enderecoPermitido(BOA.replace('.com/', '.com:8443/'))).toBe(false);
    expect(enderecoPermitido(`${BOA}${'a'.repeat(2100)}`)).toBe(false);
    expect(enderecoPermitido('não é endereço')).toBe(false);
  });
});

describe('ehJpeg', () => {
  it('confere os três primeiros bytes', () => {
    expect(ehJpeg(JPEG)).toBe(true);
    expect(ehJpeg(Buffer.from('<html>'))).toBe(false);
    expect(ehJpeg(Buffer.from([0xff, 0xd8]))).toBe(false);
  });
});

describe('baixarJpeg', () => {
  it('baixa o JPEG e não segue redirecionamento', async () => {
    let opcoes = null;
    const r = await baixarJpeg(BOA, { fetch: async (_url, o) => { opcoes = o; return resposta(JPEG); } });
    expect(r).toEqual({ ok: true, bytes: JPEG });
    expect(opcoes.redirect).toBe('manual');
    expect(opcoes.signal).toBeInstanceOf(AbortSignal);
  });

  it('recusa redirecionamento, erro, arquivo grande demais, o que não é JPEG e falha de rede', async () => {
    const motivo = async (fetch) => (await baixarJpeg(BOA, { fetch })).motivo;
    expect(await motivo(async () => resposta(null, { status: 302, headers: { location: 'https://x' } }))).toBe('resposta');
    expect(await motivo(async () => resposta('x', { status: 404 }))).toBe('resposta');
    expect(await motivo(async () => resposta(JPEG, { headers: { 'content-length': String(MAX_FOTO_BYTES + 1) } }))).toBe('grande');
    expect(await motivo(async () => resposta(Buffer.concat([JPEG, Buffer.alloc(MAX_FOTO_BYTES)])))).toBe('grande');
    expect(await motivo(async () => resposta('<html>'))).toBe('nao-jpeg');
    expect(await motivo(async () => { throw new TypeError('fetch failed'); })).toBe('rede');
  });
});

describe('decidirFoto', () => {
  const item = { url: BOA, origem: 'perfil' };

  it('grava quando o aluno não tem foto', () => {
    expect(decidirFoto({ lead: {}, ...item, usarFotoFacial: true })).toBe('gravar');
  });

  it('nunca mexe na foto posta à mão, nem na antiga sem origem, nem na removida à mão', () => {
    expect(decidirFoto({ lead: { photoUrl: 'u', photoSource: 'manual' }, ...item, usarFotoFacial: true })).toBe('foto-manual');
    expect(decidirFoto({ lead: { photoUrl: 'u' }, ...item, usarFotoFacial: true })).toBe('foto-manual');
    expect(decidirFoto({ lead: { photoUrl: null, photoSource: 'manual' }, ...item, usarFotoFacial: true })).toBe('foto-manual');
  });

  it('o mesmo endereço é igual, e a facial não troca a de perfil', () => {
    expect(decidirFoto({ lead: { photoUrl: 'u', photoSource: 'nextfit-perfil', photoSourceUrl: BOA }, ...item, usarFotoFacial: true })).toBe('igual');
    expect(decidirFoto({ lead: { photoUrl: 'u', photoSource: 'nextfit-perfil', photoSourceUrl: 'outra' }, url: BOA, origem: 'facial', usarFotoFacial: true })).toBe('ja-tem-perfil');
  });

  it('a de perfil troca a facial, e a facial desligada é pulada', () => {
    expect(decidirFoto({ lead: { photoUrl: 'u', photoSource: 'nextfit-facial', photoSourceUrl: 'outra' }, ...item, usarFotoFacial: true })).toBe('gravar');
    expect(decidirFoto({ lead: {}, url: BOA, origem: 'facial', usarFotoFacial: false })).toBe('facial-desligada');
  });
});

describe('lerFotos', () => {
  const ok = { idCliente: 7, url: BOA, origem: 'perfil' };

  it('aceita de 1 a 10 itens no formato e devolve só os três campos', () => {
    expect(lerFotos({ fotos: [{ ...ok, lixo: 1 }] }).value).toEqual([ok]);
  });

  it('recusa o lote fora do formato', () => {
    const recusa = (corpo) => lerFotos(corpo).refusal?.body?.field;
    expect(recusa({ fotos: [] })).toBe('fotos');
    expect(recusa({})).toBe('fotos');
    expect(recusa({ fotos: Array.from({ length: 11 }, (_, i) => ({ ...ok, idCliente: i + 1 })) })).toBe('fotos');
    expect(recusa({ fotos: [{ ...ok, idCliente: 0 }] })).toBe('fotos');
    expect(recusa({ fotos: [{ ...ok, origem: 'outra' }] })).toBe('fotos');
    expect(recusa({ fotos: [{ ...ok, url: 5 }] })).toBe('fotos');
    expect(recusa({ fotos: [ok, ok] })).toBe('fotos');
  });
});

describe('onde a foto fica', () => {
  it('num objeto próprio, ao lado do avatar posto à mão', () => {
    expect(caminhoDaFoto('acad', 'l1')).toBe('tenants/acad/leads/l1/avatar-nextfit.jpg');
    expect(urlDeDownload('b.appspot.com', 'tenants/acad/leads/l1/avatar-nextfit.jpg', 'tk'))
      .toBe('https://firebasestorage.googleapis.com/v0/b/b.appspot.com/o/tenants%2Facad%2Fleads%2Fl1%2Favatar-nextfit.jpg?alt=media&token=tk');
    expect(ORIGEM_DA_FOTO).toEqual({ perfil: 'nextfit-perfil', facial: 'nextfit-facial' });
  });
});
