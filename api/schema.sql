CREATE TABLE IF NOT EXISTS royal_rounds (
  id CHAR(36) PRIMARY KEY,
  number INT UNSIGNED NOT NULL,
  started_at DATETIME NOT NULL,
  expires_at DATETIME NOT NULL,
  recipe_json JSON NOT NULL,
  INDEX idx_expiry (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS royal_guesses (
  id CHAR(36) PRIMARY KEY,
  round_id CHAR(36) NOT NULL,
  player_name VARCHAR(64) NOT NULL,
  values_json JSON NOT NULL,
  accuracy DECIMAL(5,2) NOT NULL,
  exact_match TINYINT(1) NOT NULL DEFAULT 0,
  submitted_at DATETIME NOT NULL,
  UNIQUE KEY uq_round_player (round_id, player_name),
  INDEX idx_round_score (round_id, exact_match, accuracy),
  CONSTRAINT fk_royal_round FOREIGN KEY (round_id) REFERENCES royal_rounds(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
