// Collaboration data layer: roles, invites, threads, reviews, join requests,
// versions, follows and the public index. Mirrors firestore.rules.
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, increment,
  limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from '../services/firebase.js';
import { deleteLocalProject, isLocalId, memberCard, toMillis, updateProject } from './projects.js';

export const ROLES = {
  owner: { label: 'Owner', blurb: 'Manages people and settings' },
  editor: { label: 'Editor', blurb: 'Writes and edits' },
  commenter: { label: 'Commenter', blurb: 'Reads and comments' },
  viewer: { label: 'Viewer', blurb: 'Reads only' },
};

const synced = (user) => !!db && !!user && !user.isDemo;
export const canSync = (user, project) => synced(user) && project && !isLocalId(project.id);

// ------------------------------------------------------------------ roles

export function roleOf(project, uid) {
  if (!project || !uid) return null;
  if (project.createdBy === uid) return 'owner';
  if (project.roles?.[uid]) return project.roles[uid];
  if (isLocalId(project.id)) return 'owner';
  if (project.editors) return project.editors.includes(uid) ? 'editor' : project.collaborators?.includes(uid) ? 'viewer' : null;
  return project.collaborators?.includes(uid) ? 'editor' : null; // older projects
}
export const canEdit = (p, uid) => ['owner', 'editor'].includes(roleOf(p, uid));
export const canComment = (p, uid) => ['owner', 'editor', 'commenter'].includes(roleOf(p, uid));

// Older projects have no editors/roles/members yet. The owner fills them in.
export async function ensureRoleFields(user, project) {
  if (!canSync(user, project) || project.createdBy !== user.uid || (project.editors && project.roles && project.members)) return;
  const collaborators = project.collaborators || [user.uid];
  await updateProject(user, project.id, {
    editors: project.editors || collaborators,
    roles: project.roles || Object.fromEntries(collaborators.map((u) => [u, u === user.uid ? 'owner' : 'editor'])),
    members: project.members || { [user.uid]: memberCard(user, 'owner') },
  });
}

export async function setMemberRole(user, project, uid, role) {
  await updateDoc(doc(db, 'documents', project.id), {
    [`roles.${uid}`]: role,
    [`members.${uid}.role`]: role,
    editors: role === 'editor' ? arrayUnion(uid) : arrayRemove(uid),
    updatedAt: serverTimestamp(),
  });
}

export async function removeMember(user, project, uid) {
  await updateDoc(doc(db, 'documents', project.id), {
    collaborators: arrayRemove(uid),
    editors: arrayRemove(uid),
    [`roles.${uid}`]: deleteField(),
    [`members.${uid}`]: deleteField(),
  });
}

export async function leaveProject(user, project) {
  await updateDoc(doc(db, 'documents', project.id), {
    collaborators: arrayRemove(user.uid),
    editors: arrayRemove(user.uid),
    [`roles.${user.uid}`]: deleteField(),
    [`members.${user.uid}`]: deleteField(),
  });
}

// ---------------------------------------------------------------- invites

