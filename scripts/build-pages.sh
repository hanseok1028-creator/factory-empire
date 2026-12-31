#!/usr/bin/env bash
# FACTORY EMPIRE — GitHub Pages 정적 export 빌드
#  - 임시 복사본에서 서버 API 라우트(src/app/api)를 뺀 채 output: "export" 로 빌드한다.
#  - 로컬 개발 트리(src/)는 건드리지 않는다. 결과물은 out/ 에 생긴다.
#  - 사용: bash scripts/build-pages.sh   (BASE_PATH 기본값 /factory-empire)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE_PATH="${BASE_PATH:-/factory-empire}"
WORK="${PAGES_WORK:-$ROOT/../.factory-empire-pages-build}"

echo "[pages] staging static export in $WORK (basePath=$BASE_PATH)"
rm -rf "$WORK"
mkdir -p "$WORK"
# .git / .next / out / node_modules 를 뺀 소스만 복사
tar -C "$ROOT" --exclude=./.git --exclude=./.next --exclude=./out --exclude=./node_modules -cf - . | tar -C "$WORK" -xf -
# 정적 export 에서는 동적 서버 라우트(/api/ai/chat)를 지원하지 않으므로 제외 — 클라이언트는 실패 시 결정적 오프라인 모드로 동작
rm -rf "$WORK/src/app/api"
# Turbopack 은 작업 루트 밖 symlink node_modules 를 거부하므로 하드링크 복사(같은 파일시스템에서 즉시·용량 추가 없음)
cp -al "$ROOT/node_modules" "$WORK/node_modules"

cd "$WORK"
NEXT_STATIC_EXPORT=1 NEXT_PUBLIC_BASE_PATH="$BASE_PATH" NEXT_TELEMETRY_DISABLED=1 ./node_modules/.bin/next build

rm -rf "$ROOT/out"
cp -a "$WORK/out" "$ROOT/out"
touch "$ROOT/out/.nojekyll"
rm -rf "$WORK"
echo "[pages] done → $ROOT/out"
