import asyncio
from pathlib import Path
from pronunciation import normalize, VOICE, RATE, VOLUME
import edge_tts

text = """Kamu pernah dengar bahwa 1% perubahan bisa mengubah hidup? Tapi bagaimana cara mengubah kebiasaan yang lama? Jawabannya ada dalam buku ini dan ini adalah versi ringkasan yang membuatmu langsung paham.

Bab 1: The Power of Habit Loop. Kebiasaan bukan sekadar membiasakan diri. Ia adalah lingkaran kecil yang terus berulang: kamu merasakan sesuatu cue, melakukan tindakan routine, lalu mendapat imbalan reward. Ini seperti mekanisme vending machine: saat kamu melihatnya cue, kamu mengambilnya routine, lalu merasa senang reward.

Contoh nyata: James Clear pernah bilang bahwa untuk membangun kebiasaan baru, kamu tidak perlu mengubah hidupmu secara drastis. Cukup mulai dari hal yang sangat kecil. Misalnya, daripada target membaca 1 buku per minggu, cukup baca 1 halaman per hari. Kedengarannya sepele, tapi ini adalah prinsip yang sangat powerful. Karena yang penting bukan hasilnya, tapi konsistensi.

Growth mindset adalah kunci. Fokus pada proses bukan hasil. Disiplin adalah jembatan antara tujuan dan pencapaian. Leadership bukan tentang jabatan, tapi tentang pengaruh."""


async def main():
    norm_text = normalize(text)
    print("=== NORMALIZED ===")
    print(norm_text)
    print("=== === ===")

    output = Path("test_sample_final.mp3")
    communicate = edge_tts.Communicate(norm_text, VOICE, rate=RATE, volume=VOLUME)
    await communicate.save(str(output))
    print(f"Saved: {output} ({output.stat().st_size / 1024:.1f} KB)")

asyncio.run(main())
