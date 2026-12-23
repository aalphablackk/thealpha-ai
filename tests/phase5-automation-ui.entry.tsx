import { createRoot } from "react-dom/client";
import type { User } from "firebase/auth";
import AutomationPanel from "../src/automation/AutomationPanel";

// A synthetic signed-in user; the DOM smoke routes all requests to test SQLite.
const user = { uid: "test-owner", getIdToken: async () => "synthetic-id-token" } as User;
createRoot(document.getElementById("root")!).render(<AutomationPanel user={user} />);
