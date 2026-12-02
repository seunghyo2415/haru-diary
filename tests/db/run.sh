#!/usr/bin/env bash
# 로컬 PostgreSQL 에서 서버 스키마·권한(RLS)을 검사합니다.
#   사용법: PGHOST=/tmp PGPORT=5432 PGUSER=postgres tests/db/run.sh
set -euo pipefail
cd "$(dirname "$0")"
DB=haru_test_$$
psql -q -c "create database $DB" >/dev/null
trap 'psql -q -c "drop database if exists $DB" >/dev/null' EXIT
P="psql -q -v ON_ERROR_STOP=1 -d $DB"
$P -f 00-supabase-stub.sql
$P -f ../../supabase/1-setup.sql 2>/dev/null
$P -f ../../supabase/1-setup.sql 2>/dev/null   # 두 번 실행해도 되는지
$P -At -f 10-scenario.sql
$P -At -f 20-storage.sql
