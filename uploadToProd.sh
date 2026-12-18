#!/bin/sh
set -e

ssh lumosdocker "cd /home/dockeruser/containers/cursorhack && git pull && docker compose restart"
