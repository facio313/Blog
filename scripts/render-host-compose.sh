#!/bin/sh
# The restricted host deployer supplies two immutable images and reads one file
# for both deployment and rollback. Never expand the operator's environment here.
set -eu
cd "$(dirname "$0")/.."
exec docker compose --env-file /dev/null --project-name blog \
  -f docker-compose.prod.yml -f docker-compose.author.yml -f - \
  config --no-interpolate --no-normalize --no-path-resolution <<'YAML'
services:
  blogServer:
    image: ${BLOG_SERVER_IMAGE:?BLOG_SERVER_IMAGE must be an immutable GHCR tag}
    pull_policy: never
    stop_grace_period: 30s
    environment:
      PORTFOLIO_BRANCH: main
      PORTFOLIO_AUTH_MODE: sso
      BLOG_AUTHOR_USERNAME: cks
      BLOG_PUBLIC_BASE_URL: ${BLOG_PUBLIC_BASE_URL:?BLOG_PUBLIC_BASE_URL is required}
    healthcheck:
      test:
        - CMD
        - node
        - -e
        - >-
          const api = 'http://127.0.0.1:9176/blog/api/';
          Promise.all([fetch(api + 'health'), fetch(api + 'author/session')])
          .then(async ([health, session]) => {
            if (!health.ok || session.status !== 401 || (await session.json()).error !== 'login_required')
              process.exit(1)
          }).catch(() => process.exit(1))
  blogWeb:
    image: ${BLOG_WEB_IMAGE:?BLOG_WEB_IMAGE must be an immutable GHCR tag}
    pull_policy: never
    stop_grace_period: 30s
    environment:
      PORTFOLIO_BRANCH: main
      PORTFOLIO_AUTH_MODE: sso
YAML
