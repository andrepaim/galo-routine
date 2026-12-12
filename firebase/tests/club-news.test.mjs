import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeClubNews } from '../club-news.mjs';
import { publishHeadlines } from '../refresh-club-news.mjs';

const story = {
  id: 'new', title: 'Vitória do Galo', source: 'Clube', summary: '',
  publishedAt: '2025-10-01T13:00:00.000Z', url: 'https://atletico.com.br/noticia/',
};

test('the feed retains valid stories, coalesces duplicates and rejects invalid editions', () => {
  const old = {...story, id:'old', title:'Treino', publishedAt:'2025-09-30T14:30:00.000Z'};
  const later = {...story, id:'future', publishedAt:'2099-08-11T21:10:00Z'};
  assert.equal(mergeClubNews([later, {...story, url:'http://example.org/'}], [old]), null);
  assert.deepEqual(mergeClubNews([story, {...story, id:'other', title:'vitória do  galo'}], [old, story]), [story,old]);
  const items = Array.from({length:50}, (_,i)=>({...story, id:String(i), title:'Título '+i}));
  assert.equal(mergeClubNews(items, []).length, 30);
});

test('overlapping publishers re-read after a failed precondition, then skip an identical update', async t => {
  const calls = [];
  const encoded = {mapValue:{fields:Object.fromEntries(Object.entries(story).map(([k,v])=>[k,{stringValue:v}]))}};
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url);
    if (url.endsWith(':commit')) {
      const write = JSON.parse(options.body).writes[0];
      assert.deepEqual(write.currentDocument, {updateTime:'v1'});
      assert.equal(write.updateTransforms[0].setToServerValue,'REQUEST_TIME');
      assert.deepEqual(write.update.fields.items.arrayValue.values, [encoded]);
      return Response.json({error:{status:'FAILED_PRECONDITION'}}, {status:400});
    }
    const values = calls.length === 1 ? [] : [encoded];
    return Response.json({fields:{items:{arrayValue:{values}}}, updateTime:'v1'});
  });
  assert.match(await publishHeadlines('test',[story]), /up to date/);
  assert.equal(calls.length, 3);
});
