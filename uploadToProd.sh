#!/bin/sh
set -e

# Pull source, rebuild the Node→nginx image, recreate the container.
# No npm on the host — the Dockerfile build stage runs it inside Docker.
ssh lumosdocker "cd /home/dockeruser/containers/lumpi-health && git pull && docker compose up -d --build"
