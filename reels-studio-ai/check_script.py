import json, os, re

latest = "pipeline_1783579466047_j02q3"
data = json.load(open(f'output/{latest}/script.json'))

# Count topic repetitions
topic = data.get('topic', '')
# Short form of topic
short = 'matematika'
topic_count = sum(p['voice_text'].lower().count('kenapa matematika itu sulit bagi kebanyakan orang') for p in data['paragraphs'])
short_count = sum(p['voice_text'].lower().count(short) for p in data['paragraphs'])
print(f'Full topic occurrences: {topic_count}')
print(f'Short form ({short}) occurrences: {short_count}')
print(f'Total paragraphs: {len(data["paragraphs"])}')
print(f'Total words: {data["wordCount"]}')
print()

# Print first 8 paragraphs
for i, p in enumerate(data['paragraphs'][:8]):
    t = p['voice_text']
    print(f'P{i+1} ({p["purpose"]}, {p["estimated_duration"]}s): {t[:150]}')
    print()
