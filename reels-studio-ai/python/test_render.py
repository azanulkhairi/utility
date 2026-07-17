import sys, os, json

# Test each file
files = [
    sys.argv[1],  # timeline
    sys.argv[4] if len(sys.argv) > 4 else None,  # script
    sys.argv[5] if len(sys.argv) > 5 else None,  # voice
]

for i, f in enumerate(files):
    if f is None:
        print(f"arg {i}: None")
        continue
    print(f"arg {i}: {repr(f)}")
    print(f"  exists: {os.path.exists(f)}")
    if os.path.exists(f):
        with open(f, 'rb') as fp:
            raw = fp.read(20)
            print(f"  first 20 bytes: {raw}")
        try:
            with open(f, 'r', encoding='utf-8') as fp:
                data = json.load(fp)
                if isinstance(data, dict):
                    print(f"  OK - dict with keys: {list(data.keys())[:5]}")
                elif isinstance(data, list):
                    print(f"  OK - list with {len(data)} items")
        except Exception as e:
            print(f"  ERROR: {e}")
            with open(f, 'rb') as fp:
                all_data = fp.read()
                print(f"  Total size: {len(all_data)}")
                for pos in range(min(200, len(all_data))):
                    b = all_data[pos]
                    if b >= 0x80:
                        print(f"  Non-ASCII at {pos}: {hex(b)}")
                        break

# Now try the actual render
sys.path.insert(0, os.path.dirname(__file__))
from render_engine import render

render(sys.argv[1], sys.argv[2], 
       sys.argv[3] if len(sys.argv) > 3 else None,
       sys.argv[4] if len(sys.argv) > 4 else None,
       sys.argv[5] if len(sys.argv) > 5 else None,
       sys.argv[6] if len(sys.argv) > 6 else None)
