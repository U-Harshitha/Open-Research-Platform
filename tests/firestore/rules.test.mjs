// Security-rule tests for firestore.rules, run against the local Firestore emulator.
//   cd tests/firestore && npm install && npm test      (needs Java for the emulator)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, addDoc, increment, deleteField } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-orn',
  firestore: { rules: readFileSync(process.argv[2] || fileURLToPath(new URL('../../firestore.rules', import.meta.url)), 'utf8'), host: '127.0.0.1', port: 8080 },
});
let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('✓', name); } catch (e) { fail++; console.log('✗', name, '—', e.message.split('\n')[0]); }
}
const as = (u) => (u ? env.authenticatedContext(u) : env.unauthenticatedContext()).firestore();

// Seed: public project P (owner o, editor e, commenter c, viewer v), private project Q (owner o), legacy L (collaborators o,x; no editors)
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, 'documents/P'), {
    title: 'Public', content: '<p>x</p>', createdBy: 'o', isPublic: true,
    collaborators: ['o', 'e', 'c', 'v'], editors: ['o', 'e'],
    roles: { o: 'owner', e: 'editor', c: 'commenter', v: 'viewer' }, members: { o: { name: 'O' }, e: { name: 'E' }, c: { name: 'C' }, v: { name: 'V' } },
  });
  await setDoc(doc(db, 'documents/Q'), { title: 'Private', createdBy: 'o', isPublic: false, collaborators: ['o'], editors: ['o'], roles: { o: 'owner' }, members: { o: { name: 'O' } } });
  await setDoc(doc(db, 'documents/L'), { title: 'Legacy', createdBy: 'o', isPublic: false, collaborators: ['o', 'x'] });
  await setDoc(doc(db, 'invites/tokV'), { projectId: 'Q', role: 'viewer', createdBy: 'o', revoked: false });
  await setDoc(doc(db, 'invites/tokE'), { projectId: 'Q', role: 'editor', createdBy: 'o', revoked: false });
  await setDoc(doc(db, 'invites/tokRevoked'), { projectId: 'Q', role: 'editor', createdBy: 'o', revoked: true });
  await setDoc(doc(db, 'threads/T1'), { projectId: 'P', title: 'Q?', body: '', authorId: 's', status: 'open', replyCount: 0 });
  await setDoc(doc(db, 'requests/P_s'), { projectId: 'P', fromId: 's', ownerId: 'o', status: 'pending', message: 'hi' });
});

// Reading
await t('anyone (signed out) can read a public project', () => assertSucceeds(getDoc(doc(as(), 'documents/P'))));
await t('signed-out cannot read a private project', () => assertFails(getDoc(doc(as(), 'documents/Q'))));
await t('stranger cannot read a private project', () => assertFails(getDoc(doc(as('s'), 'documents/Q'))));
await t('Explore query (isPublic == true) works signed out', () => assertSucceeds(getDocs(query(collection(as(), 'documents'), where('isPublic', '==', true)))));
await t('member query (collaborators array-contains me) works', () => assertSucceeds(getDocs(query(collection(as('c'), 'documents'), where('collaborators', 'array-contains', 'c')))));
await t('listing every project is refused', () => assertFails(getDocs(collection(as('s'), 'documents'))));

// Roles
await t('editor can edit content', () => assertSucceeds(updateDoc(doc(as('e'), 'documents/P'), { content: '<p>y</p>' })));
await t('editor cannot change roles', () => assertFails(updateDoc(doc(as('e'), 'documents/P'), { 'roles.c': 'editor' })));
await t('commenter cannot edit content', () => assertFails(updateDoc(doc(as('c'), 'documents/P'), { content: '<p>z</p>' })));
await t('viewer cannot edit content', () => assertFails(updateDoc(doc(as('v'), 'documents/P'), { content: '<p>z</p>' })));
await t('owner can change roles', () => assertSucceeds(updateDoc(doc(as('o'), 'documents/P'), { 'roles.v': 'viewer' })));
await t('owner cannot hand createdBy to someone else', () => assertFails(updateDoc(doc(as('o'), 'documents/P'), { createdBy: 'e' })));
await t('legacy project: any collaborator can still edit', () => assertSucceeds(updateDoc(doc(as('x'), 'documents/L'), { content: 'ok' })));
await t('commenter can comment', () => assertSucceeds(addDoc(collection(as('c'), 'comments'), { docId: 'P', userId: 'c', content: 'hi', resolved: false })));
await t('viewer cannot comment', () => assertFails(addDoc(collection(as('v'), 'comments'), { docId: 'P', userId: 'v', content: 'hi', resolved: false })));
await t('editor can delete? no — only owner deletes', () => assertFails(deleteDoc(doc(as('e'), 'documents/P'))));

