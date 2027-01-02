// As regras puras do Feed da academia: o link de vídeo, o rascunho da
// postagem, a ordem, os textos e quem vê.
import { describe, expect, it } from 'vitest';
import { avisoDoVideo, capaDoVideo, embedDoVideo, lerVideo } from '../feed/video.js';
import {
  alcanceTexto, camposParaGravar, comentariosVisiveis, doCampoDeData, estadoDaPostagem, feedDoAluno, haQuantoTempo, nomeCurto,
  ordenarPostagens, paraCampoDeData, problemaDaPostagem, quandoTexto, rascunhoDaPostagem, rascunhoVazio, seloDaMidia,
} from '../feed/postagens.js';
import { alunoVe, alunosComContrato, contarPublico } from '../feed/publico.js';

const AGORA = Date.parse('2026-12-18T17:00:00Z'); // 14:00 em Brasília

describe('lerVideo', () => {
  it('YouTube: watch, youtu.be, shorts, embed, com rastreio', () => {
    expect(lerVideo('https://www.youtube.com/watch?v=Xk3b9QmVb2E&t=12s')).toEqual({ fonte: 'youtube', id: 'Xk3b9QmVb2E', url: 'https://www.youtube.com/watch?v=Xk3b9QmVb2E', vertical: false });
    expect(lerVideo('youtu.be/Xk3b9QmVb2E?si=abc').url).toBe('https://www.youtube.com/watch?v=Xk3b9QmVb2E');
    expect(lerVideo('https://m.youtube.com/shorts/Xk3b9QmVb2E')).toMatchObject({ vertical: true, url: 'https://www.youtube.com/shorts/Xk3b9QmVb2E' });
    expect(lerVideo('https://www.youtube.com/embed/Xk3b9QmVb2E').id).toBe('Xk3b9QmVb2E');
  });

  it('Vimeo: público, não listado com o código e o player', () => {
    expect(lerVideo('https://vimeo.com/123456789')).toMatchObject({ fonte: 'vimeo', id: '123456789', url: 'https://vimeo.com/123456789' });
    expect(lerVideo('https://vimeo.com/123456789/abc123def0').url).toBe('https://vimeo.com/123456789/abc123def0');
    expect(lerVideo('https://player.vimeo.com/video/123456789?h=abc123def0').url).toBe('https://vimeo.com/123456789/abc123def0');
    expect(embedDoVideo({ url: 'https://vimeo.com/123456789/abc123def0' })).toBe('https://player.vimeo.com/video/123456789?playsinline=1&h=abc123def0');
  });

  it('Instagram: post e reel, com ou sem o perfil antes', () => {
    expect(lerVideo('https://www.instagram.com/reel/C1a2B3c4D5e/?igsh=xyz')).toEqual({ fonte: 'instagram', id: 'C1a2B3c4D5e', url: 'https://www.instagram.com/reel/C1a2B3c4D5e/', vertical: true });
    expect(lerVideo('instagram.com/stronix/p/C1a2B3c4D5e').url).toBe('https://www.instagram.com/p/C1a2B3c4D5e/');
    expect(embedDoVideo({ url: 'https://www.instagram.com/p/C1a2B3c4D5e/' })).toBe('https://www.instagram.com/p/C1a2B3c4D5e/embed/');
  });

  it('recusa o que não é vídeo aceito', () => {
    for (const t of ['', 'oi', 'https://www.tiktok.com/@x/video/1', 'https://www.youtube.com/watch?v=curto', 'https://instagram.com/stronix', 'javascript:alert(1)', 'https://you tube.com']) {
      expect(lerVideo(t), t).toBeNull();
    }
    expect(avisoDoVideo('https://exemplo.com').ok).toBe(false);
    expect(avisoDoVideo('')).toBeNull();
  });

  it('a capa só do YouTube e o player sem cookie', () => {
    expect(capaDoVideo({ url: 'https://youtu.be/Xk3b9QmVb2E' })).toBe('https://i.ytimg.com/vi/Xk3b9QmVb2E/hqdefault.jpg');
    expect(capaDoVideo({ url: 'https://vimeo.com/123456789' })).toBeNull();
    expect(embedDoVideo({ url: 'https://youtu.be/Xk3b9QmVb2E' })).toContain('youtube-nocookie.com/embed/Xk3b9QmVb2E');
  });
});

