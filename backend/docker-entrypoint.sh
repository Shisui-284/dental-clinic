#!/bin/sh
set -e

# Hỗ trợ dán trực tiếp Connection String của Neon (postgresql://user:pass@host/db?sslmode=require...)
# vào biến môi trường DATABASE_URL mà không cần tự tách DB_URL / DB_USERNAME / DB_PASSWORD.
if [ -z "${DB_URL:-}" ] && [ -n "${DATABASE_URL:-}" ]; then
  # Tự lọc trường hợp lỡ dán cả chuỗi "psql 'postgresql://...'" hoặc dấu nháy bao ngoài
  raw_url=$(printf '%s' "$DATABASE_URL" | sed -e "s/^[[:space:]]*psql[[:space:]]*//" -e "s/^['\"]//" -e "s/['\"][[:space:]]*$//" -e "s/channel_binding=/channelBinding=/g")
  case "$raw_url" in
    jdbc:*)
      export DB_URL="$raw_url"
      ;;
    postgres://* | postgresql://*)
      stripped="${raw_url#*://}"
      case "$stripped" in
        *@*)
          creds="${stripped%@*}"
          host_and_path="${stripped##*@}"
          if [ -z "${DB_USERNAME:-}" ]; then
            export DB_USERNAME="${creds%%:*}"
          fi
          if [ -z "${DB_PASSWORD:-}" ]; then
            export DB_PASSWORD="${creds#*:}"
          fi
          ;;
        *)
          host_and_path="$stripped"
          ;;
      esac
      case "$host_and_path" in
        *currentSchema=*)
          export DB_URL="jdbc:postgresql://${host_and_path}"
          ;;
        *\?*)
          export DB_URL="jdbc:postgresql://${host_and_path}&currentSchema=public"
          ;;
        *)
          export DB_URL="jdbc:postgresql://${host_and_path}?currentSchema=public"
          ;;
      esac
      ;;
  esac
fi

JAVA_OPTS="${JAVA_OPTS:--Xms64m -Xmx300m -XX:+UseSerialGC}"

exec java $JAVA_OPTS \
  -Dserver.port="${PORT:-8080}" \
  -Duser.timezone=Asia/Ho_Chi_Minh \
  -jar /app/app.jar
