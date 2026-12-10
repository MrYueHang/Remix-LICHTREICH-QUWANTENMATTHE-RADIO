import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeJamRelease, masterHash } from '../src/utils/jamRelease.ts';
test('stable work id and valid stored ZIP entries', async () => {
  const audio = new Blob(['test audio bytes'], {type:'audio/wav'});
  const take = {blob:audio,filename:'jam.wav',durationSec:5,
    context:{channelId:'test',bpm:124,capturedAt:'2026-12-10T00:00:00Z',input:'deck'}};
  const a = await makeJamRelease(take), b = await makeJamRelease(take);
  const sha = createHash('sha256').update('test audio bytes').digest('hex');
  assert.equal(await masterHash(audio),sha);
  assert.equal(a.trackId,'jam-'+sha); assert.equal(a.trackId,b.trackId);
  const buf = Buffer.from(await a.blob.arrayBuffer());
  let offset=0; const entries={};
  while(buf.readUInt32LE(offset)===0x04034b50){
    const size=buf.readUInt32LE(offset+18), n=buf.readUInt16LE(offset+26);
    const start=offset+30+n+buf.readUInt16LE(offset+28);
    entries[buf.subarray(offset+30,offset+30+n).toString()]=buf.subarray(start,start+size);
    offset=start+size;
  }
  assert.equal(entries['master.wav'].toString(),'test audio bytes');
  const meta=JSON.parse(entries['release.json']);
  assert.equal(meta.master_sha256,sha); assert.equal(meta.visibility,'private');
  assert.equal(meta.release_status,'draft');
  assert.equal(buf.readUInt32LE(offset),0x02014b50);
  assert.equal(buf.readUInt32LE(buf.length-22),0x06054b50);
  await assert.rejects(makeJamRelease({...take,blob:new Blob([])}));
});
