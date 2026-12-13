"""Run one reviewer-selected action against the isolated display's pinned MCP server."""
import base64
import json
import subprocess
import sys
import time


def run(server, actions):
    sequence = 0

    def send(message):
        server.stdin.write(json.dumps({"jsonrpc": "2.0", **message}) + "\n")
        server.stdin.flush()

    def rpc(method, params):
        nonlocal sequence
        sequence += 1
        send({"id": sequence, "method": method, "params": params})
        for line in server.stdout:
            reply = json.loads(line)
            if reply.get("id") == sequence:
                if "error" in reply:
                    raise RuntimeError(str(reply["error"])[:500])
                return reply["result"]
        raise RuntimeError("Computer Use disconnected")

    def tool(name, args):
        result = rpc("tools/call", {"name": name, "arguments": args})
        if result.get("isError"):
            raise RuntimeError(str(result.get("content"))[:500])
        return result["content"]

    def screenshot():
        blocks = tool("screenshot", {"full_screen": True, "format": "png", "max_width": 1100, "max_bytes": 524288})
        image = next(b["data"] for b in blocks if b.get("type") == "image" and b["mimeType"] == "image/png")
        data = base64.b64decode(image, validate=True)
        if len(data) > 524288 or not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Invalid screenshot")
        return image

    rpc("initialize", {"protocolVersion": "2024-11-05", "capabilities": {},
                       "clientInfo": {"name": "poteto-review", "version": "1"}})
    send({"method": "notifications/initialized"})
    if isinstance(actions, dict):
        actions = [actions]
    if not isinstance(actions, list) or not 1 <= len(actions) <= 4:
        raise ValueError("Expected one to four actions")
    frames = []
    steps = []
    for action in actions:
        target = {"include_screenshot": False}
        if action.get("appName"):
            target["app_name_or_bundle_identifier"] = action["appName"]
        tool("get_app_state", target)
        if not frames:
            frames.append(screenshot())
        name = action["tool"]
        if name not in ("click", "press_key", "type_text"):
            raise ValueError("Unsupported UI action")
        result = tool(name, {**action["arguments"], "include_tree": False, "screenshot_after": False})
        replies = [json.loads(b["text"]) for b in result if b.get("type") == "text"]
        if not any(r.get("ok") is True and r.get("action") == name for r in replies):
            raise RuntimeError("Computer Use did not confirm the action: " + str(replies)[:500])
        time.sleep(1)
        frames.append(screenshot())
        steps.append({"tool": name, "confirmed": True, "changed": frames[-1] != frames[-2]})
    print("__WISH_CUA__" + json.dumps({"steps": steps, "frames": frames}))


if __name__ == "__main__":
    with subprocess.Popen(["/opt/autopilot/computer-use-linux", "mcp"], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, text=True) as server:
        try:
            run(server, json.loads(sys.argv[1]))
        finally:
            server.terminate()