function newToken() {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export const inviteUrl = (token) => `${window.location.origin}${import.meta.env.BASE_URL}join/${token}`;

export async function createInvite(user, project, role) {
  const token = newToken();
  await setDoc(doc(db, 'invites', token), {
    projectId: project.id,
    projectTitle: project.title || 'Untitled',
    projectMode: project.mode || 'research',
    role,
    createdBy: user.uid,
    inviterName: memberCard(user).name,
    revoked: false,
    createdAt: serverTimestamp(),
  });
  return token;
}

export function subscribeInvites(projectId, cb) {
  return onSnapshot(
    query(collection(db, 'invites'), where('projectId', '==', projectId)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((i) => !i.revoked)),
    () => cb([])
  );
}

export const revokeInvite = (token) => updateDoc(doc(db, 'invites', token), { revoked: true });

export async function getInvite(token) {
  const snap = await getDoc(doc(db, 'invites', token));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function joinWithInvite(user, invite) {
  await updateDoc(doc(db, 'documents', invite.projectId), {
    collaborators: arrayUnion(user.uid),
    ...(invite.role === 'editor' ? { editors: arrayUnion(user.uid) } : {}),
    [`roles.${user.uid}`]: invite.role,
    [`members.${user.uid}`]: memberCard(user, invite.role),
    joinToken: invite.id,
  });
}

// --------------------------------------------------- delete / archive

export async function deleteProject(user, project) {
  if (isLocalId(project.id) || !synced(user)) return deleteLocalProject(project.id);
  await deleteDoc(doc(db, 'documents', project.id));
}

export const setArchived = (user, project, archived) => updateProject(user, project.id, { archived });

// ------------------------------------------------------- public index

export function subscribePublicProjects(cb) {
  if (!db) return cb([]) || (() => {});
  return onSnapshot(
    query(collection(db, 'documents'), where('isPublic', '==', true), orderBy('updatedAt', 'desc'), limit(60)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => !p.archived)),
    (err) => {
      console.warn('public index unavailable', err);
      cb([]);
    }
  );
}

export function subscribeProject(id, cb) {
  return onSnapshot(
    doc(db, 'documents', id),
    (snap) => cb(snap.exists() ? { id: snap.id, ...snap.data() } : null),
    () => cb(null)
  );
}

// ------------------------------------------------------------- threads

export function subscribeThreads(projectId, cb) {
  return onSnapshot(
    query(collection(db, 'threads'), where('projectId', '==', projectId), orderBy('createdAt', 'desc'), limit(100)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))),
    () => cb([])
  );
}

export const createThread = (user, projectId, title, body) =>
  addDoc(collection(db, 'threads'), {
    projectId,
    title: title.trim().slice(0, 200),
    body: body.trim().slice(0, 5000),
    authorId: user.uid,
    authorName: memberCard(user).name,
    status: 'open',
    replyCount: 0,
    createdAt: serverTimestamp(),
  });

export function subscribeReplies(threadId, cb) {
  return onSnapshot(
    query(collection(db, 'threads', threadId, 'replies'), orderBy('createdAt', 'asc')),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))),
    () => cb([])
  );
}

export async function addReply(user, threadId, body) {
  const batch = writeBatch(db);
  batch.set(doc(collection(db, 'threads', threadId, 'replies')), {
    authorId: user.uid,
    authorName: memberCard(user).name,
    body: body.trim().slice(0, 5000),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'threads', threadId), { replyCount: increment(1), lastReplyAt: serverTimestamp() });
  await batch.commit();
}

export const setThreadStatus = (threadId, status) => updateDoc(doc(db, 'threads', threadId), { status, updatedAt: serverTimestamp() });

// ------------------------------------------------------------- reviews

export function subscribeReviews(projectId, cb) {
  return onSnapshot(
    query(collection(db, 'reviews'), where('projectId', '==', projectId), orderBy('createdAt', 'desc')),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))),
    () => cb([])
  );
}

export const saveReview = (user, projectId, { signed, verdict, summary, body }) =>
  setDoc(doc(db, 'reviews', `${projectId}_${user.uid}`), {
    projectId,
    authorId: user.uid,
    authorName: signed ? memberCard(user).name : null,
    signed: !!signed,
    verdict,
    summary: summary.trim().slice(0, 600),
    body: (body || '').trim().slice(0, 10000),
    createdAt: serverTimestamp(),
  });

// ---------------------------------------------------- requests to join

export const requestToJoin = (user, project, role, message) =>
  setDoc(doc(db, 'requests', `${project.id}_${user.uid}`), {
    projectId: project.id,
    projectTitle: project.title || 'Untitled',
    ownerId: project.createdBy,
    fromId: user.uid,
    fromName: memberCard(user).name,
    fromPhoto: user.photoURL || null,
    role: role || '',
    message: (message || '').trim().slice(0, 2000),
    status: 'pending',
    createdAt: serverTimestamp(),
  });

export function subscribeRequestsToMe(uid, cb) {
  return onSnapshot(
    query(collection(db, 'requests'), where('ownerId', '==', uid), orderBy('createdAt', 'desc'), limit(50)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))),
    () => cb([])
  );
}

