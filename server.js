'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8768);
const HOST = process.env.HOST || '0.0.0.0';
const INGREDIENTS = ['BEANS', 'EGGS', 'CABBAGE', 'ONION', 'RICE', 'CHICKEN', 'CARROT', 'MILK', 'HONEY', 'CHILI'];
const GAS_WEIGHTS = {
  BEANS: 1.30,
  EGGS: 0.90,
  CABBAGE: 1.10,
  ONION: 1.60,
  RICE: 0.70,
  CHICKEN: 0.80,
  CARROT: 0.60,
  MILK: 1.80,
  HONEY: 1.40,
  CHILI: 2.20,
};
const SAFE_COUNT = 7;
const SECRET_FOOD_COUNT = 4;
const ROUND_MS = 3 * 60 * 60 * 1000;
const rounds = new Map();
const users = new Map();
const sessions = new Map();
const store = process.env.DATABASE_URL ? require('./db').createStore(process.env.DATABASE_URL) : null;
let current;

function passwordHash(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}

function passwordMatches(password, stored) {
  const [salt, digest] = stored.split(':');
  if (!salt || !digest) return false;
  const candidate = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(digest, 'hex'), Buffer.from(candidate, 'hex'));
}

function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((part) => part.trim().split('=')).filter((part) => part[1] !== undefined).map(([key, value]) => [key, decodeURIComponent(value)]));
}

async function sessionUser(request) {
  const token = parseCookies(request.headers.cookie).royal_session;
  if (store) return store.sessionUser(token);
  const session = token ? sessions.get(token) : null;
  if (!session || session.expiresAt <= Date.now()) {
    if (token) sessions.delete(token);
    return null;
  }
  return users.get(session.name.toLowerCase());
}

async function setSession(response, name) {
  const token = crypto.randomBytes(32).toString('hex');
  if (store) await store.createSession(token, name);
  else sessions.set(token, { name, expiresAt: Date.now() + 7 * 86400000 });
  response.setHeader('Set-Cookie', `royal_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`);
}

function randomRecipe() {
  const values = [20, 15, 15, 15, 10, 10, 10, 0, 0, 5];
  for (let step = 0; step < 8; step += 1) {
    const available = values.slice(0, SAFE_COUNT).map((value, index) => value > 1 ? index : -1).filter((index) => index >= 0);
    const source = available[crypto.randomInt(available.length)];
    let destination = crypto.randomInt(SAFE_COUNT);
    if (destination === source) destination = (destination + 1) % SAFE_COUNT;
    const amount = crypto.randomInt(1, Math.min(10, values[source] - 1) + 1);
    values[source] -= amount;
    values[destination] += amount;
  }
  values[SAFE_COUNT] = 0;
  values[SAFE_COUNT + 1] = 0;
  values[SAFE_COUNT + 2] = 5;
  const safeTotal = values.slice(0, SAFE_COUNT).reduce((sum, value) => sum + value, 0);
  values[SAFE_COUNT - 1] += 100 - safeTotal - values.slice(SAFE_COUNT).reduce((sum, value) => sum + value, 0);
  return values;
}

function startRound() {
  current = {
    id: crypto.randomUUID(),
    number: (current?.number || 0) + 1,
    startedAt: Date.now(),
    expiresAt: Date.now() + ROUND_MS,
    recipe: randomRecipe(),
    guesses: new Map(),
    winners: [],
    morseScores: new Map(),
  };
  rounds.set(current.id, current);
}

async function ensureRound() {
  if (store) return store.round(randomRecipe, ROUND_MS);
  if (!current || Date.now() >= current.expiresAt) startRound();
  return current;
}

