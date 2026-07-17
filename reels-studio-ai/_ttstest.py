import edge_tts, asyncio
asyncio.run(edge_tts.Communicate('halo dunia','id-ID-ArdiNeural').save('test_tts.mp3'))
print('DONE')
