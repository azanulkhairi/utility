import logging
import sys
from datetime import datetime
from pathlib import Path


class CollectorLogger:
    def __init__(self, config):
        self.log_dir = Path(config.log_dir) / datetime.now().strftime("%Y%m%d")
        self.log_dir.mkdir(parents=True, exist_ok=True)
        self._logger = self._build(config.log_level)

    def _build(self, level_name: str):
        logger = logging.getLogger("asset_collector")
        logger.setLevel(getattr(logging, level_name.upper(), logging.INFO))
        logger.handlers.clear()

        fmt = logging.Formatter("%(asctime)s | %(levelname)-8s | %(message)s")

        fh = logging.FileHandler(str(self.log_dir / "collector.log"), encoding="utf-8")
        fh.setFormatter(fmt)
        logger.addHandler(fh)

        ch = logging.StreamHandler(sys.stdout)
        ch.setFormatter(fmt)
        logger.addHandler(ch)

        return logger

    def info(self, msg: str):
        self._logger.info(msg)

    def warning(self, msg: str):
        self._logger.warning(msg)

    def error(self, msg: str):
        self._logger.error(msg)

    def debug(self, msg: str):
        self._logger.debug(msg)
