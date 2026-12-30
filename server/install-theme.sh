#!/usr/bin/env bash
# 테마 설치 (quick-deploy.sh·wp-setup.sh 가 같이 씀). 사용: install-theme.sh <저장소의 테마 폴더> <사이트의 테마 폴더> <주인:묶음>
# 도구 부품이 늘어 400MB 가 넘으므로 (12/30) 지우고 다시 복사하지 않는다: 그 몇 초 동안 사이트가 깨지고 디스크를 통째로 다시 쓴다.
#   - rsync 가 있으면 바뀐 파일만
#   - 없으면 옆에 다 만들어 둔 뒤 이름만 바꿔 끼움 (끊기는 시간이 거의 없음)
set -euo pipefail

FROM="${1%/}"; TO="${2%/}"; OWNER="$3"
[ -f "$FROM/style.css" ] || { echo "테마가 아님: $FROM — 아무것도 바꾸지 않음"; exit 1; }

RSYNC="${RSYNC:-rsync}"   # 시험에서 없는 이름을 주면 없는 서버처럼 돎
if command -v "$RSYNC" >/dev/null; then
  mkdir -p "$TO"
  "$RSYNC" -a --checksum --delete --delete-after --delay-updates --chown="$OWNER" --chmod=D750,F640 "$FROM/" "$TO/"
  echo "바뀐 파일만 설치함"
else
  NEW="$(dirname "$(dirname "$TO")")/.theme-new"; OLD="$(dirname "$(dirname "$TO")")/.theme-old" # themes 폴더 밖: 다른 테마로 보이지 않게
  rm -rf "$NEW" "$OLD"
  cp -r "$FROM" "$NEW"
  chown -R "$OWNER" "$NEW"
  find "$NEW" -type d -exec chmod 750 {} + && find "$NEW" -type f -exec chmod 640 {} +
  if [ -e "$TO" ]; then mv "$TO" "$OLD"; fi
  mv "$NEW" "$TO"
  rm -rf "$OLD"
  echo "새로 만들어 바꿔 끼움 (rsync 없음)"
fi
echo "테마 크기 $(du -sh "$TO" | cut -f1), 서버 디스크 남은 곳 $(df -h --output=avail,pcent "$TO" | tail -1 | xargs)"
