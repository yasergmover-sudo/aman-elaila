set -u
P=aman-elaila
KEY=AIzaSyCLlnM6KfNa6c418v_40CaW2lA_xVwNtYM
B="https://firestore.googleapis.com/v1/projects/$P/databases/(default)/documents"
signup(){ curl -s "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$KEY" -H 'Content-Type: application/json' -d '{"returnSecureToken":true}'; }
tok(){ echo "$1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["idToken"])'; }
id(){ echo "$1" | python3 -c 'import sys,json;print(json.load(sys.stdin)["localId"])'; }
code(){ curl -s -o /tmp/body.json -w "%{http_code}" "$@"; }
P1=$(signup); P2=$(signup); P3=$(signup)
T1=$(tok "$P1"); U1=$(id "$P1")
T2=$(tok "$P2"); U2=$(id "$P2")
T3=$(tok "$P3"); U3=$(id "$P3")
CODE=RT$RANDOM; F=f$CODE
echo "parent family:        $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d "{\"fields\":{\"owner\":{\"stringValue\":\"$U1\"},\"code\":{\"stringValue\":\"$CODE\"}}}" "$B/families/$F") (want 200)"
echo "parent member (approved): $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"parent"},"approved":{"booleanValue":true}}}' "$B/families/$F/members/$U1") (want 200)"
echo "parent sets a switch: $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"location":{"booleanValue":true}}}' "$B/families/$F/settings/devX") (want 200)"
echo "child joins with code (pending): $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d "{\"fields\":{\"role\":{\"stringValue\":\"child\"},\"code\":{\"stringValue\":\"$CODE\"},\"approved\":{\"booleanValue\":false}}}" "$B/families/$F/members/$U2") (want 200)"
echo "pending reads family doc: $(code -H "Authorization: Bearer $T2" "$B/families/$F") (want 403)"
echo "pending reads settings:   $(code -H "Authorization: Bearer $T2" "$B/families/$F/settings/devX") (want 403)"
echo "pending reads devices:    $(code -H "Authorization: Bearer $T2" "$B/families/$F/devices") (want 403)"
echo "pending writes a device:  $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"lat":{"stringValue":"1"}}}' "$B/families/$F/devices/dev2") (want 403)"
echo "pending reads own row:    $(code -H "Authorization: Bearer $T2" "$B/families/$F/members/$U2") (want 200)"
echo "pending self-approves:    $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"approved":{"booleanValue":true}}}' "$B/families/$F/members/$U2") (want 403)"
echo "parent approves child:    $(code -X PATCH -H "Authorization: Bearer $T1" -H 'Content-Type: application/json' -d '{"fields":{"approved":{"booleanValue":true}}}' "$B/families/$F/members/$U2") (want 200)"
sleep 2
echo "approved child reads settings: $(code -H "Authorization: Bearer $T2" "$B/families/$F/settings/devX") (want 200)"
echo "approved child writes device:  $(code -X PATCH -H "Authorization: Bearer $T2" -H 'Content-Type: application/json' -d '{"fields":{"lat":{"stringValue":"1"}}}' "$B/families/$F/devices/dev2") (want 200)"
echo "stranger, wrong code:     $(code -X PATCH -H "Authorization: Bearer $T3" -H 'Content-Type: application/json' -d '{"fields":{"role":{"stringValue":"child"},"code":{"stringValue":"WRONG1"},"approved":{"booleanValue":false}}}' "$B/families/$F/members/$U3") (want 403)"
echo "stranger, right code but approved true: $(code -X PATCH -H "Authorization: Bearer $T3" -H 'Content-Type: application/json' -d "{\"fields\":{\"role\":{\"stringValue\":\"child\"},\"code\":{\"stringValue\":\"$CODE\"},\"approved\":{\"booleanValue\":true}}}" "$B/families/$F/members/$U3") (want 403)"
echo "stranger reads family:    $(code -H "Authorization: Bearer $T3" "$B/families/$F") (want 403)"
