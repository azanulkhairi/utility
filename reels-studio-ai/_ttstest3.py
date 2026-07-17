import edge_tts, asyncio
async def main():
    ssml='<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="id">Halo <emphasis level="strong">dunia</emphasis> <break time="500ms/> sampai jumpa</speak>'
    await edge_tts.Communicate(ssml, 'id-ID-ArdiNeural').save('test_ssml2.mp3')
    print('DONE')
asyncio.run(main())
