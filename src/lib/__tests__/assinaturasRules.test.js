// O contrato para assinar (stronix_assinaturas, Modelos de contrato, etapa 2)
// mora no firestore.rules, publicado à mão. Só o servidor grava (o envio e a
// assinatura passam pela api/, com o SDK de administrador); o navegador da
// equipe só lê, com o módulo, e o professor sem cópia de perfil não lê.
// O resumo no contrato vendido (`assinatura` em stronix_contratos) também é
// do servidor, e o navegador nunca grava nesta coleção.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const bloco = RULES.match(/match \/artifacts\/\{appId\}\/public\/data\/stronix_assinaturas\/\{id\} \{([\s\S]*?)\n {4}\}/)?.[1] ?? '';

describe('regra de stronix_assinaturas', () => {
  it('lê quem é da academia, com o módulo, menos o professor sem cópia', () => {
    const leitura = bloco.match(/allow read: if ([\s\S]*?);/)?.[1] ?? '';
    for (const trava of ['inTenant(appId)', 'tenantActive(appId)', "hasModule(appId, 'faltosos')", '!professorDeFabrica(appId)']) {
      expect(leitura).toContain(trava);
    }
  });
  it('ninguém grava pelo navegador', () => {
    expect(bloco).toMatch(/allow write: if false;/);
    expect(bloco).not.toMatch(/allow (create|update|delete)/);
  });
  it('nenhum arquivo de src/ grava na coleção', () => {
    const raiz = fileURLToPath(new URL('../../', import.meta.url));
    const arquivos = [];
    const andar = (dir) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (n === '__tests__' || n === 'node_modules') continue;
        if (statSync(p).isDirectory()) andar(p);
        else if (/\.(js|jsx)$/.test(n)) arquivos.push(p);
      }
    };
    andar(raiz);
    const gravam = arquivos.filter((p) => {
      const t = readFileSync(p, 'utf8');
      return t.includes('ASSINATURAS_PATH') && /\b(setDoc|updateDoc|addDoc|deleteDoc|writeBatch|runTransaction)\b/.test(t);
    });
    expect(gravam).toEqual([]);
  });
});

// Code review de 15/12/2026: a regra de stronix_contratos deixava o navegador
// gravar o resumo `assinatura` (marcar "assinado" sem ninguém assinar).
const contratos = RULES.match(/match \/artifacts\/\{appId\}\/public\/data\/stronix_contratos\/\{id\} \{([\s\S]*?)\n {4}\}/)?.[1] ?? '';
describe('o resumo da assinatura em stronix_contratos', () => {
  it('o navegador não cria contrato com o resumo nem o muda', () => {
    const criar = contratos.match(/allow create: if ([\s\S]*?);/)?.[1] ?? '';
    const mudar = contratos.match(/allow update: if ([\s\S]*?);/)?.[1] ?? '';
    expect(criar).toContain("!('assinatura' in request.resource.data)");
    expect(mudar).toContain("request.resource.data.get('assinatura', null) == resource.data.get('assinatura', null)");
  });
  it('nenhuma gravação do navegador em contrato leva a chave assinatura', () => {
    const raiz = fileURLToPath(new URL('../', import.meta.url));
    for (const n of ['contractsWrites.js', 'transferenciaWrites.js', 'transferencia.js', 'clientImportWrites.js']) {
      expect(readFileSync(join(raiz, n), 'utf8')).not.toMatch(/\bassinatura\s*:/);
    }
  });
});

// O plano com recorrência (STRONIX Pay): cartão, tentativas, bloqueio e aviso
// prévio são do servidor. Sem a trava, uma aba da equipe tiraria o bloqueio.
describe('a cobrança no cartão em stronix_contratos', () => {
  const criar = contratos.match(/allow create: if ([\s\S]*?);/)?.[1] ?? '';
  const mudar = contratos.match(/allow update: if ([\s\S]*?);/)?.[1] ?? '';
  it('o navegador não cria contrato com `recorrencia` nem a muda', () => {
    expect(criar).toContain("!('recorrencia' in request.resource.data)");
    expect(mudar).toContain("request.resource.data.get('recorrencia', null) == resource.data.get('recorrencia', null)");
  });
  it('a regra copiada do plano na venda não muda depois', () => {
    expect(mudar).toContain("request.resource.data.get('recorrenciaRegra', null) == resource.data.get('recorrenciaRegra', null)");
  });
});
