import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
} from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  setDoc,
  getDocFromServer,
  doc,
  deleteDoc,
  collection,
  getDocsFromServer,
  writeBatch,
  runTransaction,
  terminate,
} from "firebase/firestore";
import { blank } from "../src/model.ts";
import { freshWorkspaceCopies, stageFreshWorkspaceCopies } from "../src/workspaceBackup.ts";
test("Auth, reset, verification, private records and isolation", async (t) => {
  const app = initializeApp({
    projectId: "demo-alpha",
    apiKey: "demo-alpha-key",
  });
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  t.after(async () => {
    await terminate(db);
    await deleteApp(app);
  });
  const email = crypto.randomUUID() + "@example.test",
    password = crypto.randomUUID();
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await sendEmailVerification(user);
  const items = collection(db, "users", user.uid, "items");
  const batch = writeBatch(db);
  const records = Array.from({ length: 6 }, (_, i) => ({
    ...blank(i),
    title: "Test " + i,
  }));
  for (const x of records) batch.set(doc(items, x.id), x);
  await batch.commit();
  const ref = doc(items, records[0].id);
  assert.equal((await getDocsFromServer(items)).size, 6);
  // New Phase 6 restore flow: create fresh copy in an owner-only transaction.
  const proposed = [{...records[0], title:"Restored private record"}];
  const copies = freshWorkspaceCopies(proposed,records);
  const restore = sameOwner => runTransaction(db, tx => stageFreshWorkspaceCopies(copies,
    sameOwner, async id => (await tx.get(doc(items,id))).exists(),
    item => tx.set(doc(items,item.id),item)));
  await restore(()=>auth.currentUser?.uid===user.uid);
  assert.equal((await getDocsFromServer(items)).size,7);
  const restored=doc(items,copies[0].id);
  assert.equal((await getDocFromServer(restored)).data().title,"Restored private record");
  assert.equal((await getDocFromServer(ref)).data().title,records[0].title);
  await assert.rejects(restore(()=>auth.currentUser?.uid===user.uid),/already in use/);
  assert.equal((await getDocFromServer(restored)).data().title,"Restored private record");

  await assert.rejects(setDoc(ref, { ...records[0], extra: true }), {
    code: "permission-denied",
  });
  await assert.rejects(setDoc(ref, { ...records[0], area: 6 }), {
    code: "permission-denied",
  });
  const chat = doc(db, "users", user.uid, "chatTurns", "turn-1");
  const turn = { id: "turn-1", q: "Hello", a: "Hi", createdAt: Date.now() };
  await setDoc(chat, turn);
  assert.deepEqual((await getDocFromServer(chat)).data(), turn);
  await assert.rejects(setDoc(doc(db, "users", user.uid, "chatTurns", "bad"), {...turn, id: "wrong"}), {code: "permission-denied"});
  await assert.rejects(setDoc(doc(db, "users", user.uid, "chatTurns", "bad"), {...turn, id: "bad", q: "x".repeat(3201)}), {code: "permission-denied"});
  await assert.rejects(setDoc(chat, {...turn, a: "mutated"}), {code: "permission-denied"});
  const memory = doc(db, "users", user.uid, "memory", "fact-1");
  const fact = {id:"fact-1",name:"Language",value:"Synthetic private preference",source:"owner",createdAt:Date.now(),updatedAt:Date.now()};
  await setDoc(memory,fact);
  assert.deepEqual((await getDocFromServer(memory)).data(),fact);
  await setDoc(memory,{...fact,value:"Python",updatedAt:fact.updatedAt+1});
  await assert.rejects(setDoc(memory,{...fact,source:"model"}),{code:"permission-denied"});
  await assert.rejects(setDoc(memory,{...fact,createdAt:fact.createdAt-1}),{code:"permission-denied"});
  await assert.rejects(setDoc(memory,{...fact,value:"x".repeat(601)}),{code:"permission-denied"});
  await signOut(auth);
  await assert.rejects(getDocFromServer(chat), {code: "permission-denied"});
  await assert.rejects(getDocFromServer(memory), {code:"permission-denied"});
  await assert.rejects(getDocFromServer(ref), { code: "permission-denied" });
  await sendPasswordResetEmail(auth, email);
  await createUserWithEmailAndPassword(
    auth,
    crypto.randomUUID() + "@example.test",
    password,
  );
  await assert.rejects(getDocFromServer(ref), { code: "permission-denied" });
  await assert.rejects(getDocsFromServer(items), { code: "permission-denied" });
  // Server rules remain authoritative even if client-side owner check is bypassed in this test.
  await assert.rejects(restore(()=>true), {code:"permission-denied"});

  await assert.rejects(getDocFromServer(chat), {code: "permission-denied"});
  await assert.rejects(getDocFromServer(memory), {code:"permission-denied"});
  await assert.rejects(getDocsFromServer(collection(db, "users", user.uid, "chatTurns")), {code: "permission-denied"});
  await assert.rejects(deleteDoc(chat), {code: "permission-denied"});
  await assert.rejects(deleteDoc(memory), {code:"permission-denied"});
  await assert.rejects(setDoc(memory,fact), {code:"permission-denied"});
  await assert.rejects(setDoc(doc(db, "users", user.uid, "chatTurns", "turn-2"), {...turn, id: "turn-2"}), {code: "permission-denied"});
  await assert.rejects(deleteDoc(ref), { code: "permission-denied" });
  await assert.rejects(setDoc(ref, records[0]), { code: "permission-denied" });
  await signOut(auth);
  await signInWithEmailAndPassword(auth, email, password);
  await setDoc(ref, { ...records[0], title: "Updated" });
  assert.equal((await getDocFromServer(ref)).data().title, "Updated");
  assert.equal((await getDocFromServer(memory)).data().value,"Python");
  await deleteDoc(memory);
  assert.equal((await getDocFromServer(memory)).exists(),false);
  await deleteDoc(chat);
  assert.equal((await getDocFromServer(chat)).exists(), false);
  await deleteDoc(ref);
  assert.equal((await getDocFromServer(ref)).exists(), false);
});
