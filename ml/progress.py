"""Training progress tracker — prints % in terminal + saves to JSON."""
import json
import sys
import time
from pathlib import Path


class ProgressTracker:
    def __init__(self, total_steps: int, progress_file: str | None = None):
        self.total = total_steps
        self.current = 0
        self.start = time.time()
        self.progress_file = Path(progress_file) if progress_file else None
        if self.progress_file:
            self.progress_file.parent.mkdir(parents=True, exist_ok=True)

    def step(self, message: str):
        self.current += 1
        pct = int((self.current / self.total) * 100)
        elapsed = int(time.time() - self.start)
        mins, secs = divmod(elapsed, 60)
        bar = self._bar(pct)
        line = f"\n[{self.current}/{self.total}] {pct}% {bar}  {message}  ({mins}m {secs}s)"
        print(line, flush=True)
        if self.progress_file:
            data = {
                "step": self.current,
                "total_steps": self.total,
                "percent": pct,
                "message": message,
                "elapsed_seconds": elapsed,
                "status": "running" if pct < 100 else "done",
            }
            self.progress_file.write_text(json.dumps(data, indent=2))

    def done(self, message: str = "Training complete"):
        elapsed = int(time.time() - self.start)
        mins, secs = divmod(elapsed, 60)
        print(f"\n{'='*60}", flush=True)
        print(f"  100% DONE — {message}", flush=True)
        print(f"  Total time: {mins}m {secs}s", flush=True)
        print(f"{'='*60}\n", flush=True)
        if self.progress_file:
            self.progress_file.write_text(json.dumps({
                "step": self.total,
                "total_steps": self.total,
                "percent": 100,
                "message": message,
                "elapsed_seconds": elapsed,
                "status": "done",
            }, indent=2))

    @staticmethod
    def _bar(pct: int, width: int = 20) -> str:
        filled = int(width * pct / 100)
        return "[" + "#" * filled + "-" * (width - filled) + "]"
