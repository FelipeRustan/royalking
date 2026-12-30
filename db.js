'use strict';
const mysql = require('mysql2/promise');
const crypto = require('node:crypto');

function createStore(url) {
  const config = new URL(url);
  config.hostname = '127.0.0.1';
  const pool = mysql.createPool({ uri: config.toString(), connectionLimit: 5, timezone: 'Z' });
  const query = (sql, args = []) => pool.execute(sql, args);
  async function init() {
    await query(`CREATE TABLE IF NOT EXISTS royal_users (name_key VARCHAR(64) PRIMARY KEY, name VARCHAR(64) NOT NULL, password_hash VARCHAR(255) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await query(`CREATE TABLE IF NOT EXISTS royal_sessions (token CHAR(64) PRIMARY KEY, name_key VARCHAR(64) NOT NULL, expires_at DATETIME NOT NULL, INDEX (name_key), INDEX (expires_at), CONSTRAINT fk_royal_session_user FOREIGN KEY (name_key) REFERENCES royal_users(name_key) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await query(`CREATE TABLE IF NOT EXISTS royal_winners (round_id CHAR(36) NOT NULL, player_name VARCHAR(64) NOT NULL, completed_at DATETIME(6) NOT NULL, PRIMARY KEY (round_id, player_name), CONSTRAINT fk_royal_winner_round FOREIGN KEY (round_id) REFERENCES royal_rounds(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await query(`CREATE TABLE IF NOT EXISTS royal_morse_scores (round_id CHAR(36) NOT NULL, player_name VARCHAR(64) NOT NULL, correct_count TINYINT UNSIGNED NOT NULL, achieved_at DATETIME(6) NOT NULL, PRIMARY KEY (round_id, player_name), CONSTRAINT fk_royal_morse_round FOREIGN KEY (round_id) REFERENCES royal_rounds(id) ON DELETE CASCADE) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  async function round(recipe, duration) {
    const conn = await pool.getConnection();
    let locked = false;
    try {
      const [[lock]] = await conn.query("SELECT GET_LOCK('royalking_round', 10) AS acquired");
      if (!lock.acquired) throw Error('Não foi possível abrir a rodada.');
      locked = true;
      let [[row]] = await conn.query('SELECT * FROM royal_rounds WHERE expires_at > UTC_TIMESTAMP() ORDER BY started_at DESC LIMIT 1');
      if (!row) {
        const [[next]] = await conn.query('SELECT COALESCE(MAX(number), 0) + 1 AS number FROM royal_rounds');
        const id = crypto.randomUUID();
        await conn.execute('INSERT INTO royal_rounds (id, number, started_at, expires_at, recipe_json) VALUES (?, ?, UTC_TIMESTAMP(), DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND), ?)', [id, next.number, duration / 1000, JSON.stringify(recipe())]);
        [[row]] = await conn.execute('SELECT * FROM royal_rounds WHERE id = ?', [id]);
      }
      const [entries] = await conn.execute('SELECT * FROM royal_guesses WHERE round_id = ? ORDER BY accuracy DESC, submitted_at ASC, id ASC', [row.id]);
      const [winners] = await conn.execute('SELECT player_name, completed_at FROM royal_winners WHERE round_id = ? ORDER BY completed_at ASC, player_name ASC', [row.id]);
      const [scores] = await conn.execute('SELECT player_name, correct_count, achieved_at FROM royal_morse_scores WHERE round_id = ?', [row.id]);
      const parse = v => typeof v === 'string' ? JSON.parse(v) : v;
      return {id:row.id, number:row.number, startedAt:new Date(row.started_at).getTime(), expiresAt:new Date(row.expires_at).getTime(), recipe:parse(row.recipe_json), guesses:new Map(entries.map((e, i) => [e.player_name.toLowerCase(), {name:e.player_name, values:parse(e.values_json), accuracy:Number(e.accuracy), submittedAt:new Date(e.submitted_at).getTime(), rank:i+1}])), winners:winners.map(w => ({name:w.player_name})), morseScores:new Map(scores.map(s => [s.player_name.toLowerCase(), {correctCount:s.correct_count, achievedAt:new Date(s.achieved_at).getTime()}]))};
    } finally {
      if (locked) await conn.query("SELECT RELEASE_LOCK('royalking_round')");
      conn.release();
    }
  }
  return {
    init, round,
    async getUser(name) { const [[u]] = await query('SELECT name, password_hash AS passwordHash FROM royal_users WHERE name_key = ?', [name.toLowerCase()]); return u; },
    async createUser(name, hash) { await query('INSERT INTO royal_users (name_key, name, password_hash) VALUES (?, ?, ?)', [name.toLowerCase(), name, hash]); },
    async createSession(token, name) { await query('INSERT INTO royal_sessions (token, name_key, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY))', [token, name.toLowerCase()]); },
    async sessionUser(token) { if (!token) return null; const [[u]] = await query('SELECT u.name FROM royal_sessions s JOIN royal_users u ON u.name_key = s.name_key WHERE s.token = ? AND s.expires_at > UTC_TIMESTAMP()', [token]); return u; },
    async deleteSession(token) { if (token) await query('DELETE FROM royal_sessions WHERE token = ?', [token]); },
    async deleteUser(name) { await query('DELETE FROM royal_users WHERE name_key = ?', [name.toLowerCase()]); },
    async addGuess(roundId, guess, accuracy) { await query('INSERT INTO royal_guesses (id, round_id, player_name, values_json, accuracy, exact_match, submitted_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())', [crypto.randomUUID(), roundId, guess.name, JSON.stringify(guess.values), accuracy, accuracy === 100 ? 1 : 0]); },
    async addWinner(roundId, name) { await query('INSERT IGNORE INTO royal_winners (round_id, player_name, completed_at) VALUES (?, ?, UTC_TIMESTAMP(6))', [roundId, name]); },
    async recordMorse(roundId, name, count) { await query('INSERT INTO royal_morse_scores (round_id, player_name, correct_count, achieved_at) VALUES (?, ?, ?, UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE achieved_at = IF(VALUES(correct_count) > correct_count, VALUES(achieved_at), achieved_at), correct_count = GREATEST(correct_count, VALUES(correct_count))', [roundId, name, count]); },
  };
}
module.exports = { createStore };
