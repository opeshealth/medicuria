"""Synthetic disposable helper. Request and credentials arrive only on private stdin."""
import json
import ssl
import sys
import urllib.error
import urllib.request

request = json.load(sys.stdin)
context = ssl.create_default_context(cafile="/fixture/ca.pem")
context.load_cert_chain("/fixture/ca.pem", "/fixture/client-key.pem")
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPSHandler(context=context))
payload = request.get("payload")
data = None if payload is None else json.dumps(payload).encode()
call = urllib.request.Request("https://kms-provider:8200" + request["path"], data=data,
    method=request.get("method") or ("POST" if data is not None else "GET"))
call.add_header("Content-Type", "application/json")
if request.get("token"): call.add_header("X-Vault-Token", request["token"])
try:
    with opener.open(call, timeout=10) as response:
        result = response.read(1024 * 1024)
        print(json.dumps({"status": response.status, "body": json.loads(result) if result else {}}))
except urllib.error.HTTPError as error:
    safe_errors = []
    try:
        body = json.loads(error.read(16384))
        for message in body.get("errors", [])[:3]:
            if not isinstance(message, str): continue
            secrets = [request.get("token", "")]
            if isinstance(payload, dict): secrets.extend(value for name, value in payload.items() if name in {"key", "token", "password"} and isinstance(value, str))
            for secret in secrets:
                if secret: message = message.replace(secret, "[redacted]")
            safe_errors.append(message[:320])
    except (ValueError, OSError): pass
    print(json.dumps({"status": error.code, "body": {}, "errors": safe_errors}))
except (OSError, urllib.error.URLError):
    print(json.dumps({"status": 0, "body": {}}))
