import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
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

test('reading history is bounded and private to the family, and only stores server time', async () => {
  const child = env.authenticatedContext('child', claims).firestore();
  const other = env.authenticatedContext('other', claims).firestore();
  const path = 'families/A/newsHistory/story';
  const history = collection(child, 'families/A/newsHistory');
  await assertSucceeds(setDoc(doc(child,path), {seenAt:serverTimestamp()}));
  await assertSucceeds(setDoc(doc(child,path), {seenAt:serverTimestamp()}));
  await assertFails(setDoc(doc(child,path), {seenAt:new Date(0)}));
  await assertFails(setDoc(doc(child,path), {seenAt:serverTimestamp(), note:'private'}));
  await assertFails(setDoc(doc(other,path), {seenAt:serverTimestamp()}));
  await assertFails(getDocFromServer(doc(other,path)));
  await assertFails(getDocsFromServer(history));
  await assertFails(getDocsFromServer(query(history,limit(61))));
  await assertSucceeds(getDocsFromServer(query(history, orderBy('seenAt','desc'), limit(60))));
  await assertFails(deleteDoc(doc(child,path)));
});

test('the scheduled publisher can only replace the club edition, never read or write family records', async () => {
  const custom = {firebase:{sign_in_provider:'custom'}, publishNews:true};
  const publisher = env.authenticatedContext('galo-club-feed', custom).firestore();
  const wrong = env.authenticatedContext('other', custom).firestore();
  const child = env.authenticatedContext('child', claims).firestore();
  const edition = {items:[{id:'story', title:'Galo'}], updatedAt:serverTimestamp()};
  const feed = doc(publisher,'clubFeed/current');
  await assertSucceeds(getDocFromServer(feed));
  await assertSucceeds(setDoc(feed,edition));
  await assertSucceeds(setDoc(feed,{...edition,matches:[{opponent:"Outro"}]}));
  await assertFails(setDoc(feed,{...edition,matches:Array(13).fill({opponent:"Outro"})}));
  await assertFails(setDoc(feed,{...edition,items:[]}));
  await assertFails(setDoc(feed,{...edition,items:Array(31).fill({id:'story'})}));
  await assertFails(setDoc(feed,{...edition,extra:1}));
  await assertFails(setDoc(doc(wrong,'clubFeed/current'),edition));
  await assertFails(setDoc(doc(child,'clubFeed/current'),edition));
  await assertFails(getDocFromServer(doc(publisher,'families/A/views/today')));
  await assertFails(setDoc(doc(publisher,'families/A/newsHistory/story'),{seenAt:serverTimestamp()}));
  await assertFails(deleteDoc(feed));
});

test('match rewards close to new requests after their São Paulo calendar day', async () => {
  const child = env.authenticatedContext('child', claims).firestore();
  const offer = {name:'Noite do Galo', emoji:'📺', description:'', starCost:5};
  const record = { ...offer, revision:1, archived:false, stock:1 };
  const ref = db.doc('families/A/rewardCatalog/match');
  const order = doc(child,'families/A/rewardRequests/match');
  await ref.set({...record, matchDay:'2020-01-01'});
  await assertFails(setDoc(order, {...request(),offer}));
  await ref.set({...record, matchDay:'2099-01-01'});
  await assertSucceeds(setDoc(order, {...request(),offer}));
});