describe('o rascunho da postagem', () => {
  it('pede texto ou mídia, foto quando escolheu fotos e link que serve', () => {
    expect(problemaDaPostagem(rascunhoVazio(), AGORA)?.campo).toBe('texto');
    expect(problemaDaPostagem({ ...rascunhoVazio(), texto: '  oi ' }, AGORA)).toBeNull();
    expect(problemaDaPostagem({ ...rascunhoVazio(), midia: 'fotos' }, AGORA)?.campo).toBe('fotos');
    expect(problemaDaPostagem({ ...rascunhoVazio(), midia: 'fotos', fotos: Array(11).fill({ url: 'u', path: 'p' }) }, AGORA)?.campo).toBe('fotos');
    expect(problemaDaPostagem({ ...rascunhoVazio(), midia: 'video', videoLink: 'https://exemplo.com' }, AGORA)?.campo).toBe('video');
    expect(problemaDaPostagem({ ...rascunhoVazio(), midia: 'video', videoLink: 'https://youtu.be/Xk3b9QmVb2E' }, AGORA)).toBeNull();
    expect(problemaDaPostagem({ ...rascunhoVazio(), texto: 'x'.repeat(2001) }, AGORA)?.campo).toBe('texto');
  });

  it('agendar: daqui a mais de um minuto e até 90 dias; a já publicada não confere', () => {
    const r = { ...rascunhoVazio(), texto: 'oi', quando: 'agendar' };
    expect(problemaDaPostagem({ ...r, publicarEm: null }, AGORA)?.campo).toBe('quando');
    expect(problemaDaPostagem({ ...r, publicarEm: new Date(AGORA + 30000) }, AGORA)?.campo).toBe('quando');
    expect(problemaDaPostagem({ ...r, publicarEm: new Date(AGORA + 91 * 86400000) }, AGORA)?.campo).toBe('quando');
    expect(problemaDaPostagem({ ...r, publicarEm: new Date(AGORA + 3600000) }, AGORA)).toBeNull();
    expect(problemaDaPostagem({ ...r, publicarEm: new Date(AGORA - 3600000) }, AGORA, { jaPublicada: true })).toBeNull();
  });

  it('o que se grava: texto aparado, mídia no formato da regra, modalidades sem repetir', () => {
    const v = camposParaGravar({ ...rascunhoVazio(), texto: ' Aulão ', midia: 'video', videoLink: 'https://youtu.be/Xk3b9QmVb2E?si=1', modalidades: ['m1', 'm1', '', 'm2'] });
    expect(v).toEqual({
      texto: 'Aulão',
      midia: { tipo: 'video', fotos: [], video: { fonte: 'youtube', id: 'Xk3b9QmVb2E', url: 'https://www.youtube.com/watch?v=Xk3b9QmVb2E', vertical: false } },
      produto: null,
      modalidades: ['m1', 'm2'],
      comentarios: true,
      fixada: false,
      avisar: false,
    });
    const f = camposParaGravar({ ...rascunhoVazio(), midia: 'fotos', fotos: [{ arquivo: {} }] }, [{ url: 'u', path: 'p', largura: 10, altura: 20, extra: 1 }]);
    expect(f.midia).toEqual({ tipo: 'fotos', fotos: [{ url: 'u', path: 'p', largura: 10, altura: 20 }], video: null });
    expect(camposParaGravar({ ...rascunhoVazio(), texto: 'a' }).midia).toEqual({ tipo: 'nenhuma', fotos: [], video: null });
  });

  it('editar volta ao rascunho: agendada continua agendada', () => {
    const p = { texto: 'x', midia: { tipo: 'video', fotos: [], video: { url: 'https://vimeo.com/123456789' } }, modalidades: ['m'], comentarios: false, fixada: true, avisar: true, publicarEm: new Date(AGORA + 86400000) };
    expect(rascunhoDaPostagem(p, AGORA)).toMatchObject({ midia: 'video', videoLink: 'https://vimeo.com/123456789', comentarios: false, fixada: true, avisar: true, quando: 'agendar' });
    expect(rascunhoDaPostagem({ ...p, publicarEm: new Date(AGORA - 1000) }, AGORA)).toMatchObject({ quando: 'agora', publicarEm: null });
  });
});

