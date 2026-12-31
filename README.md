# IranCrypto Market Social Media Bot

One daily AWS Lambda that fetches data from the [IranCrypto Market API](https://irancrypto.market/api/), renders images with Handlebars and Chromium, and publishes to X, Telegram and Instagram through [Postiz](https://docs.postiz.com/public-api/introduction).

## Posts

Runs at 09:00 Tehran time. All text and images are in English.

| Job | When | Channels | Content |
|-----|------|----------|---------|
| `daily` | Every day | X, Telegram | Top 10 coins by volume |
| `rate` | Every day | X, Telegram | Implied rial per dollar (IRR price / USD price) |
| `weekly` | Saturday | Instagram, Telegram | Top coins and exchange market share |
| `monthly` | 1st of the month | Instagram, Telegram | Exchange leaderboard; exchanges without a volume are left out |

AI writes only the opening line. If it fails, the post goes out without it. X text carries no links, because X charges more for posts with a URL.

## Layout

```
index.js         Lambda handler, picks jobs by Tehran date
src/content.js   one builder per job (images and text)
src/postiz.js    upload media, create post
src/api.js       IranCrypto API
src/html.js      Handlebars + Chromium rendering
src/ai.js        optional opening line
```

## Setup

1. `npm install`
2. Connect the X, Telegram and Instagram channels in Postiz and create a Public API key.
3. `cp .env.example .env` and fill it in. Channel IDs come from `GET /public/v1/integrations`.
4. `npm run deploy:chromium`, then `npm run deploy`.

## Running a job

`DRY_RUN` is `true` by default, which creates drafts to review in Postiz. Set it to `false` to publish.

```bash
serverless invoke -f publisher --data '{"job": "daily"}'
```

AWS retries are off so nothing is posted twice. A failed job does not stop the others; rerun it with the command above after checking Postiz.

## Environment Variables

| Variable | Description |
|----------|-------------|
| `IRANCRYPTO_API_KEY` | IranCrypto Market API key |
| `POSTIZ_API_URL` | Postiz base URL without `/public/v1` (self-hosted: `https://your-host/api`) |
| `POSTIZ_API_KEY` | Postiz Public API key |
| `POSTIZ_X_ID`, `POSTIZ_TELEGRAM_ID`, `POSTIZ_INSTAGRAM_ID` | Postiz channel IDs |
| `DRY_RUN` | Only `false` publishes (default `true`) |
| `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL` | Optional opening line from any OpenAI-compatible API (defaults: OpenAI, `gpt-4o-mini`) |
| `CHROMIUM_LAYER_ARN` | Set by `deploy:chromium` |
| `CHROMIUM` | Local only: path to a Chrome binary |

## Chromium Layer Deployment

The project automatically deploys Chromium layers for Puppeteer with version auto-detection:

```bash
# Auto-detect and deploy compatible Chromium version
npm run deploy:chromium

# Force a specific Chromium version
./scripts/deploy-chromium-layer.sh --chromium 143.0.0

# Custom profile and region
./scripts/deploy-chromium-layer.sh --profile production --region us-east-1
```

The script auto-detects your Puppeteer version, fetches the compatible Chromium build, deploys both x64 and arm64 layers, cleans up S3 artifacts, and updates your `.env` with the layer ARNs.

## Serverless Deployment

Pushing to `main` deploys through `.github/workflows/deploy.yml`. Set these as GitHub Actions secrets and variables.

**Secrets:** `IRANCRYPTO_API_KEY`, `POSTIZ_API_KEY`, `AI_API_KEY`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`

**Variables:** `POSTIZ_API_URL`, `POSTIZ_X_ID`, `POSTIZ_TELEGRAM_ID`, `POSTIZ_INSTAGRAM_ID`, `DRY_RUN`, `CHROMIUM_LAYER_ARN`, `AI_BASE_URL`, `AI_MODEL`

## Logs

JSON logs in CloudWatch, kept 30 days. A failed job marks the invocation as an error (Lambda `Errors` metric).

```bash
serverless logs -f publisher --startTime 2d
```

## Testing

```bash
npm test                                  # unit tests
npm run test:functional                   # render every job and print its text, posts nothing
npm run test:functional -- rate           # one job
```

## Prerequisites

- **Node.js** 26.x
- **Serverless Framework** 4.x
- **AWS CLI** with Lambda permissions

## Contributing

Pull requests are welcome.

## License

[MIT License](https://opensource.org/licenses/MIT)
