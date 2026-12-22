import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
export async function connect() {
  const emulated =
    import.meta.env.DEV &&
    (import.meta.env.MODE === "emulators" ||
      import.meta.env.VITE_EMULATORS === "true");
  const config = emulated
    ? {
        apiKey: "demo-alpha-key",
        projectId: "demo-alpha",
        authDomain: "localhost",
      }
    : import.meta.env.VITE_FIREBASE_CONFIG
      ? JSON.parse(import.meta.env.VITE_FIREBASE_CONFIG)
      : await fetch("/__/firebase/init.json", {
          signal: AbortSignal.timeout(8000),
        }).then((r) => r.json());
  if (!config.projectId || !config.apiKey)
    throw Error("Missing Firebase configuration");
  const app = initializeApp(config),
    auth = getAuth(app),
    db = getFirestore(app);
  if (emulated) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", {
      disableWarnings: true,
    });
    connectFirestoreEmulator(db, "127.0.0.1", 8080);
  }
  return { auth, db };
}
export type Backend = Awaited<ReturnType<typeof connect>>;