function parseGuess(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Pedido inválido.');
  const name = typeof body.name === 'string' ? body.name.trim().replace(/^@/, '') : '';
  const values = body.values;
  if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(name)) throw new Error('Nome inválido.');
  if (!Array.isArray(values) || values.length !== INGREDIENTS.length ||
      values.some((value) => !Number.isInteger(value) || value < 0 || value > 100)) {
    throw new Error('Use dez números inteiros entre 0 e 100.');
  }
  if (values.reduce((sum, value) => sum + value, 0) !== 100) throw new Error('Os dez ingredientes devem somar 100.');
  if (values.slice(0, SAFE_COUNT).some((value) => value <= 0)) throw new Error('Os sete ingredientes seguros devem ser maiores que zero.');
  const eliminatory = values.slice(SAFE_COUNT).filter((value) => value > 5);
  if (eliminatory.length) throw new Error('Um ingrediente eliminatório passou de 5%; o banquete explodiu.');
  return { name, values };
}

function score(values, recipe) {
  const distance = values.reduce((sum, value, index) => sum + Math.abs(value - recipe[index]), 0);
  return Math.max(0, 100 - distance / 2);
}

function gasPower(values) {
  return Math.min(200, values.reduce((sum, value, index) =>
    sum + value * GAS_WEIGHTS[INGREDIENTS[index]], 0));
}

function morseSymbol(durationMs) {
  return durationMs >= 220 ? '—' : '•';
}

function publicRound(round) {
  const exacts = [...round.guesses.values()].filter(({ accuracy }) => accuracy === 100);
  const gold = round.winners || [];
  const goldNames = new Set(gold.map(w => w.name.toLowerCase()));
  const morseScores = round.morseScores || new Map();
  const silver = exacts.filter(e => !goldNames.has(e.name.toLowerCase())).map(e => ({ name:e.name, medal:'prata', accuracy:e.accuracy, morseCorrect:morseScores.get(e.name.toLowerCase())?.correctCount || 0, time:morseScores.get(e.name.toLowerCase())?.achievedAt || e.submittedAt })).sort((a,b) => b.morseCorrect-a.morseCorrect || a.time-b.time || a.name.localeCompare(b.name));
  const bronze = [...round.guesses.values()].filter(e => e.accuracy >= 80 && e.accuracy < 100).map(e => ({name:e.name, medal:'bronze', accuracy:e.accuracy, time:e.submittedAt})).sort((a,b) => b.accuracy-a.accuracy || a.time-b.time || a.name.localeCompare(b.name));
  const awards = [...gold.map(w => ({ name:w.name, medal:'ouro', accuracy:100, morseCorrect:13 })), ...silver, ...bronze];
  const best = [...round.guesses.values()].reduce((currentBest, entry) => Math.max(currentBest, entry.accuracy), 0);
  return {
    id: round.id,
    number: round.number,
    startedAt: round.startedAt,
    expiresAt: round.expiresAt,
    ingredients: INGREDIENTS,
    gasWeights: GAS_WEIGHTS,
    attempts: round.guesses.size,
    exactCount: exacts.length,
    bestAccuracy: best,
    guesses: awards.map(({time, morseCorrect, ...award}, i) => ({ ...award, morseAccuracy: morseCorrect === undefined ? null : Math.round(morseCorrect / 13 * 1000) / 10, rank: i + 1 })),
  };
}

function updateRanks(round) {
  const entries = [...round.guesses.values()].sort((a, b) => b.accuracy - a.accuracy || a.submittedAt - b.submittedAt);
  entries.forEach((entry, index) => { entry.rank = index + 1; });
}

