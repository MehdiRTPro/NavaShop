.PHONY: dev build test lint migrate-up migrate-down seed backup

dev:
	npm run dev

build:
	npm run build

test:
	npm test

lint:
	npm run lint

migrate-up:
	npm run cli migrate:up

migrate-down:
	npm run cli migrate:down

seed:
	npm run cli seed

backup:
	npm run cli db:backup