// Invites
await t('editor can create an invite', () => assertSucceeds(setDoc(doc(as('e'), 'invites/newtok'), { projectId: 'P', role: 'commenter', createdBy: 'e', revoked: false })));
await t('commenter cannot create an invite', () => assertFails(setDoc(doc(as('c'), 'invites/tok2'), { projectId: 'P', role: 'viewer', createdBy: 'c', revoked: false })));
await t('invite cannot grant owner', () => assertFails(setDoc(doc(as('o'), 'invites/tok3'), { projectId: 'P', role: 'owner', createdBy: 'o', revoked: false })));
await t('stranger can read an invite by its token', () => assertSucceeds(getDoc(doc(as('s'), 'invites/tokV'))));
await t('stranger cannot list invites', () => assertFails(getDocs(query(collection(as('s'), 'invites'), where('projectId', '==', 'Q')))));
await t('owner can list invites for their project', () => assertSucceeds(getDocs(query(collection(as('o'), 'invites'), where('projectId', '==', 'Q')))));
const join = (u, tok, role, extra = {}) =>
  updateDoc(doc(as(u), 'documents/Q'), {
    collaborators: ['o', u], editors: role === 'editor' ? ['o', u] : ['o'],
    [`roles.${u}`]: role, [`members.${u}`]: { name: u.toUpperCase() }, joinToken: tok, ...extra,
  });
await t('join with a viewer invite (as viewer)', () => assertSucceeds(join('j1', 'tokV', 'viewer')));
await t('joined viewer can now read the private project', () => assertSucceeds(getDoc(doc(as('j1'), 'documents/Q'))));
await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'documents/Q'), { title: 'Private', createdBy: 'o', isPublic: false, collaborators: ['o'], editors: ['o'], roles: { o: 'owner' }, members: { o: { name: 'O' } } }));
await t('cannot upgrade yourself to editor with a viewer invite', () => assertFails(join('j2', 'tokV', 'editor')));
await t('cannot add someone else with an invite', () => assertFails(updateDoc(doc(as('j3'), 'documents/Q'), { collaborators: ['o', 'zz'], 'roles.zz': 'viewer', 'members.zz': { name: 'Z' }, joinToken: 'tokV' })));
await t('cannot sneak a content edit into a join', () => assertFails(join('j4', 'tokE', 'editor', { content: 'pwned' })));
await t('revoked invite is refused', () => assertFails(join('j5', 'tokRevoked', 'editor')));
await t('invite for another project is refused', () => assertFails(updateDoc(doc(as('j6'), 'documents/P'), { collaborators: ['o', 'e', 'c', 'v', 'j6'], 'roles.j6': 'viewer', 'members.j6': { name: 'J' }, joinToken: 'tokV' })));
await t('join with an editor invite (as editor)', () => assertSucceeds(join('j7', 'tokE', 'editor')));
await t('a member can leave', () => assertSucceeds(updateDoc(doc(as('j7'), 'documents/Q'), { collaborators: ['o'], editors: ['o'], 'roles.j7': deleteField(), 'members.j7': deleteField() })));
await t('the owner cannot leave their own project', () => assertFails(updateDoc(doc(as('o'), 'documents/Q'), { collaborators: [], editors: [], 'roles.o': deleteField(), 'members.o': deleteField() })));

