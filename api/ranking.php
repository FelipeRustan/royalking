<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';

try {
    $statement = database()->query(
        'SELECT r.number, g.player_name AS name, g.accuracy, g.submitted_at
         FROM royal_guesses g
         JOIN royal_rounds r ON r.id = g.round_id
         WHERE g.exact_match = 1
         ORDER BY g.accuracy DESC, g.submitted_at ASC
         LIMIT 100'
    );
    respond(200, ['ranking' => $statement->fetchAll()]);
} catch (Throwable $error) {
    respond(500, ['error' => 'Ranking indisponível.']);
}
