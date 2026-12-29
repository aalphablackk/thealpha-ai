// Vercel's Web-standard Node.js function interface. All credentials are runtime
// environment variables; they are not imported by the Vite browser bundle.
import {vercelGateway} from "../server/vercelGateway.mjs";

export default {
  fetch(request) {
    return vercelGateway(request, process.env);
  },
};
