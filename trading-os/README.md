# Trading OS

App Next.js — journal, Mesa de Operação (XAUUSD / SOLUSD), Morning Brief e AI Coach (Gemini).

Documentação do produto: ver [README na raiz do repositório](../README.md).

```bash
npm install
echo "GEMINI_API_KEY=..." > .env.local
npm run dev
```

Abre http://localhost:3000 e começa em **/sessao**.

## Uso diário: `npm run app` (leve)

`npm run dev` é para mexer no código: compila cada página e vigia os ficheiros, e chega a 1–3 GB de RAM.
Para operar no dia-a-dia usa:

```bash
npm run app   # compila uma vez (~1 min) e arranca em modo produção (~200 MB de RAM)
```

O motor de sinais, os alertas e os crons correm igual. Depois de um `git pull`, volta a correr `npm run app`.

## Prontidão diária (Intervals.icu)

Cor do dia (verde / amarelo / vermelho) a partir do HRV, FC de repouso e sono do Intervals.icu. Aparece no Overview e na faixa de estado da Mesa; cada trade nova grava a cor do seu dia (coluna `readiness`); em dia vermelho a app pede confirmação antes de registar uma entrada.

Põe a chave da API (Intervals.icu → Settings → Developer Settings) no `.env.local` e reinicia a app:

```
INTERVALS_API_KEY=a-tua-chave
```

A chave só é usada no servidor (`/api/readiness`, autenticação Basic com utilizador `API_KEY`); nunca chega ao browser. Sem chave, o cartão mostra "Sem configuração" e o resto da app funciona igual. A app pede de novo ao Intervals.icu no máximo de 30 em 30 min (5 min enquanto ainda não há dados de hoje); o botão ↻ força. Regras da cor em `lib/readiness.ts`.

## Gemini (AI Coach / Morning Brief)

HTTP **503/429** = saturação temporária da Google (**não** é a chave). Journal, Mesa e alertas continuam.

Modelos por omissão (Set 2026):

```
GEMINI_API_KEY=AIza...
GEMINI_MODEL=gemini-3.6-flash
GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite,gemini-flash-latest
```

- `gemini-2.0-flash` / `-lite` — **shut down** (não usar)
- `gemini-2.5-flash` — shutdown ~16 Out 2026 (não usar como primário)
- `gemini-3.6-flash` — multimodal (texto + imagens) — **primário**
- Screenshots do Coach são comprimidos (JPEG ≤1280px) antes do envio

Se o 503 continuar: espera 2–5 min e gera de novo em **/ai-coach**.
