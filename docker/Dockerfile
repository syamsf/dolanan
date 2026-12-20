# The game's database: players, their learned aim and calibration runs. The relay (inside the Vite
# dev server) applies the schema itself, so this image is the official one, pinned.
FROM postgres:19.0-trixie

HEALTHCHECK --interval=5s --timeout=3s --retries=10 \
  CMD pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB" || exit 1
