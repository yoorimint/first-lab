#!/usr/bin/env bash
# 텔레그램 봇이 들어가 있는 채팅방 번호 보기 (상담 문의 알림 받을 방 고르기, bot/consult_notify.py).
# 먼저: set-secrets.sh FIRSTLAB_TELEGRAM_TOKEN 로 봇 토큰을 넣고, 단톡방에 봇을 초대한 뒤 그 방에서 /start@봇아이디 를 한 번 보낸다
# (단톡방에선 봇 아이디를 붙인 명령만 봇에게 전달되는 설정이 기본 — 그냥 /start 는 안 옴. 아이디는 이 명령이 알려 줌).
# 나온 번호를 set-secrets.sh FIRSTLAB_TELEGRAM_CHAT 로 넣으면 끝. 토큰은 화면에 찍지 않는다.
set -euo pipefail
SECRETS=${FIRSTLAB_SECRETS:-/etc/first-lab/secrets.env}   # 시험용으로만 바꿈 (tests/test_consult.py)
TOKEN=$(grep -E '^FIRSTLAB_TELEGRAM_TOKEN=' "$SECRETS" 2>/dev/null | head -1 | cut -d= -f2- || true)
[ -n "$TOKEN" ] || { echo "토큰이 없어요. 먼저: $(dirname "$0")/set-secrets.sh FIRSTLAB_TELEGRAM_TOKEN"; exit 1; }

# 이 토큰의 봇 이름·아이디 (방에 초대한 봇과 같은지 보이게, 12/1 운영자 '/start 보냈는데 반응없다')
BOT=$(curl -s -m 15 "https://api.telegram.org/bot${TOKEN}/getMe" | python3 -c '
import json, sys
try:
    r = json.load(sys.stdin).get("result") or {}
except ValueError:
    r = {}
print(r.get("username", ""))
' || true)
[ -n "$BOT" ] && echo "이 토큰의 봇: @$BOT (방 참가자에 이 봇이 있어야 해요)"

curl -s -m 15 "https://api.telegram.org/bot${TOKEN}/getUpdates" | BOT="$BOT" python3 -c '
import json, sys
try:
    d = json.load(sys.stdin)
except ValueError:
    sys.exit("텔레그램 응답을 읽지 못했어요. 잠시 뒤 다시 실행해 주세요.")
if not d.get("ok"):
    sys.exit("토큰이 맞지 않아요 (" + str(d.get("description", "")) + "). set-secrets.sh 로 다시 넣어 주세요.")
seen = {}
for u in d.get("result", []):
    for k in ("message", "my_chat_member", "channel_post", "edited_message"):
        c = (u.get(k) or {}).get("chat")
        if c:
            seen[c["id"]] = (c.get("type", ""), c.get("title") or " ".join(x for x in (c.get("first_name"), c.get("last_name")) if x))
if not seen:
    import os
    bot = os.environ.get("BOT", "")
    cmd = f"/start@{bot}" if bot else "/start@봇아이디"
    # 단톡방에서는 봇 이름을 붙인 명령만 봇에게 전달된다 (텔레그램 기본 설정) — 그냥 /start 는 안 옴
    sys.exit("아직 받은 메시지가 없어요. 봇을 단톡방에 초대하고, 그 방에서 " + cmd + " 를 보낸 뒤 다시 실행해 주세요."
             "\n(단톡방에서는 그냥 /start 가 아니라 봇 아이디를 붙인 " + cmd + " 만 봇에게 전달돼요)")
names = {"group": "단톡방", "supergroup": "단톡방", "private": "1:1 대화", "channel": "채널"}
print("채팅방 번호 (이 중 알림 받을 방의 번호를 FIRSTLAB_TELEGRAM_CHAT 에 넣으세요):")
for cid, (typ, title) in seen.items():
    print(f"  {cid}   {names.get(typ, typ)}  {title}")
'
