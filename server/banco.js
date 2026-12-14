import postgres from 'postgres';

export function nomeSchema(valor = 'ronca') {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(valor)) throw new Error('RONCA_DB_SCHEMA inválido.');
  return valor;
}

const tipos = {
  date: { to: 1082, from: [1082], serialize: String, parse: String },
  bigint: { to: 20, from: [20], serialize: String, parse: (valor) => {
    const inteiro = Number(valor);
    if (!Number.isSafeInteger(inteiro)) throw new Error('Identificador PostgreSQL fora da faixa segura.');
    return inteiro;
  } },
};
let conexao;

export function banco() {
  if (!conexao) {
    const url = process.env.RONCA_DATABASE_URL;
    if (!url) throw new Error('Configure RONCA_DATABASE_URL.');
    conexao = postgres(url, {
      max: 1, max_pipeline: 1, prepare: false, connect_timeout: 10, idle_timeout: 20, types: tipos,
      ssl: /localhost|127\.0\.0\.1|\[::1\]/.test(new URL(url).hostname) ? undefined : 'require',
      onnotice: () => {},
    });
  }
  return conexao;
}

export function tabela(tx, nome) {
  return tx`${tx(nomeSchema(process.env.RONCA_DB_SCHEMA))}.${tx(nome)}`;
}

export function paraSql(modelo) {
  return Object.fromEntries(Object.entries(modelo).map(([chave, valor]) => [coluna(chave), valor]));
}

export function coluna(chave) { return chave.replace(/[A-Z]/g, (letra) => '_' + letra.toLowerCase()); }

export function paraJson(registro) {
  return Object.fromEntries(Object.entries(registro).map(([chave, valor]) =>
    [chave.replace(/_([a-z])/g, (_, letra) => letra.toUpperCase()), valor]));
}