describe('ordem e textos', () => {
  const p = (id, h, extra = {}) => ({ id, publicarEm: new Date(AGORA + h * 3600000), ...extra });

  it('agendadas no alto pela data, depois a fixada, depois as mais novas', () => {
    const lista = [p('velha', -48), p('fixa', -72, { fixada: true }), p('nova', -1), p('daqui2', 2), p('daqui1', 1)];
    expect(ordenarPostagens(lista, AGORA).map((x) => x.id)).toEqual(['daqui1', 'daqui2', 'fixa', 'nova', 'velha']);
    expect(feedDoAluno(lista, AGORA).map((x) => x.id)).toEqual(['fixa', 'nova', 'velha']);
    expect(estadoDaPostagem(p('a', 1), AGORA)).toBe('agendada');
    expect(estadoDaPostagem({ publicarEm: null }, AGORA)).toBe('publicada');
  });

  it('datas em Brasília', () => {
    expect(quandoTexto(new Date(AGORA), AGORA)).toBe('Hoje, 14:00');
    expect(quandoTexto(new Date(AGORA - 86400000), AGORA)).toBe('Ontem, 14:00');
    expect(quandoTexto(new Date(AGORA + 86400000), AGORA)).toBe('Amanhã, 14:00');
    expect(quandoTexto(new Date('2026-12-15T12:00:00Z'), AGORA)).toBe('15/12, 09:00');
    expect(haQuantoTempo(new Date(AGORA - 12 * 60000), AGORA)).toBe('há 12 min');
    expect(haQuantoTempo(new Date(AGORA - 3 * 3600000), AGORA)).toBe('há 3 h');
    expect(paraCampoDeData(new Date(AGORA))).toBe('2026-12-18T14:00');
    expect(doCampoDeData('2026-12-18T14:00').getTime()).toBe(AGORA);
    expect(doCampoDeData('lixo')).toBeNull();
  });

  it('nome curto, selo da mídia, alcance e comentários que o aluno vê', () => {
    expect(nomeCurto('Ana Souza Lima')).toBe('Ana L.');
    expect(nomeCurto('Ana')).toBe('Ana');
    expect(seloDaMidia({ midia: { tipo: 'video', video: { fonte: 'vimeo' } } })).toBe('Vídeo do Vimeo');
    expect(seloDaMidia({ midia: { tipo: 'video', video: { fonte: 'instagram' } } })).toBe('Post do Instagram');
    expect(seloDaMidia({ midia: { tipo: 'fotos', fotos: [1, 2, 3] } })).toBe('3 fotos');
    expect(alcanceTexto({ modalidades: [] })).toBe('Todos os alunos');
    expect(alcanceTexto({ modalidades: ['a', 'b'] }, [{ id: 'a', name: 'Pilates' }, { id: 'b', name: 'Funcional' }])).toBe('Pilates, Funcional');
    const lista = [{ id: '2', postId: 'p', criadoEm: new Date(2) }, { id: '1', postId: 'p', criadoEm: new Date(1) }, { id: '3', postId: 'p', oculto: true }, { id: '4', postId: 'q' }];
    expect(comentariosVisiveis(lista, 'p').map((c) => c.id)).toEqual(['1', '2']);
  });
});

describe('quem vê', () => {
  const planos = [{ id: 'muscu', modalityIds: ['mus'] }, { id: 'pil', modalityIds: ['pil'] }];
  const fim = new Date(AGORA + 60 * 86400000);
  const contratos = [
    { leadId: 'ana', planId: 'muscu', status: 'ativo', startsAt: new Date(AGORA - 86400000), endsAt: fim },
    { leadId: 'bia', planId: 'pil', status: 'ativo', startsAt: new Date(AGORA - 86400000), endsAt: fim, adicionais: [{ modalidadeId: 'mus' }] },
    { leadId: 'caio', planId: 'pil', status: 'trancado', startsAt: new Date(AGORA - 86400000), endsAt: fim },
    { leadId: 'davi', planId: 'pil', status: 'cancelado', startsAt: new Date(AGORA - 86400000), endsAt: fim },
    { leadId: 'edu', planId: 'muscu', status: 'ativo', startsAt: new Date(AGORA - 90 * 86400000), endsAt: new Date(AGORA - 86400000) },
    { leadId: 'teste', planId: 'muscu', status: 'ativo', teste: true, startsAt: new Date(AGORA - 86400000), endsAt: fim },
  ];

  it('conta os alunos com contrato valendo, por modalidade (plano e adicional)', () => {
    const alunos = alunosComContrato({ contratos, planos, agora: new Date(AGORA) });
    expect([...alunos.keys()].sort()).toEqual(['ana', 'bia', 'caio']);
    expect(contarPublico(alunos, [])).toBe(3);
    expect(contarPublico(alunos, ['mus'])).toBe(2);
    expect(contarPublico(alunos, ['pil'])).toBe(2);
    expect(alunosComContrato({ contratos, planos, agora: new Date(AGORA), comTeste: true }).has('teste')).toBe(true);
    expect(alunoVe({ modalidades: [] }, null)).toBe(false);
  });
});
