# Show this help
help:
	@cat $(MAKEFILE_LIST) | docker run --rm -i xanders/make-help

##
## Docker
##

# Build images and start the Telegram bot
up:
	docker compose run --build --service-ports bot

# Stop and remove bot containers
down:
	docker compose down

# Show bot logs
logs:
	docker compose logs -f bot

# Run Codex auth inside the bot container
auth:
	docker compose exec bot codex

##
## Development
##

# Install npm dependencies
install:
	npm install

# Run TypeScript type checks
typecheck:
	npm run typecheck

# Build the TypeScript application
build:
	npm run build

.PHONY: help up down logs auth install typecheck build

.DEFAULT_GOAL := help
