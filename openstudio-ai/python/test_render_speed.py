import sys, os, time, requests, numpy as np, cv2
sys.path.insert(0, r'D:\Project\openstudio-ai\python')

pexels_key = os.environ.get('PEXELS_API_KEY', '')
url = "https://api.pexels.com/v1/search"
headers = {"Authorization": pexels_key}
params = {"query": "success people business", "per_page": 1, "orientation": "landscape"}

t0 = time.time()
resp = requests.get(url, headers=headers, params=params, timeout=15)
t1 = time.time()
print(f'Pexels search: {(t1-t0)*1000:.0f}ms, status: {resp.status_code}')

photo = resp.json().get('photos', [None])[0]
if photo:
    img_url = photo.get('src', {}).get('large') or photo.get('src', {}).get('medium')
    print(f'Image URL: {img_url}')
    t0 = time.time()
    img_resp = requests.get(img_url, timeout=30)
    t1 = time.time()
    print(f'Image download: {(t1-t0)*1000:.0f}ms, size: {len(img_resp.content)} bytes')
    img_bytes = np.frombuffer(img_resp.content, np.uint8)
    img = cv2.imdecode(img_bytes, cv2.IMREAD_COLOR)
    print(f'Decoded: {img.shape}')

# Also test AI image gen speed
from ai_image_generator import AIImageGenerator
gen = AIImageGenerator()
t0 = time.time()
try:
    result = gen.generate("successful business meeting", cache_key="test", emotion="hope", style="photography", use_llm=False)
    t1 = time.time()
    print(f'AI gen: {(t1-t0)*1000:.0f}ms, result: {"OK" if result is not None else "None"}')
except Exception as e:
    t1 = time.time()
    print(f'AI gen: {(t1-t0)*1000:.0f}ms, error: {e}')
