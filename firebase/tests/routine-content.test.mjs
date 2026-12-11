import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { refreshClubNews } from '../publish-routine-content.mjs';

const projectId = 'demo-galo-spark';
const claims = { email_verified: true, firebase: { sign_in_provider: 'google.com' } };
const request = () => ({ status: 'pending', requestedAt: serverTimestamp(), requestedBy: 'child',
  requestId: '176da2b8-0934-4ccb-b587-c95806650633' });
let app, db, env;
before(async () => {
  assert.ok(process.env.FIRESTORE_EMULATOR_HOST);
  env = await initializeTestEnvironment({projectId, firestore: {rules: await readFile(new URL('../firestore.rules',import.meta.url),'utf8')}});
  await env.clearFirestore();
  app = initializeApp({projectId});
  db = getFirestore(app);
  await Promise.all([
    db.doc('memberships/child').set({ active: true, familyId: 'A' }),
    db.doc('memberships/other').set({ active: true, familyId: 'B' }),
    db.doc('families/A/views/today').set({childName:'Galo',starBalance:12,tasks:[]}),
    db.doc('families/A/rewardOffers/filme').set({starCost:10}),
    db.doc('families/A/rewardOffers/viagem').set({starCost:50}),
    db.doc('families/A/views/rewards').set({items:[{id:'filme',name:'Filme',starCost:10,emoji:'🎬',description:''}]}),
  ]);
});
after(async () => {await env?.cleanup();if(app) await deleteApp(app);});

test('published club headlines survive an empty refresh and have publisher, date and safe link', async () => {
  const article = {id:'story',source:'Clube Atlético Mineiro',title:'Uma notícia',summary:'',publishedAt:'2026-12-10T12:00:00Z',url:'https://atletico.com.br/noticia/'};
  await refreshClubNews(db, async()=>[article,{...article,id:'bad',url:'http://example.test/'}]);
  const ref=db.doc('clubFeed/current');
  const before=await ref.get();
  assert.equal(before.get('items').length,1);
  assert.equal(before.get('items')[0].id,'story');
  await refreshClubNews(db,async()=>[]);
  assert.ok((await ref.get()).updateTime.isEqual(before.updateTime));
  const member=env.authenticatedContext('child',claims).firestore();
  const outsider=env.unauthenticatedContext().firestore();
  await assertSucceeds(getDocFromServer(doc(member,'clubFeed/current')));
  await assertFails(getDocFromServer(doc(outsider,'clubFeed/current')));
});

test('a member can request a published affordable family reward once without spending stars', async () => {
  const child=env.authenticatedContext('child',claims).firestore();
  const other=env.authenticatedContext('other',claims).firestore();
  const path='families/A/rewardRequests/filme';
  await assertSucceeds(getDocFromServer(doc(child,'families/A/views/rewards')));
  await assertFails(getDocFromServer(doc(other,'families/A/views/rewards')));
  await assertFails(setDoc(doc(other,path),{...request(),requestedBy:'other'}));
  await assertFails(setDoc(doc(child,'families/A/rewardRequests/unknown'),request()));
  await assertFails(setDoc(doc(child,'families/A/rewardRequests/viagem'),request()));
  await assertFails(setDoc(doc(child,path),{...request(),requestedBy:'other'}));
  await assertSucceeds(setDoc(doc(child,path),request()));
  await assertFails(setDoc(doc(child,path),request()));
  assert.equal((await db.doc('families/A/views/today').get()).get('starBalance'),12);
});