function sendJson(response, status, data) {
  const body = JSON.stringify(data);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

function contentType(file) {
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8' };
  return types[path.extname(file)] || 'application/octet-stream';
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  if (request.method === 'GET' && url.pathname === '/api/session') {
    const user = await sessionUser(request);
    return sendJson(response, 200, { authenticated: Boolean(user), name: user?.name || null });
  }
  if (request.method === 'POST' && url.pathname === '/api/register') {
    try {
      let body = '';
      for await (const chunk of request) { body += chunk; if (body.length > 4096) throw new Error('Pedido grande demais.'); }
      const data = JSON.parse(body);
      const name = String(data.name || '').trim().replace(/^@/, '');
      const password = String(data.password || '');
      if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(name)) throw new Error('Nome inválido.');
      if (password.length < 6) throw new Error('A senha deve ter pelo menos 6 caracteres.');
      if (typeof data.confirmPassword !== 'string' || password !== data.confirmPassword) throw new Error('As senhas não coincidem.');
      if (store ? await store.getUser(name) : users.has(name.toLowerCase())) throw new Error('Este nome já está cadastrado.');
      const hash = passwordHash(password);
      if (store) await store.createUser(name, hash);
      else users.set(name.toLowerCase(), { name, passwordHash: hash });
      await setSession(response, name);
      return sendJson(response, 201, { authenticated: true, name });
    } catch (error) { return sendJson(response, 400, { error: error.message }); }
  }
  if (request.method === 'POST' && url.pathname === '/api/login') {
    try {
      let body = '';
      for await (const chunk of request) { body += chunk; if (body.length > 4096) throw new Error('Pedido grande demais.'); }
      const data = JSON.parse(body);
      const name = String(data.name || '').trim().replace(/^@/, '');
      const password = String(data.password || '');
      const user = store ? await store.getUser(name) : users.get(name.toLowerCase());
      if (!user || !passwordMatches(password, user.passwordHash)) throw new Error('Nome ou senha incorretos.');
      await setSession(response, user.name);
      return sendJson(response, 200, { authenticated: true, name: user.name });
    } catch (error) { return sendJson(response, 401, { error: error.message }); }
  }
  if (request.method === 'POST' && url.pathname === '/api/logout') {
    const token = parseCookies(request.headers.cookie).royal_session;
    if (store) await store.deleteSession(token);
    else if (token) sessions.delete(token);
    response.setHeader('Set-Cookie', 'royal_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
    return sendJson(response, 200, { authenticated: false });
  }
  if (request.method === 'DELETE' && url.pathname === '/api/account') {
    const user = await sessionUser(request);
    if (!user) return sendJson(response, 401, { error: 'Faça login antes de excluir a conta.' });
    if (store) await store.deleteUser(user.name);
    else users.delete(user.name.toLowerCase());
    for (const [token, session] of sessions) if (session.name === user.name) sessions.delete(token);
    return sendJson(response, 200, { deleted: true });
  }
  if (request.method === 'GET' && ['/api/round', '/api/round.php'].includes(url.pathname)) {
    const round = await ensureRound();
    updateRanks(round);
    const user = await sessionUser(request);
    const guess = user && round.guesses.get(user.name.toLowerCase());
    return sendJson(response, 200, { ...publicRound(round), myExact: Boolean(guess && guess.accuracy === 100), myWon: Boolean(user && (round.winners || []).some(w => w.name.toLowerCase() === user.name.toLowerCase())) });
  }
  if (request.method === 'POST' && url.pathname === '/api/morse') {
    try {
      const user = await sessionUser(request);
      if (!user) return sendJson(response, 401, { error: 'Entre na sua conta para concluir o desafio.' });
      let body = '';
      for await (const chunk of request) { body += chunk; if (body.length > 4096) throw Error('Pedido grande demais.'); }
      const data = JSON.parse(body);
      const round = await ensureRound();
      if (data.roundId !== round.id) throw Error('A rodada terminou. Participe da nova rodada.');
      const guess = round.guesses.get(user.name.toLowerCase());
      if (!guess || guess.accuracy !== 100) throw Error('Acerte a receita antes de concluir o código Morse.');
      if (!Array.isArray(data.durations) || data.durations.length !== 13 || data.durations.some(n => !Number.isFinite(n) || n <= 0 || n > 10000)) throw Error('A sequência deve conter 13 sinais válidos.');
      const expected = [...'•••——••——————'];
      const correctCount = data.durations.map(morseSymbol).filter((symbol, i) => symbol === expected[i]).length;
      const morseAccuracy = Math.round(correctCount / 13 * 1000) / 10;
      if (store) await store.recordMorse(round.id, user.name, correctCount);
      else { const previous = round.morseScores.get(user.name.toLowerCase()); if (!previous || previous.correctCount < correctCount) round.morseScores.set(user.name.toLowerCase(), {correctCount, achievedAt:Date.now()}); }
      if (correctCount === 13) {
        if (store) await store.addWinner(round.id, user.name);
        else if (!round.winners.some(w => w.name.toLowerCase() === user.name.toLowerCase())) round.winners.push({ name: user.name });
        return sendJson(response, 200, { won: true, morseAccuracy, message: 'Você completou a receita e o código Morse! Medalha de ouro registrada.' });
      }
      return sendJson(response, 200, { won:false, morseAccuracy, message:`Você acertou ${correctCount} de 13 sinais (${morseAccuracy}%). Sua prata continua valendo; limpe e tente novamente para ganhar ouro.` });
    } catch (error) { return sendJson(response, 400, { error: error.message }); }
  }
  if (request.method === 'POST' && ['/api/guess', '/api/guess.php'].includes(url.pathname)) {
    try {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 4096) throw new Error('Pedido grande demais.');
      }
      const guess = parseGuess(JSON.parse(body));
      const user = await sessionUser(request);
      if (!user) throw new Error('Entre ou cadastre-se antes de enviar o palpite.');
      if (guess.name.toLowerCase() !== user.name.toLowerCase()) throw new Error('Use o nome da conta conectada.');
      const round = await ensureRound();
      if (round.guesses.has(guess.name.toLowerCase())) {
        return sendJson(response, 409, { error: 'Este nome já fez seu palpite nesta rodada.' });
      }
      const accuracy = score(guess.values, round.recipe);
      if (store) {
        try { await store.addGuess(round.id, guess, accuracy); }
        catch (error) { if (error.code === "ER_DUP_ENTRY") return sendJson(response, 409, { error: "Este nome já fez seu palpite nesta rodada." }); throw error; }
      }
      round.guesses.set(guess.name.toLowerCase(), {
        name: guess.name,
        values: guess.values,
        accuracy,
        rank: 0,
        submittedAt: Date.now(),
      });
      updateRanks(round);
      const entry = round.guesses.get(guess.name.toLowerCase());
      const explosion = guess.values.slice(SAFE_COUNT).some((value) => value > 5);
      return sendJson(response, 201, {
        accepted: true,
        accuracy,
        rank: entry.rank,
        explosion,
        gasPower: gasPower(guess.values),
        message: accuracy === 100
          ? 'Palpite exato! Você ganhou prata. Complete o código Morse para ganhar ouro.'
          : 'Palpite registrado. O rei reagirá ao seu prato.',
      });
    } catch (error) {
      return sendJson(response, 400, { error: error.message });
    }
  }
  if (request.method === 'GET') {
    const requestPath = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = path.resolve(PUBLIC, `.${requestPath}`);
    if (!file.startsWith(PUBLIC + path.sep)) {
      response.writeHead(403);
      return response.end();
    }
    fs.readFile(file, (error, content) => {
      if (error) {
        response.writeHead(404);
        return response.end('Não encontrado');
      }
      response.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
      response.end(content);
    });
    return;
  }
  response.writeHead(404);
  response.end();
});

startRound();
if (require.main === module || process.env.DATABASE_URL) {
  (store ? store.init() : Promise.resolve()).then(() => server.listen(PORT, HOST, () => console.log(`Royal Wind Game: http://${HOST}:${PORT}`))).catch(error => { console.error("Falha ao conectar ao banco:", error.message); process.exit(1); });
}

module.exports = { server, parseGuess, randomRecipe, score, gasPower, morseSymbol, GAS_WEIGHTS };
