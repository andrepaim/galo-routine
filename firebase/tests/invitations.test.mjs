import { readFile } from 'node:fs/promises';
import { before, beforeEach, after, test } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  doc, setDoc, getDocFromServer, serverTimestamp, writeBatch, deleteDoc, setLogLevel, Timestamp,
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
