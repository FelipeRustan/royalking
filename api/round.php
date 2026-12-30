<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';

const INGREDIENTS = ['BEANS', 'EGGS', 'CABBAGE', 'ONION', 'RICE', 'CHICKEN', 'CARROT', 'MILK', 'HONEY', 'CHILI'];
const GAS_WEIGHTS = [
    'BEANS' => 1.30,
    'EGGS' => 0.90,
    'CABBAGE' => 1.10,
    'ONION' => 1.60,
    'RICE' => 0.70,
    'CHICKEN' => 0.80,
    'CARROT' => 0.60,
    'MILK' => 1.80,
    'HONEY' => 1.40,
    'CHILI' => 2.20,
];
const ROUND_SECONDS = 10800;

function random_recipe(): array {
    $values = [20, 15, 15, 15, 10, 10, 10, 0, 0, 5];
    for ($i = 0; $i < 8; $i++) {
        $from = random_int(0, 6);
        $to = random_int(0, 6);
        if ($to === $from) $to = ($to + 1) % 7;
        $amount = random_int(1, max(1, min(10, $values[$from] - 1)));
        $values[$from] -= $amount;
        $values[$to] += $amount;
    }
    $safe = array_sum(array_slice($values, 0, 7));
    $traps = array_sum(array_slice($values, 7));
    $values[6] += 100 - $safe - $traps;
    return $values;
}

function current_round(PDO $pdo): array {
    $row = $pdo->query('SELECT * FROM royal_rounds WHERE expires_at > UTC_TIMESTAMP() ORDER BY started_at DESC LIMIT 1')->fetch();
    if ($row) return $row;
    $number = (int) $pdo->query('SELECT COALESCE(MAX(number), 0) + 1 FROM royal_rounds')->fetchColumn();
    $id = bin2hex(random_bytes(16));
    $id = substr($id, 0, 8) . '-' . substr($id, 8, 4) . '-' . substr($id, 12, 4) . '-' . substr($id, 16, 4) . '-' . substr($id, 20);
    $started = gmdate('Y-m-d H:i:s');
    $expires = gmdate('Y-m-d H:i:s', time() + ROUND_SECONDS);
    $recipe = random_recipe();
    $statement = $pdo->prepare('INSERT INTO royal_rounds (id, number, started_at, expires_at, recipe_json) VALUES (?, ?, ?, ?, ?)');
    $statement->execute([$id, $number, $started, $expires, json_encode($recipe)]);
    return [
        'id' => $id,
        'number' => $number,
        'started_at' => $started,
        'expires_at' => $expires,
        'recipe_json' => json_encode($recipe),
    ];
}

if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
try {
    $pdo = database();
    $round = current_round($pdo);
    $statement = $pdo->prepare('SELECT player_name AS name, values_json, accuracy, exact_match FROM royal_guesses WHERE round_id = ? AND exact_match = 1 ORDER BY accuracy DESC, submitted_at ASC');
    $statement->execute([$round['id']]);
    $guesses = array_map(function (array $guess): array {
        $guess['values'] = json_decode((string) $guess['values_json'], true);
        unset($guess['values_json']);
        $guess['accuracy'] = (float) $guess['accuracy'];
        $guess['exact_match'] = (bool) $guess['exact_match'];
        return $guess;
    }, $statement->fetchAll());
    $stats = $pdo->prepare('SELECT COUNT(*) AS attempts, SUM(exact_match) AS exact_count, MAX(accuracy) AS best_accuracy FROM royal_guesses WHERE round_id = ?');
    $stats->execute([$round['id']]);
    $dashboard = $stats->fetch();
    respond(200, [
        'id' => $round['id'],
        'number' => (int) $round['number'],
        'startedAt' => $round['started_at'] . ' UTC',
        'expiresAt' => $round['expires_at'] . ' UTC',
        'ingredients' => INGREDIENTS,
        'gasWeights' => GAS_WEIGHTS,
        'attempts' => (int) $dashboard['attempts'],
        'exactCount' => (int) $dashboard['exact_count'],
        'bestAccuracy' => (float) $dashboard['best_accuracy'],
        'guesses' => $guesses,
    ]);
} catch (Throwable $error) {
    respond(500, ['error' => 'Banco de dados indisponível.']);
}
}
