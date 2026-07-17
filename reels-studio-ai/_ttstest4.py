import edge_tts, asyncio, os

ssml = open('_test_ssml.xml', encoding='utf-8').read()

async def go(s, name):
    try:
        await edge_tts.Communicate(s, 'id-ID-ArdiNeural').save(name)
        print(name, 'OK', os.path.getsize(name))
    except Exception as e:
        print(name, 'FAIL', str(e)[:150])

async def main():
    await go(ssml, 't_withxml.mp3')
    noxml = ssml.replace('<?xml version="1.0" encoding="UTF-8"?>\n', '')
    await go(noxml, 't_noxml.mp3')

asyncio.run(main())
