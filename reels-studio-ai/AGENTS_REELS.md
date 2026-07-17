# Reels Studio AI — Facebook Reels Enhancement Directives

**Target Platform:** Facebook Reels (9:16 vertical, 15-60 detik)
**Audience:** Indonesia, dewasa muda 20-35 tahun
**Benchmark:** Konten viral psychology/motivation/finance Reels dengan 50K+ views

---

## Kunci Sukses Facebook Reels

| Dimensi | Target | Implementation |
|---------|--------|----------------|
| **Hook** | 0-2 detik harus stop scroll | Teks besar + voiceover energik + visual kontras |
| **Durasi** | 15-60 detik (ideal 30s) | ScriptAgent sudah di-set default 30s |
| **Teks** | Dominan, bisa dibaca tanpa suara | Font besar (1.4x), kontras tinggi, bottom margin 80px |
| **Aspek Ratio** | 9:16 vertikal (1080x1920) | Default di config & render_engine |
| **Pacing** | Super cepat, cut tiap 2-4 detik | 5 bagian: hook → problem → insight → tip → cta |
| **CTA** | Share, tag teman, comment | "Tag temanmu yang perlu ini!" built-in di caption |
| **Musik** | Energetic, trending sounds | TTS rate +20%, voice pilih yang ceria |
| **Emotional Arc** | Curiosity → Tension → Revelation → FOMO | CreativeDirectorEngine: reels color palette |

---

## Agent-Specific Overrides

### ScriptAgent
- **Platform:** `facebook` / `reels`
- **Durasi default:** 30 detik
- **Words per second:** 4.5 (lebih cepat dari 3.5 untuk YouTube)
- **Struktur:** 5 bagian (Hook, Problem, Insight, Tip, CTA)
- **Skip:** blueprint & self-critic loop untuk kecepatan
- **Bahasa:** Indonesia santai, pake "Kamu"

### TTSGenerator
- **Rate default:** +20% (lebih cepat, lebih energik)
- **Voice:** id-ID-GadisNeural (untuk FB, suara lebih ceria)

### RenderingEngine (Python)
- **Resolution:** 1080x1920 (9:16)
- **Text overlay:** Font scale 1.4x untuk vertical video
- **Pill background:** 70% opacity untuk keterbacaan

### PublishingEngine
- **Output:** facebook_report.json, fb_caption.txt, fb_hashtags.txt
- **Caption:** hook 2 baris → body → CTA share/tag
- **Hashtags:** 10-12 tag (#Reels #FYP #FacebookReels + niche)

### CreativeDirectorEngine
- **Color palette:** Lebih terang, kontras tinggi, jenuh
- **Palette khusus Reels:** electric orange, cyan, magenta, neon

### VideoComposer
- **Resolution default:** 1080x1920
- **Platform field:** otomatis di timeline.json

---

## Niche Prioritas (P0)

| Niche | Content Type | Hook Example | Target Durasi |
|-------|-------------|-------------|---------------|
| **Fakta Psikologi** | "Dibalik layar" mindset | "Kamu tahu nggak kenapa orang sukses selalu bangun jam 5?" | 30-45s |
| **Kutipan Motivasi** | Quotes + visual | "Berhenti bilang 'saya tidak bisa'" | 15-30s |
| **Kiat Finansial** | Tips uang | "Cara nabung 50% gaji tanpa ngerasa sakit" | 30-60s |
| **Parenting** | Tips orang tua | "Jangan bilang 'jangan nangis' ke anak kamu" | 30-45s |
| **Fakta Sains** | Wow fact | "Otak kamu sebenarnya bekerja paling optimal saat..." | 15-30s |

---

## Command Line Usage

```bash
# Quick Reels (30s)
npm run reels -- --topic "Kebiasaan Orang Sukses"

# Reels psikologi
npm run reels:psychology -- --topic "Overthinking"

# Reels finansial
npm run reels:finance -- --topic "Menabung"

# Reels 60 detik
npm run reels:60s -- --topic "Mindset Millionaire"

# Custom durasi & platform
npm run pipeline -- --topic "Your Topic" --platform facebook --duration 45
```