// Threads
await t('stranger can open a thread on a public project', () => assertSucceeds(addDoc(collection(as('s'), 'threads'), { projectId: 'P', title: 'Why?', body: '', authorId: 's', status: 'open', replyCount: 0 })));
await t('stranger cannot open a thread on a private project', () => assertFails(addDoc(collection(as('s'), 'threads'), { projectId: 'Q', title: 'Why?', body: '', authorId: 's', status: 'open', replyCount: 0 })));
await t('signed-out visitors can read threads of a public project', () => assertSucceeds(getDoc(doc(as(), 'threads/T1'))));
await t('anyone signed in can reply', () => assertSucceeds(addDoc(collection(as('r'), 'threads/T1/replies'), { authorId: 'r', body: 'Because.' })));
await t('…and bump the reply count by exactly one', () => assertSucceeds(updateDoc(doc(as('r'), 'threads/T1'), { replyCount: increment(1), lastReplyAt: new Date() })));
await t('a stranger cannot resolve someone else’s thread', () => assertFails(updateDoc(doc(as('r'), 'threads/T1'), { status: 'resolved' })));
await t('an editor can resolve it', () => assertSucceeds(updateDoc(doc(as('e'), 'threads/T1'), { status: 'resolved' })));

// Reviews
await t('signed review with name', () => assertSucceeds(setDoc(doc(as('r'), 'reviews/P_r'), { projectId: 'P', authorId: 'r', authorName: 'R', signed: true, verdict: 'Accept', summary: 'Good', body: '' })));
await t('anonymous review must not carry a name', () => assertFails(setDoc(doc(as('a'), 'reviews/P_a'), { projectId: 'P', authorId: 'a', authorName: 'A', signed: false, verdict: 'Accept', summary: 'Good', body: '' })));
await t('anonymous review without a name', () => assertSucceeds(setDoc(doc(as('a'), 'reviews/P_a'), { projectId: 'P', authorId: 'a', authorName: null, signed: false, verdict: 'Accept', summary: 'Good', body: '' })));
await t('cannot write a review under someone else’s id', () => assertFails(setDoc(doc(as('a'), 'reviews/P_r'), { projectId: 'P', authorId: 'a', authorName: null, signed: false, verdict: 'x', summary: 'x', body: '' })));

// Join requests
await t('stranger can request to join a public project', () => assertSucceeds(setDoc(doc(as('n'), 'requests/P_n'), { projectId: 'P', fromId: 'n', ownerId: 'o', status: 'pending', message: 'I can help' })));
await t('request with the wrong owner is refused', () => assertFails(setDoc(doc(as('m'), 'requests/P_m'), { projectId: 'P', fromId: 'm', ownerId: 'm', status: 'pending', message: '' })));
await t('requester cannot accept their own request', () => assertFails(updateDoc(doc(as('s'), 'requests/P_s'), { status: 'accepted' })));
await t('owner can accept it', () => assertSucceeds(updateDoc(doc(as('o'), 'requests/P_s'), { status: 'accepted', decidedAt: new Date() })));
await t('owner sees requests addressed to them', () => assertSucceeds(getDocs(query(collection(as('o'), 'requests'), where('ownerId', '==', 'o')))));

// Versions
await t('editor can save a version', () => assertSucceeds(addDoc(collection(as('e'), 'versions'), { projectId: 'P', label: 'v1', note: '', content: 'x', createdBy: 'e' })));
await t('commenter cannot save a version', () => assertFails(addDoc(collection(as('c'), 'versions'), { projectId: 'P', label: 'v1', note: '', content: 'x', createdBy: 'c' })));
await t('signed-out can list versions of a public project', () => assertSucceeds(getDocs(query(collection(as(), 'versions'), where('projectId', '==', 'P')))));
await t('stranger cannot list versions of a private project', () => assertFails(getDocs(query(collection(as('s'), 'versions'), where('projectId', '==', 'Q')))));

// Chat & delete
await t('viewer (member) can read chat', () => assertSucceeds(getDocs(query(collection(as('v'), 'messages'), where('projectId', '==', 'P')))));
await t('stranger cannot read chat of a public project', () => assertFails(getDocs(query(collection(as('s'), 'messages'), where('projectId', '==', 'P')))));
await t('owner can delete the project', () => assertSucceeds(deleteDoc(doc(as('o'), 'documents/P'))));

console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup();
process.exit(fail ? 1 : 0);
