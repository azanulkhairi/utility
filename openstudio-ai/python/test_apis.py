import requests, os, json

pexels_key = os.environ.get('PEXELS_API_KEY', '')
pixabay_key = os.environ.get('PIXABAY_API_KEY', '')
print('PEXELS key:', pexels_key[:15] + '...' if pexels_key else 'NONE', f'({len(pexels_key)} chars)')
print('PIXABAY key:', pixabay_key[:15] + '...' if pixabay_key else 'NONE', f'({len(pixabay_key)} chars)')

if pexels_key:
    r = requests.get('https://api.pexels.com/v1/search',
                     headers={'Authorization': pexels_key},
                     params={'query': 'success people', 'per_page': 1}, timeout=10)
    data = r.json()
    print('Pexels:', r.status_code, 'photos:', len(data.get('photos', [])))

if pixabay_key:
    r = requests.get('https://pixabay.com/api/',
                     params={'key': pixabay_key, 'q': 'success', 'per_page': 1}, timeout=10)
    data = r.json()
    print('Pixabay:', r.status_code, 'hits:', len(data.get('hits', [])))
