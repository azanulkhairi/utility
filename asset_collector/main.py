import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from config import Config
from logger import CollectorLogger
from collector import AssetCollector


def main():
    cfg = Config()

    errors = cfg.validate()
    if errors:
        print("Configuration errors:")
        for e in errors:
            print(f"  - {e}")
        print("\nSet API keys via environment variables:")
        print("  set PEXELS_API_KEY=your_key")
        print("  set PIXABAY_API_KEY=your_key")
        sys.exit(1)

    log = CollectorLogger(cfg)
    collector = AssetCollector(cfg, log)

    input_path = sys.argv[1] if len(sys.argv) > 1 else "assets_needed.json"
    collector.run(input_path)


if __name__ == "__main__":
    main()
