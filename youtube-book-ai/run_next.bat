@echo off
set PYTHONIOENCODING=utf-8
chcp 65001 >nul
cd /d "D:\Project\youtube-book-ai"
python main.py --book "Think and Grow Rich" --lessons --advanced --sdxl --lang en
