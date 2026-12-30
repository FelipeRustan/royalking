# Royal Wind Game

Versão independente e jogável do Royal Wind, preparada para Node.js local e PHP/MySQL na Hostinger.

## Estado investigado

- Não há documentação de pesos no workspace; os coeficientes atuais são uma regra própria do jogo.
- A API PHP usa os pesos definidos em `api/round.php`.
- A versão Node usa os pesos definidos em `server.js`.
- O palpite aceita dez ingredientes, soma 100 e elimina acima de 5% nos três ingredientes eliminatórios.
- O ranking público lista acertos exatos.
- Morse usa pressão curta para ponto e longa para traço; a sequência esperada é `EU TE AMO`.

## Local

```sh
npm start
npm test
```

## Hostinger PHP/MySQL

1. Crie o banco e execute `api/schema.sql`.
2. Configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` e `DB_PASSWORD` no ambiente PHP da hospedagem.
3. Publique `public/` na raiz pública e `api/` junto a ela.
4. Use `api/round.php`, `api/guess.php` e `api/ranking.php`.

Credenciais não ficam no repositório. O ranking retorna somente palpiteiros com acerto exato.
# royalking
