<?php
declare(strict_types=1);

function env_value(string $name, ?string $fallback = null): ?string {
    $value = getenv($name);
    return $value === false ? $fallback : $value;
}

function database(): PDO {
    static $pdo = null;
    if ($pdo instanceof PDO) return $pdo;
    $host = env_value('DB_HOST', '127.0.0.1');
    $name = env_value('DB_NAME', \'\');
    $user = env_value('DB_USER', \'\');
    $password = env_value('DB_PASSWORD', '');
    $port = env_value('DB_PORT', '3306');
    $pdo = new PDO(
        "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4",
        $user,
        $password,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]
    );
    return $pdo;
}

function respond(int $status, array $data): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function request_json(): array {
    $body = file_get_contents('php://input');
    if ($body === false || strlen($body) > 4096) respond(413, ['error' => 'Pedido inválido.']);
    $data = json_decode($body, true);
    if (!is_array($data)) respond(400, ['error' => 'JSON inválido.']);
    return $data;
}

