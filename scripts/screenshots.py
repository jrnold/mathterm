#!/usr/bin/env python3
"""Retake the README screenshots in a real Ghostty window.

Each reply in docs/screenshots/<name>.md is written into a throwaway Claude
Code session as an assistant message, the session is resumed in a Ghostty
process of its own, with no user config (so the installed mathterm draws it,
no model call), and the window is captured to docs/<target>.png and cropped
to the reply. Unicode mode is forced by setting TMUX, which
mathterm takes to mean pictures can't be shown.

Usage: scripts/screenshots.py [latex|typst|unicode ...]

macOS only; needs Pillow. The terminal running this script needs Screen
Recording permission for screencapture. MATHTERM_SHOT_NOCROP=1 keeps the
whole window; MATHTERM_SHOT_WAIT sets the seconds to wait for the drawing.
"""

import datetime
import json
import os
import pathlib
import subprocess
import sys
import time
import uuid

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = {
    # name: (output file, user prompt, extra env, window columns, rows)
    "latex": ("screenshot.png", "Show me some math.", {}, 160, 90),
    "typst": ("screenshot-typst.png", "Announce mathterm in one typst block.", {}, 150, 44),
    "unicode": ("screenshot-unicode.png", "Show me some math, in a terminal without pictures.", {"TMUX": "/screenshot"}, 110, 52),
}
GHOSTTY = "/Applications/Ghostty.app/Contents/MacOS/ghostty"
# The font mathterm's terminalFont setting assumes.
FONT = os.environ.get("MATHTERM_SHOT_FONT", "Menlo")
# Small enough that the tallest reply fits a laptop screen.
FONT_SIZE = os.environ.get("MATHTERM_SHOT_FONT_SIZE", "10")
# A trusted folder, so the resumed session opens without a trust prompt.
CWD = pathlib.Path(os.environ.get("MATHTERM_SHOT_CWD", pathlib.Path.home() / "code" / "mathterm"))


def project_dir(cwd: pathlib.Path) -> pathlib.Path:
    return pathlib.Path.home() / ".claude" / "projects" / str(cwd).replace("/", "-").replace(".", "-")


def write_session(prompt: str, reply: str) -> tuple[str, pathlib.Path]:
    sid = str(uuid.uuid4())
    now = datetime.datetime.now(datetime.timezone.utc)
    stamp = lambda s: (now + datetime.timedelta(seconds=s)).isoformat().replace("+00:00", "Z")
    common = {"isSidechain": False, "userType": "external", "cwd": str(CWD), "sessionId": sid, "version": "2.1.351", "gitBranch": "main"}
    u, a = str(uuid.uuid4()), str(uuid.uuid4())
    records = [
        {**common, "parentUuid": None, "type": "user", "uuid": u, "timestamp": stamp(0),
         "message": {"role": "user", "content": prompt}},
        {**common, "parentUuid": u, "type": "assistant", "uuid": a, "timestamp": stamp(5),
         "message": {"id": "msg_" + uuid.uuid4().hex[:24], "type": "message", "role": "assistant",
                     "model": "claude-opus-5-5", "content": [{"type": "text", "text": reply}],
                     "stop_reason": "end_turn", "stop_sequence": None,
                     "usage": {"input_tokens": 1, "output_tokens": 1}}},
    ]
    path = project_dir(CWD) / f"{sid}.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(r) + "\n" for r in records))
    return sid, path


# The biggest on-screen window of the given process: the terminal window, not
# its menu bar's.
WINDOW_ID = """
import CoreGraphics
let pid = Int(CommandLine.arguments[1])!
let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as! [[String: Any]]
let area = { (w: [String: Any]) -> Double in
  let b = w["kCGWindowBounds"] as! [String: Double]; return b["Width"]! * b["Height"]! }
if let w = list.filter({ ($0["kCGWindowOwnerPID"] as? Int) == pid && ($0["kCGWindowLayer"] as? Int) == 0 }).max(by: { area($0) < area($1) }) {
  print(w["kCGWindowNumber"]!)
}
"""


def window_id(pid: int) -> str | None:
    out = subprocess.run(["swift", "-e", WINDOW_ID, str(pid)], capture_output=True, text=True).stdout.strip()
    return out or None


def crop(png: pathlib.Path) -> None:
    """Keeps the reply alone: from below the highlighted row of the user's
    prompt down to its last drawn row above the prompt box's rule."""
    from PIL import Image

    img = Image.open(png).convert("RGB")
    w, h = img.size
    px = img.load()
    xs = range(w * 2 // 3, w - 16, 5)  # right of any prompt text
    bg = px[w - 40, h // 2]

    def band(y: int) -> bool:  # one colour, not the background, across the row
        row = [px[x, y] for x in xs]
        c = row[len(row) // 2]
        return c != bg and row.count(c) > 0.8 * len(row)

    def blank(y: int) -> bool:
        return all(px[x, y] == bg for x in range(16, w - 16, 2))

    y = 64  # below Ghostty's title bar, at 2x
    while not band(y):  # the prompt's highlighted row
        y += 1
    while band(y):
        y += 1
    top = y
    while not band(y):  # the prompt box's top rule
        y += 1
    bottom = y
    while blank(bottom - 1):
        bottom -= 1
    while blank(top):
        top += 1
    body = img.crop((0, top, w - 8, bottom))
    out = Image.new("RGB", (body.width + 16, body.height + 40), bg)
    out.paste(body, (12, 20))
    out.save(png)


def shoot(name: str, wait: float) -> None:
    target, prompt, env, cols, rows = SHOTS[name]
    reply = (ROOT / "docs" / "screenshots" / f"{name}.md").read_text().strip()
    sid, session = write_session(prompt, reply)
    title = f"mathterm-shot-{name}"
    envs = " ".join(f"{k}={v}" for k, v in env.items())
    # A fixed dark theme, so the shot does not hang on the system's appearance.
    command = f"cd {CWD} && env {envs} claude --settings '{{\"theme\":\"dark\"}}' --resume {sid}"
    # The binary run directly is a Ghostty of its own, apart from any already
    # open, and with no user config or saved windows it opens just this one.
    ghostty = subprocess.Popen([GHOSTTY, "--config-default-files=false", "--window-save-state=never",
                                "--quit-after-last-window-closed=true", "--confirm-close-surface=false",
                                f"--font-family={FONT}", f"--font-size={FONT_SIZE}", f"--title={title}", f"--window-width={cols}",
                                f"--window-height={rows}", "-e", "/bin/zsh", "-lc", command],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(wait)
        wid = window_id(ghostty.pid)
        if wid is None:
            raise SystemExit(f"no window from Ghostty pid {ghostty.pid}")
        out = ROOT / "docs" / target
        subprocess.run(["screencapture", "-o", "-x", "-l", wid, str(out)], check=True)
        if not os.environ.get("MATHTERM_SHOT_NOCROP"): crop(out)
        print(f"{name}: {out}")
    finally:
        ghostty.terminate()
        ghostty.wait(10)
        session.unlink(missing_ok=True)


if __name__ == "__main__":
    names = sys.argv[1:] or list(SHOTS)
    for n in names:
        shoot(n, float(os.environ.get("MATHTERM_SHOT_WAIT", "40")))
