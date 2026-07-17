import sys, datetime
_log = open("output/_run_long.log", "w", buffering=1)
sys.stdout = _log
sys.stderr = _log
def _ts(): return datetime.datetime.now().strftime("%H:%M:%S")
try:
    sys.argv = ["main.py", "--book", "Atomic Habits", "--lessons", "--advanced"]
    print(f"[{_ts()}] START long video (subtitle sync)", flush=True)
    import main
    r = main.generate_video("Atomic Habits", "en", mode="lessons", make_shorts=False)
    print(f"[{_ts()}] RETURN: {r}", flush=True)
except SystemExit as e:
    print(f"[{_ts()}] SystemExit {e.code}", flush=True)
except Exception:
    import traceback; traceback.print_exc()
    print(f"[{_ts()}] EXCEPTION", flush=True)
finally:
    _log.close()
