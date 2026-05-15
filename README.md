# Codex from Telegram

Run OpenAI Codex CLI tasks from a private Telegram bot.

This project is a TypeScript Telegram bot built with grammY. It listens for messages from allowed Telegram users, passes each request to `codex exec`, and sends the Codex response back to Telegram.

## Features

- Telegram polling bot, no public webhook required.
- Allowlist by Telegram numeric ID or username.
- Configurable base prompt for every Codex task.
- Docker Compose deployment.
- Persistent Codex authentication via a Docker volume.
- Markdown responses rendered in Telegram.
- Upload support for images, videos, and `txt`, `pdf`, `docx` documents.
- Temporary uploads are copied to `/uploads` and deleted after the response is sent.

## Requirements

- Docker and Docker Compose
- Make
- A Telegram bot token from BotFather
- A Codex account available to the Codex CLI

## Quick Start

1. Copy the example override file:

```bash
cp docker-compose.override.example.yml docker-compose.override.yml
```

2. Edit `docker-compose.override.yml`:

- set `TELEGRAM_BOT_TOKEN`;
- set `TELEGRAM_ALLOWED_USERS`;
- adjust `CODEX_BASE_PROMPT` for your workspace.

3. Build and start the bot:

```bash
make up
```

4. In another terminal, authenticate Codex inside the running container:

```bash
make auth
```

Follow the device-auth instructions printed by Codex. The login state is stored in the `codex-home` Docker volume, so rebuilding the image will not require a new login. Do not run `docker compose down -v` unless you intentionally want to delete the saved Codex login.

## Configuration

Configuration is passed through Docker Compose environment variables.

`TELEGRAM_BOT_TOKEN` is the token from BotFather.

`TELEGRAM_ALLOWED_USERS` is a comma-separated list of allowed Telegram IDs or usernames. Usernames may be written with or without `@`.

`CODEX_BASE_PROMPT` is prepended to every user request before it is sent to Codex.

`CODEX_WORKDIR` is the working directory for `codex exec`. The default is `/workspace`.

`UPLOADS_DIR` is where Telegram attachments are stored while Codex is running. The default is `/uploads`.

`CODEX_HOME` is where Codex stores its config and authentication. The default is `/root/.codex`, mounted as the persistent `codex-home` volume.

## Commands

```bash
make          # show all Makefile commands
make up       # build and start the bot
make auth     # run Codex device authentication in the bot container
```

## File Uploads

Authorized users can send:

- images;
- videos;
- `txt`, `pdf`, and `docx` documents.

The bot downloads the file to `UPLOADS_DIR`, includes the local file path in the Codex prompt, and removes the file after the Telegram response is sent.

## Contributing

Contributions and issues are welcome. Please open an issue for bugs, feature requests, or setup problems, and open a pull request for improvements.
