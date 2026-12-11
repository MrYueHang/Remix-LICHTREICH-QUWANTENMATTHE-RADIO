import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLocalCommand} from '../src/utils/localCommand.ts';
test('explicit local intents and valid ranges',()=>{
 assert.deepEqual(parseLocalCommand(' Crossfader 35% '),{kind:'crossfader',value:.35});
 assert.deepEqual(parseLocalCommand('Deck A 128 BPM'),{kind:'bpm',deck:'A',value:128});
 assert.deepEqual(parseLocalCommand('A nach B in 8 Takten bass-swap'),{kind:'transition',deck:'A',bars:8,style:'bass-swap'});
 assert.deepEqual(parseLocalCommand('Aufnahme stoppen'),{kind:'record',active:false});
 assert.deepEqual(parseLocalCommand('Social Entwurf'),{kind:'social'});
});
test('reject unknown, out-of-range, multi-action and publishing requests',()=>{
 for(const s of ['Crossfader 101%','Deck B 999 BPM','A nach A in 8 Takten','A nach B in 16 Takten','Social veröffentlichen','Aufnahme starten und poste es','eval(1)','x'.repeat(181)]) assert.equal(parseLocalCommand(s),null,s);
});
