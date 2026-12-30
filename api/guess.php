<?php
declare(strict_types=1);
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/round.php';

try {
    $pdo = database();
    $round = current_round($pdo);
    $body = request_json();
    $name = trim((string) ($body['name'] ?? ''));
    $name = preg_replace('/^@/', '', $name);
    $values = $body['values'] ?? null;
    if (!preg_match('/^[a-zA-Z0-9_.-]{1,64}$/', $name)) respond(400, ['error' => 'Nome inválido.']);
    if (!is_array($values) || count($values) !== 10 || array_filter($values, fn($v) => !is_int($v) || $v < 0 || $v > 100)) {
        respond(400, ['error' => 'Use dez números inteiros entre 0 e 100.']);
    }
    if (array_sum($values) !== 100) respond(400, ['error' => 'Os dez ingredientes devem somar 100.']);
    if (array_filter(array_slice($values, 0, 7), fn($v) => $v <= 0)) respond(400, ['error' => 'Os sete ingredientes seguros devem ser maiores que zero.']);
    if (array_filter(array_slice($values, 7), fn($v) => $v > 5)) respond(422, ['error' => 'Ingrediente eliminatório acima de 5%; o banquete explodiu.', 'explosion' => true]);
    $recipe = json_decode((string) $round['recipe_json'], true);
    $distance = 0;
    foreach ($values as $index => $value) $distance += abs($value - $recipe[$index]);
    $accuracy = max(0, 100 - $distance / 2);
    $exact = $accuracy == 100;
    $gasPower = min(200, array_sum(array_map(
        fn(int $value, int $index): float => $value * array_values(constant('GAS_WEIGHTS'))[$index],
        $values,
        array_keys($values)
    )));
    $id = bin2hex(random_bytes(16));
    $id = substr($id, 0, 8) . '-' . substr($id, 8, 4) . '-' . substr($id, 12, 4) . '-' . substr($id, 16, 4) . '-' . substr($id, 20);
    $statement = $pdo->prepare('INSERT INTO royal_guesses (id, round_id, player_name, values_json, accuracy, exact_match, submitted_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())');
    try {
        $statement->execute([$id, $round['id'], $name, json_encode($values), $accuracy, $exact ? 1 : 0]);
    } catch (PDOException $error) {
        if ((int) $error->errorInfo[1] === 1062) respond(409, ['error' => 'Este nome já fez seu palpite nesta rodada.']);
        throw $error;
    }
    $rank = $exact ? (int) $pdo->query(
        'SELECT COUNT(*) FROM royal_guesses WHERE round_id = ' . $pdo->quote($round['id']) . ' AND exact_match = 1'
    )->fetchColumn() : null;
    respond(201, [
        'accepted' => true,
        'accuracy' => $accuracy,
        'exactMatch' => $exact,
        'rank' => $exact ? $rank : null,
        'explosion' => false,
        'gasPower' => $gasPower,
        'message' => $exact ? 'Palpite exato! O rei Sapão foi salvo.' : 'Palpite registrado.',
    ]);
} catch (Throwable $error) {
    if (http_response_code() >= 400) throw $error;
    respond(500, ['error' => 'Não foi possível registrar o palpite.']);
}