export async function acceptRequest(user, req, role = 'commenter') {
  await updateDoc(doc(db, 'documents', req.projectId), {
    collaborators: arrayUnion(req.fromId),
    ...(role === 'editor' ? { editors: arrayUnion(req.fromId) } : {}),
    [`roles.${req.fromId}`]: role,
    [`members.${req.fromId}`]: { name: req.fromName, photo: req.fromPhoto || null, role },
  });
  await updateDoc(doc(db, 'requests', req.id), { status: 'accepted', decidedAt: serverTimestamp() });
}

export const declineRequest = (req) => updateDoc(doc(db, 'requests', req.id), { status: 'declined', decidedAt: serverTimestamp() });

// ------------------------------------------------------------- versions
// Synced projects keep versions in Firestore; local ones in this browser.

const localVersionsKey = (pid) => `orn:versions:${pid}`;
const readLocalVersions = (pid) => {
  try {
    return JSON.parse(localStorage.getItem(localVersionsKey(pid)) || '[]');
  } catch {
    return [];
  }
};

export function subscribeVersions(user, project, cb) {
  if (!canSync(user, project)) {
    const emit = () => cb(readLocalVersions(project.id));
    const on = (e) => e.detail === project.id && emit();
    window.addEventListener('orn:versions', on);
    emit();
    return () => window.removeEventListener('orn:versions', on);
  }
  return onSnapshot(
    query(collection(db, 'versions'), where('projectId', '==', project.id), orderBy('createdAt', 'desc'), limit(50)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))),
    () => cb([])
  );
}

export function subscribePublicVersions(projectId, cb) {
  return onSnapshot(
    query(collection(db, 'versions'), where('projectId', '==', projectId), orderBy('createdAt', 'desc'), limit(50)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))),
    () => cb([])
  );
}

export async function saveVersion(user, project, { label, note, content, title, words }) {
  const v = {
    projectId: project.id,
    label: label.trim().slice(0, 40),
    note: (note || '').trim().slice(0, 500),
    title: title || project.title || '',
    content,
    words: words || 0,
    createdBy: user.uid,
    createdByName: memberCard(user).name,
  };
  if (!canSync(user, project)) {
    const list = [{ ...v, id: `v-${Date.now()}`, createdAt: Date.now() }, ...readLocalVersions(project.id)].slice(0, 50);
    try {
      localStorage.setItem(localVersionsKey(project.id), JSON.stringify(list));
    } catch {
      throw new Error('This browser is out of storage for versions.');
    }
    window.dispatchEvent(new CustomEvent('orn:versions', { detail: project.id }));
  } else {
    await addDoc(collection(db, 'versions'), { ...v, createdAt: serverTimestamp() });
  }
  await updateProject(user, project.id, { versionLabel: v.label });
}

// --------------------------------------------------------------- follows

const localFollowKey = (uid) => `orn:follows:${uid || 'anon'}`;

export function readFollows(user) {
  try {
    return JSON.parse(localStorage.getItem(localFollowKey(user?.uid)) || '[]');
  } catch {
    return [];
  }
}

export async function loadFollows(user) {
  const local = readFollows(user);
  if (!synced(user)) return local;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    const remote = snap.exists() ? snap.data().following || [] : [];
    return [...new Set([...remote, ...local])];
  } catch {
    return local;
  }
}

export async function setFollow(user, projectId, on) {
  const next = on ? [...new Set([projectId, ...readFollows(user)])] : readFollows(user).filter((id) => id !== projectId);
  try {
    localStorage.setItem(localFollowKey(user?.uid), JSON.stringify(next));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('orn:follows'));
  // Only real (Firestore) projects sync; sample slugs stay in this browser.
  if (synced(user) && /^[A-Za-z0-9]{15,}$/.test(projectId)) {
    await setDoc(doc(db, 'users', user.uid), { following: on ? arrayUnion(projectId) : arrayRemove(projectId) }, { merge: true });
  }
  return next;
}
