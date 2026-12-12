import { readFile } from 'node:fs/promises';
import { before, beforeEach, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection, getDocsFromServer, query, where, doc, setDoc, getDocFromServer, serverTimestamp, writeBatch, deleteDoc, setLogLevel, Timestamp,
} from 'firebase/firestore';
import { randomUUID } from 'node:crypto';

let env;
const client = uid => env.authenticatedContext(uid, {
  email: uid + '@example.org', email_verified: true, firebase: {sign_in_provider:'google.com'},
}).firestore();
const invitation = 'familyInvites/junior@example.org';
const invite = (parent = false) => ({
  familyId:'family', ownerUid:'owner', inviter:'owner@example.org', createdAt:serverTimestamp(),
  parent, id:randomUUID(),
});
const membership = { familyId:'family', active:true };
const role = 'families/family/reviewers/junior';

before(async () => {
  setLogLevel('silent');
  env = await initializeTestEnvironment({projectId:'demo-galo-spark',firestore:{
    rules:await readFile(new URL('../firestore.rules',import.meta.url),'utf8'),
  }});
});
after(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db,'families/family'), {ownerUid:'owner',kind:'spark-demo-v1'});
    for (const uid of ['owner','reviewer']) {
      await setDoc(doc(db,'memberships/'+uid), membership);
      await setDoc(doc(db,'families/family/reviewers/'+uid), {active:true});
    }
  });
});
function accept(db,parent = false) {
  const batch = writeBatch(db);
  batch.set(doc(db,'memberships/junior'), membership);
  if (parent) batch.set(doc(db,role), {active:true});
  batch.delete(doc(db, invitation));
  return batch.commit();
}
test('only owners can invite, only the named Google user can join and child grants cannot elevate', async () => {
  const owner = client('owner'), junior = client('junior'), other = client('reviewer');
  await assertSucceeds(getDocFromServer(doc(owner, 'families/family')));
  await assertFails(getDocFromServer(doc(other,'families/family')));
  await assertFails(setDoc(doc(other, invitation), {...invite(), ownerUid:'reviewer', inviter:'reviewer@example.org'}));
  await assertSucceeds(setDoc(doc(owner, invitation),invite()));
  await assertFails(getDocFromServer(doc(other,invitation)));
  await assertSucceeds(getDocFromServer(doc(junior,invitation)));
  await assertFails(accept(other));
  await assertFails(accept(junior,true));
  await assertFails(setDoc(doc(junior,'memberships/junior'),membership));
  await assertSucceeds(accept(junior));
  await assertFails(setDoc(doc(junior,role),{active:true}));
  await assertFails(accept(junior));
});
test('adult invitation must grant both membership and reviewer rights in one batch', async () => {
  const owner = client('owner'), junior = client('junior');
  await assertSucceeds(setDoc(doc(owner, invitation), invite(true)));
  await assertFails(accept(junior));
  await assertSucceeds(accept(junior,true));
  await assertSucceeds(getDocFromServer(doc(junior,role)));
});
test('cancelled, expired and revoked-owner invitations cannot be used', async () => {
  const owner = client('owner'), junior = client('junior');
  await setDoc(doc(owner,invitation),invite());
  await assertSucceeds(deleteDoc(doc(owner,invitation)));
  await assertFails(accept(junior));
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(),invitation), {...invite(), createdAt:Timestamp.fromMillis(0)});
  });
  await assertFails(accept(junior));
  await setDoc(doc(owner,invitation),invite());
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(),'memberships/owner'), {...membership,active:false});
  });
  await assertFails(accept(junior));
});

const roster = (db, id = 'family') => getDocsFromServer(query(collection(db, 'memberships'),
  where('familyId', '==', id), where('active', '==', true)));
const directory = 'families/family/memberDirectory/junior';

function join(db) {
  const batch = writeBatch(db);
  batch.set(doc(db,'memberships/junior'), membership);
  batch.set(doc(db,directory), {email:'junior@example.org'});
  batch.set(doc(db,role), {active:true});
  batch.delete(doc(db, invitation));
  return batch.commit();
}

function remove(db, uid, complete = true) {
  const batch = writeBatch(db);
  batch.set(doc(db,'memberships/'+uid), {...membership,active:false,removedAt:serverTimestamp()});
  if (complete) {
    batch.delete(doc(db,'families/family/reviewers/'+uid));
    batch.delete(doc(db,'families/family/memberDirectory/'+uid));
  }
  return batch.commit();
}

test('only an owner can list active family members and revoke access atomically', async () => {
  const owner = client('owner'), junior = client('junior'), reviewer = client('reviewer');
  await setDoc(doc(owner, invitation),invite(true));
  await assertSucceeds(join(junior));
  await assertSucceeds(roster(owner));
  await assertSucceeds(getDocFromServer(doc(owner,role)));
  await assertSucceeds(getDocFromServer(doc(owner,directory)));
  await assertFails(getDocFromServer(doc(reviewer,role)));
  await assertFails(roster(owner,'other'));
  await assertFails(roster(reviewer));
  await assertFails(getDocsFromServer(collection(owner,'memberships')));
  for (const path of ['reviewers','memberDirectory']) {
    await assertSucceeds(getDocsFromServer(collection(owner,'families/family/'+path)));
    await assertFails(getDocsFromServer(collection(junior,'families/family/'+path)));
  }
  await assertFails(remove(reviewer,'junior'));
  await assertFails(remove(owner,'owner',false));
  await assertFails(remove(owner,'junior',false));
  await assertFails(deleteDoc(doc(owner,role)));
  await setDoc(doc(owner, invitation),invite(true));
  await assertSucceeds(remove(owner,'junior'));
  await assertFails(getDocFromServer(doc(junior,role)));
  await assertFails(join(junior));
  await setDoc(doc(owner, invitation),invite(true));
  await assertSucceeds(join(junior));
});

test('profile belongs to the family and accepts only owner edits with the right revision', async () => {
  const owner = client('owner'), reviewer = client('reviewer'), junior = client('junior');
  const path = 'families/family/views/player';
  const profile = {name:'Ana', nickname:'Aninha', avatar:'⚽', revision:1};
  await assertFails(setDoc(doc(reviewer,path),profile));
  await assertFails(setDoc(doc(owner,path),{...profile,starBalance:999}));
  await assertFails(setDoc(doc(owner,path),{...profile,name:' '}));
  await assertFails(setDoc(doc(owner,path),{...profile,avatar:'unexpected'}));
  await assertSucceeds(setDoc(doc(owner,path),profile));
  await assertFails(setDoc(doc(owner,path),profile));
  await assertSucceeds(setDoc(doc(owner,path),{...profile,revision:2}));
  await assertFails(getDocFromServer(doc(junior,path)));
  await assertSucceeds(getDocFromServer(doc(reviewer,path)));
});


test('the owner can remove a child, and only the verified invited address can appear in the directory', async () => {
  const owner = client('owner'), junior = client('junior');
  await setDoc(doc(owner, invitation),invite());
  await accept(junior);
  await assertFails(setDoc(doc(junior,directory), {email:'owner@example.org'}));
  await assertSucceeds(setDoc(doc(junior,directory), {email:'junior@example.org'}));
  await assertSucceeds(getDocFromServer(doc(owner,role)));
  const batch = writeBatch(owner);
  batch.set(doc(owner,'memberships/junior'), {...membership,active:false,removedAt:serverTimestamp()});
  batch.delete(doc(owner,directory));
  await assertSucceeds(batch.commit());
  await assertFails(getDocFromServer(doc(junior,'families/family/views/player')));
});
