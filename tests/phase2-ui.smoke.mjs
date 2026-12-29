const { JSDOM } = await import(process.env.ALPHA_JSDOM_MODULE || "jsdom");
import assert from "node:assert/strict";
import fs from "node:fs";
const dir = process.env.ALPHA_UI_BUILD_DIR || "dist-smoke";
const html = fs.readFileSync(dir + "/index.html", "utf8");
const script = html.match(/src="([^"]+\.js)"/)[1];
const dom = new JSDOM(html, {
  url: "http://localhost:5173/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const w = dom.window;
const researchRequests = [];
const companionActions=[]; let companionState={state:"closed"};
let researchFailure = false;
const requests = [],
  recognitions = [],
  spoken = [];
w.localStorage.setItem(
  "career.demo",
  JSON.stringify({
    profile: {
      roles: "Engineer",
      skills: "Typescript",
      regions: "",
      avoid: "",
      remoteOnly: false,
      morning: "",
      evening: "",
      zone: "UTC",
    },
    next: 0,
    latest: null,
    previous: null,
    error: null,
  }),
);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, label, timeout = 3500) {
  let end = Date.now() + timeout;
  while (Date.now() < end) {
    let x = f();
    if (x) return x;
    await wait(20);
  }
  throw Error(
    "Timed out: " + label + "\n" + w.document.body.innerText?.slice(0, 1000),
  );
}
function button(label) {
  return [...w.document.querySelectorAll("button")].find(
    (b) =>
      !b.closest("[hidden]") && (b.textContent.trim() === label || b.getAttribute("aria-label") === label),
  );
}
function click(label) {
  let el = button(label);
  assert.ok(el, label);
  el.click();
}
async function selectSettingsTab(label) {
  const tab = await until(()=>button(label), label+" tab available");
  tab.click();
  await until(()=>tab.getAttribute("aria-selected")==="true",label+" tab selected");
}
w.confirm =
  w.alert =
  w.prompt =
    () => {
      assert.fail("Browser-native popup invoked");
    };
w.matchMedia = () => ({
  matches: false,
  addListener() {},
  removeListener() {},
});
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollIntoView = () => {};
w.HTMLDialogElement.prototype.close = function () {
  this.removeAttribute("open");
};
w.HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute("open", "");
};
w.HTMLCanvasElement.prototype.getContext = () =>
  new Proxy(
    { createRadialGradient: () => ({ addColorStop() {} }) },
    { get: (target, p) => target[p] || (() => {}) },
  );
w.TextEncoder = TextEncoder;
w.TextDecoder = TextDecoder;
w.ReadableStream = ReadableStream;
w.Headers = Headers;
w.Request = Request;
w.Response = Response;
w.AbortSignal = AbortSignal;
w.AbortController = AbortController;
class Recognition {
  processLocally = false;
  static async available() {
    return "available";
  }
  start(track) {
    this.inputTrack=track;
    recognitions.push(this);
    this.onstart?.();
  }
  stop() {
    this.onend?.();
  }
  abort() {
    this.onend?.();
  }
  hear(text, final = true) {
    let result = Object.assign([{ transcript: text }], { isFinal: final });
    this.onresult?.({ results: [result] });
  }
}
w.SpeechRecognition = Recognition;
w.SpeechSynthesisUtterance = class {
  constructor(text) {
    this.text = text;
  }
};
const voiceOptions = [
  {
    name: "Example default",
    voiceURI: "default",
    lang: "en-GB",
    default: true,
  },
  {
    name: "UK English Female",
    voiceURI: "female",
    lang: "en-GB",
    default: false,
  },
];
w.speechSynthesis = {
  speak(u) {
    spoken.push(u);
  },
  cancel() {},
  getVoices() {
    return voiceOptions;
  },
  addEventListener() {},
  removeEventListener() {},
};
let rms = 0,
  bargeStarts = 0,
  bargeStops = 0;
Object.defineProperty(w.navigator, "mediaDevices", {
  value: {
    async getUserMedia(options) {
      assert.equal(options.audio.echoCancellation, true);
      assert.equal(options.video, false);
      bargeStarts++;
      const track = {
        kind:"audio",readyState:"live",
        getSettings: () => ({echoCancellation:true,noiseSuppression:true,autoGainControl:true}),
        stop() {if(this.readyState==="live"){this.readyState="ended";bargeStops++;}},
      };
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    },
  },
});
w.AudioContext = class {
  state = "running";
  createMediaStreamSource() {
    return { connect() {} };
  }
  createAnalyser() {
    return {
      fftSize: 1024,
      getFloatTimeDomainData(a) {
        a.fill(rms);
      },
    };
  }
  async close() {
    this.state = "closed";
  }
};
let stall = false, responseMode = 'default';
w.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.startsWith("http://127.0.0.1:43131/")) {
    const action=url.split("/").at(-1);companionActions.push(action);
    assert.equal(init.headers.Authorization,"Bearer "+"A".repeat(43));
    if(action==="open"){assert.equal(JSON.parse(init.body).url,"https://github.com/");companionState={state:"open",url:"https://github.com/",title:"Verified Github sample",checkedAt:1000};}
    else if(action==="preview")return Response.json({...companionState,jpeg:"YWJj"});
    else if(action==="takeover")companionState={state:"manual"};
    else if(action==="close")companionState={state:"closed"};
    return Response.json(companionState);
  }
  if (url.includes("/__/firebase/init.json"))
    throw Error("Firebase unavailable in test");
  if (url === "/__alpha/model/providers")
    return Response.json([
      { id: "groq", name: "Groq", model: "test-model" },
      { id: "gemini", name: "Gemini", model: "test-model-two" },
      { id: "cloudflare", name: "Cloudflare Workers AI", model: "@cf/openai/gpt-oss-20b" },
      { id: "openrouter", name: "OpenRouter (free)", model: "openrouter/free" },
    ]);
  if (url.startsWith("https://en.wikipedia.org/w/api.php?")) {
    researchRequests.push(url);
    assert.equal(new URL(url).searchParams.get("srsearch"),"Machine learning");
    return Response.json({query:{search:[{pageid:233488,title:"Machine learning",snippet:"Machine learning uses data."}]}});
  }
  if (url === "https://api.github.com/repos/octocat/Hello-World/readme") {
    researchRequests.push(url);
    assert.equal(init.credentials,"omit");
    const excerpt = "# Project sample\nLocal API setup. https://evil.example and www.bad.example https&#58;//encoded.example";
    return Response.json({type:"file",name:"README.md",encoding:"base64",size:Buffer.byteLength(excerpt),content:Buffer.from(excerpt).toString("base64")});
  }
  if (url.startsWith("https://api.crossref.org/works?")) {
    researchRequests.push(url);
    assert.equal(init.credentials,"omit");
    assert.equal(new URL(url).searchParams.get("query.bibliographic"),"edge computing");
    return Response.json({status:"ok",message:{items:[{DOI:"10.1234/sample",title:["Edge research"],published:{"date-parts":[[2025]]},"container-title":["Journal X"]}]}});
  }
  if (url === "https://api.github.com/users/octocat") {
    researchRequests.push(url);
    assert.equal(init.credentials,"omit");
    return Response.json({login:"octocat",name:"Profile Fixture",public_repos:1,bio:"Public portfolio"});
  }
  if (url === "https://api.github.com/users/octocat/repos?type=owner&sort=updated&direction=desc&per_page=6") {
    researchRequests.push(url);
    return Response.json([{private:false,name:"Hello-World",full_name:"octocat/Hello-World",owner:{login:"octocat"},description:"Example repo",language:"JavaScript",stargazers_count:2}]);
  }
  if(url === "https://api.github.com/repos/octocat/Hello-World/branches?per_page=12") {
    researchRequests.push(url);
    assert.equal(init.credentials,"omit");
    return Response.json([{name:"master",commit:{sha:"a".repeat(40)}},{name:"feature/cart",commit:{sha:"d".repeat(40)}}]);
  }
  if(url === "https://api.github.com/repos/octocat/Hello-World/branches/feature%2Fcart") {
    researchRequests.push(url);
    return Response.json({name:"feature/cart",commit:{sha:"d".repeat(40),commit:{tree:{sha:"e".repeat(40)}}}});
  }
  if(url === "https://api.github.com/repos/octocat/Hello-World/git/trees/"+"e".repeat(40)+"?recursive=1") {
    researchRequests.push(url);
    return Response.json({sha:"e".repeat(40),truncated:false,tree:[]});
  }
  if (url === "https://api.github.com/repos/octocat/Hello-World/branches/master") {
    researchRequests.push(url);
    return Response.json({commit:{sha:"a".repeat(40),commit:{tree:{sha:"b".repeat(40)}}}});
  }
  if (url === "https://api.github.com/repos/octocat/Hello-World/git/trees/"+ "b".repeat(40)+"?recursive=1") {
    researchRequests.push(url);
    return Response.json({sha:"b".repeat(40),truncated:false,tree:[{path:"README.md",type:"blob",sha:"c".repeat(40),size:10}]});
  }
  if (url === "https://api.github.com/repos/octocat/Hello-World/contents/README.md?ref="+ "a".repeat(40)) {
    researchRequests.push(url);
    const text="# Example\n";
    return Response.json({type:"file",path:"README.md",sha:"c".repeat(40),size:Buffer.byteLength(text),encoding:"base64",content:Buffer.from(text).toString("base64")});
  }
  if (url === "https://api.github.com/repos/octocat/Hello-World") {
    researchRequests.push(url);
    assert.equal(init.credentials,"omit");
    if (researchFailure) return new Response("",{status:403});
    return Response.json({private:false,full_name:"octocat/Hello-World",default_branch:"master",open_issues_count:4,stargazers_count:2,language:"JavaScript",description:"A public sample"});
  }
  if (url === "/__alpha/model/chat") {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (responseMode === "rate-limit" && body.provider !== "openrouter")
      return Response.json({error:"Provider quota reached.",retryable:true},{status:429});
    if (responseMode === "length")
      return new Response('data: {"choices":[{"delta":{"content":"Incomplete example"}}]}\n\ndata: {"choices":[{"finish_reason":"length"}]}\n\ndata: [DONE]\n\n');
    if (responseMode === "continue")
      return new Response('data: {"choices":[{"delta":{"content":" additional completed"}}]}\n\ndata: [DONE]\n\n');
    if (responseMode === "continue-stall")
      return new Response(new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":" additional"}}]}\n\n'));},cancel(){}}));
    if (responseMode === "large-batch")
      return new Response(Array.from({length:400},()=> "data: "+JSON.stringify({choices:[{delta:{reasoning:"r".repeat(200)}}]})+"\n\n").join("")+'data: {"choices":[{"delta":{"content":"Large batch completed"}}]}\n\ndata: [DONE]\n\n');
    if (responseMode === "markdown")
      return new Response("data: "+JSON.stringify({choices:[{delta:{content:"## Roadmap\n\n| Goal | Why |\n| --- | --- |\n| **Model** | Fit |\n\n- Lesson\n\n\`\`\`py\nprint('hi')\n\`\`\`\n\n<script>alert(1)</script>\n\n[bad](javascript:alert) ![bad](https://example.com/image.png) [safe](https://example.com/)"}}]})+"\n\ndata: [DONE]\n\n");
    if (stall)
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(
              new TextEncoder().encode(
                'data: {"choices":[{"delta":{"content":"partial output"}}]}\n\n',
              ),
            );
          },
          cancel() {},
        }),
      );
    return new Response(
      'data: {"choices":[{"delta":{"content":"Mocked "}}]}\n\ndata: {"choices":[{"delta":{"content":"response"}}]}\n\ndata: [DONE]\n\n',
    );
  }
  return new Response(null, { status: 404 });
};
const js = fs
  .readFileSync(dir + script, "utf8")
  .replaceAll("import.meta.resolve", "false")
  .replaceAll(
    "import.meta.url",
    JSON.stringify("http://localhost:5173" + script),
  );
w.eval(js);
await until(() => button("Explore local demo"), "demo");
click("Explore local demo");
await until(() => button("AI model settings"), "chat");
assert.equal(recognitions.length, 0);
assert.equal(button("Start voice call").textContent.trim(), "");
assert.equal(button("Start voice call").title, "Start voice call");
click("Activities");
await until(() => w.document.querySelector(".activity-panel"), "activity panel");
assert.ok(w.document.querySelector(".activity-panel").textContent.includes("Recent workspace records"));
assert.ok(w.document.querySelector(".activity-panel").textContent.includes("No active work"));
assert.ok(w.document.querySelector(".ask"));
click("Back to chat");
await until(() => !w.document.querySelector(".activity-panel"), "activity closed");
click("AI model settings");
const settingsNav = await until(()=>w.document.querySelector(".settings-nav"),"settings category navigation");
const tabs = [...settingsNav.querySelectorAll('[role="tab"]')];
assert.equal(tabs.length,6);
assert.equal(w.document.querySelectorAll('.settings-panel:not([hidden])').length,1);
assert.equal(tabs[0].getAttribute("aria-selected"),"true");
tabs[0].focus();
tabs[0].dispatchEvent(new w.KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true,cancelable:true}));
await until(()=>tabs[1].getAttribute("aria-selected")==="true","keyboard category selection");
assert.equal(w.document.activeElement,tabs[1]);
await selectSettingsTab("AI & models");
const select = await until(
  () =>
    w.document.querySelector('[aria-label="Cloud provider"]')?.options.length >
      1 && w.document.querySelector('[aria-label="Cloud provider"]'),
  "providers",
);
await selectSettingsTab("Voice & audio");
const voice = await until(
  () =>
    w.document.querySelector('[aria-label="Speaking voice"]')?.options
      .length === 3 &&
    w.document.querySelector('[aria-label="Speaking voice"]'),
  "voice options",
);
voice.value = "female";
voice.dispatchEvent(new w.Event("change", { bubbles: true }));
await until(
  () => w.localStorage.getItem("voice.demo") === "female",
  "voice preference saved",
);
click("Preview voice");
await until(() => spoken.length === 1, "voice preview");
assert.equal(spoken[0].voice.voiceURI, "female");
spoken[0].onend();
await until(() => button("Preview voice"), "preview ended");
spoken.length = 0;
const confirmation = () =>
  w.document.querySelector("dialog.confirmation-dialog[open]");
const confirmButton = (label) =>
  [...confirmation().querySelectorAll("button")].find(
    (b) => b.textContent === label,
  );
async function closeConfirmation() {
  await until(() => !confirmation(), "confirmation closes");
}
function chooseGroq() {
  select.focus();
  select.value = "groq";
  select.dispatchEvent(new w.Event("change", { bubbles: true }));
}
await selectSettingsTab("AI & models");
chooseGroq();
await until(() => confirmation(), "provider confirmation");
assert.equal(w.document.activeElement, confirmButton("Cancel"));
assert.ok(confirmation().getAttribute("aria-labelledby"));
assert.ok(confirmation().getAttribute("aria-describedby"));
confirmation().dispatchEvent(
  new w.KeyboardEvent("keydown", {
    key: "Tab",
    bubbles: true,
    cancelable: true,
  }),
);
assert.equal(w.document.activeElement, confirmButton("Connect provider"));
confirmation().dispatchEvent(
  new w.KeyboardEvent("keydown", {
    key: "Tab",
    shiftKey: true,
    bubbles: true,
    cancelable: true,
  }),
);
assert.equal(w.document.activeElement, confirmButton("Cancel"));
confirmButton("Cancel").click();
await closeConfirmation();
await until(
  () => w.document.activeElement === select,
  "provider trigger focus restored",
);
assert.equal(select.value, "auto");
assert.equal(requests.length, 0);
chooseGroq();
await until(() => confirmation(), "provider confirmation reopened");
confirmButton("Connect provider").click();
await until(
  () =>
    button("AI model settings") &&
    !w.document.querySelector('[aria-label="Cloud provider"]'),
  "provider selection",
);
const input = () => w.document.querySelector('[aria-label="Ask Alpha"]');
function type(text) {
  const el = input();
  const setter = Object.getOwnPropertyDescriptor(
    w.HTMLTextAreaElement.prototype,
    "value",
  ).set;
  setter.call(el, text);
  el.dispatchEvent(new w.Event("input", { bubbles: true }));
}
click("AI model settings");
const automatic = await until(() => w.document.querySelector('[aria-label="Cloud provider"]'), "automatic provider choice");
automatic.value = "auto";
automatic.dispatchEvent(new w.Event("change", { bubbles: true }));
click("Back to chat");
type("Explain banana trees");
await until(() => button("Send") && !button("Send").disabled, "send input");
click("Send");
await until(() => confirmation(), "automatic Groq first-use consent");
assert.equal(requests.length, 0);
confirmButton("Connect provider").click();
await until(
  () => w.document.body.textContent.includes("Mocked response"),
  "stream completes",
);
assert.equal(requests.length, 1);
assert.equal(requests[0].provider, "groq");
await until(() => input().value === "", "draft clears");
const countNow = () => JSON.parse(w.localStorage.getItem("alpha.demo.chat.v1") || "[]").length;
const beforeSchedule=countNow(), beforeScheduleProvider=requests.length;
type("Remind me in 30 minutes to review my notes");
await until(()=>!button("Send").disabled,"schedule command ready");
click("Send");
await until(()=>w.document.body.textContent.includes("No remote schedule was created"),"local demo automation guard");
assert.equal(requests.length,beforeScheduleProvider);
assert.equal(countNow(),beforeSchedule);
assert.equal(confirmation(),null);
await until(()=>!button("Send") || input().value==="","automation command cleared");
const beforeHelp=countNow(), beforeHelpProvider=requests.length;
type("What can you do?");
await until(()=>!button("Send").disabled,"help ready");
click("Send");
await until(()=>countNow()===beforeHelp+1 && input().value==="", "structured help answer");
const helpPanel=[...w.document.querySelectorAll(".markdown-reply")].at(-1);
assert.deepEqual([...helpPanel.querySelectorAll("h2")].map(h=>h.textContent),["Learn & create","Stay organized","Memory & research","Career & study","Voice and chat","Browser companion","Still in development"]);
assert.match(helpPanel.textContent,/Groq/);
assert.equal(requests.length,beforeHelpProvider);
// Private memory never becomes a saved chat turn or a public model payload.
const beforeMemoryCount=countNow(), beforeMemoryRequests=requests.length;
type("Remember my project name is PRIVATE_MEMORY_SENTINEL");
click("Send");
await until(()=>w.document.querySelector(".answers")?.textContent.includes("Saved to private memory"),"memory save");
assert.equal(countNow(),beforeMemoryCount);
assert.equal(requests.length,beforeMemoryRequests);
assert.equal(w.document.querySelector(".private-result,.memory-panel"),null);
assert.ok(w.document.querySelector(".session-turn-note"));
assert.match(w.localStorage.getItem("alpha.demo.memory.v1"),/PRIVATE_MEMORY_SENTINEL/);
type("What is my project name?");
click("Send");await until(()=>[...w.document.querySelectorAll(".answers .markdown-reply")].at(-1)?.textContent.includes("PRIVATE_MEMORY_SENTINEL"),"private recall");
assert.equal(requests.length,beforeMemoryRequests);
type("private: Explain my project");
click("Send");await until(()=>w.document.body.textContent.includes("This request stays on your device"),"private model unavailable honestly");
assert.equal(requests.length,beforeMemoryRequests);
type("Check GitHub repo octocat/Hello-World");click("Send");
await until(()=>confirmation(),"read-only approval");
confirmButton("Allow lookup").click();await until(()=>countNow()===beforeMemoryCount+1&&input().value==="","source-linked actual result fixture");
assert.equal(researchRequests.length,1);assert.equal(requests.length,beforeMemoryRequests);
assert.ok(w.document.querySelector("a[href='https://github.com/octocat/Hello-World']"));
// Failed lookup is a visible conversation reply, not a pretend successful result.
researchFailure = true;
type("Check GitHub repo octocat/Hello-World");click("Send");
await until(()=>[...w.document.querySelectorAll(".answers .markdown-reply")].at(-1)?.textContent.includes("GitHub's public request limit"),"GitHub failure in chat");
assert.equal(countNow(),beforeMemoryCount+1);
assert.equal(requests.length,beforeMemoryRequests);
researchFailure = false;
click("AI model settings");
await selectSettingsTab("Connected tools");await until(()=>button("Revoke"),"tool permission shown");
click("Revoke");await until(()=>!button("Revoke"),"tool permission revoked");
await selectSettingsTab("Memory");
const memorySetting = w.document.querySelector(".memory-settings");
assert.equal(memorySetting.open,false);
memorySetting.querySelector("summary").click();
assert.equal(memorySetting.open,true);
assert.match(w.document.querySelector(".memory-list").textContent,/PRIVATE_MEMORY_SENTINEL/);
click("Edit");
const memoryValue=await until(()=>w.document.querySelector('[aria-label="Memory value"]')?.value==="PRIVATE_MEMORY_SENTINEL"&&w.document.querySelector('[aria-label="Memory value"]'),"memory edit form");
Object.getOwnPropertyDescriptor(w.HTMLTextAreaElement.prototype,"value").set.call(memoryValue,"PRIVATE_MEMORY_SENTINEL_EDITED");
memoryValue.dispatchEvent(new w.Event("input",{bubbles:true}));click("Update memory");
await until(()=>w.document.querySelector(".memory-list").textContent.includes("PRIVATE_MEMORY_SENTINEL_EDITED"),"memory updated");
click("Back to chat");
type("Search Wikipedia for Machine learning");click("Send");
await until(()=>confirmation(),"independent reference permission");
confirmButton("Cancel").click();
await until(()=>!confirmation(),"reference denied");
assert.equal(researchRequests.length,2);
await until(()=>!button("Send").disabled,"reference ready after deny");
click("Send");await until(()=>confirmation(),"reference permission again");
confirmButton("Allow lookup").click();
await until(()=>w.document.querySelector("a[href='https://en.wikipedia.org/?curid=233488']")&&input().value==="","reference result link");
assert.equal(researchRequests.length,3);assert.equal(requests.length,beforeMemoryRequests);
assert.match(w.document.querySelector(".answers").textContent,/Machine learning uses data/);
// New read-only sources get independent consent; results stay in ordinary chat.
type("Read GitHub README octocat/Hello-World");click("Send");
await until(()=>confirmation(),"independent README approval");
confirmButton("Allow lookup").click();
await until(()=>w.document.querySelector("a[href='https://github.com/octocat/Hello-World#readme']")&&input().value==="","README source");
assert.match(w.document.querySelector(".answers").textContent,/Local API setup/);
assert.ok(![...w.document.querySelectorAll(".answers a")].some(a=>/evil\.example|bad\.example|encoded\.example/.test(a.href)));
assert.equal(researchRequests.length,4);
type("Find research papers on edge computing");click("Send");
await until(()=>confirmation(),"independent paper approval");
confirmButton("Cancel").click();
await until(()=>!confirmation()&&!button("Send").disabled,"paper lookup denied");
assert.equal(researchRequests.length,4);
click("Send");
await until(()=>confirmation(),"paper approval repeated");
confirmButton("Allow lookup").click();
await until(()=>w.document.querySelector("a[href='https://doi.org/10.1234/sample']")&&input().value==="","DOI result");
assert.match(w.document.querySelector(".answers").textContent,/Edge research/);
assert.equal(researchRequests.length,5);
assert.equal(requests.length,beforeMemoryRequests);
// Pair only in Settings, keep the token out of chat and provider traffic.
click("AI model settings");
await selectSettingsTab("Connected tools");
const companionSection=await until(()=>[...w.document.querySelectorAll("details")].find(d=>d.textContent.includes("Browser companion")),"companion settings visible");
companionSection.querySelector("summary").click();
const code=w.document.querySelector('[aria-label="Companion pairing code"]');
Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,"value").set.call(code,"A".repeat(43));
code.dispatchEvent(new w.Event("input",{bubbles:true}));
click("Pair companion");await until(()=>companionSection.textContent.includes("paired")&&button("Disconnect"),"companion paired");
click("Back to chat");
type("Open website https://github.com/");click("Send");await until(()=>confirmation(),"browser request approval");
confirmButton("Cancel").click();await until(()=>!confirmation()&&w.document.querySelector(".answers").textContent.includes("Website not opened"),"browser denied");
assert.deepEqual(companionActions,["status"]);
type("Open website https://github.com/");click("Send");await until(()=>confirmation(),"browser approval repeated");
confirmButton("Open website").click();await until(()=>w.document.querySelector(".answers").textContent.includes("Opened the approved website"),"browser opened");
assert.deepEqual(companionActions,["status","open"]);
assert.equal(requests.length,beforeMemoryRequests);
click("AI model settings");
await selectSettingsTab("Connected tools");
const companionSectionAgain=await until(()=>[...w.document.querySelectorAll("details")].find(d=>d.textContent.includes("Browser companion")),"companion settings again");
if(!companionSectionAgain.open)companionSectionAgain.querySelector("summary").click();
assert.match(companionSectionAgain.textContent,/Verified Github sample/);
click("Show private preview");await until(()=>confirmation(),"preview approval");confirmButton("Show screenshot").click();
await until(()=>w.document.querySelector(".companion-preview"),"private screenshot visible");
click("Take control manually");await until(()=>confirmation(),"takeover approval");confirmButton("Take control").click();
await until(()=>companionSectionAgain.textContent.includes("You control the separate browser window"),"manual takeover status");
assert.equal(w.document.querySelector(".companion-preview"),null);
assert.equal(button("Open in companion").disabled,true);
click("Disconnect");await until(()=>button("Pair companion"),"companion disconnected");
assert.deepEqual(companionActions,["status","open","preview","takeover","close"]);
assert.equal(requests.length,beforeMemoryRequests);
assert.ok(!JSON.stringify(requests).includes("A".repeat(43)));
click("Back to chat");
const beforeMarkdown=countNow();
responseMode="markdown";
type("Explain ML roadmap");
await until(() => !button("Send").disabled, "Markdown request ready");
click("Send");
await until(()=>confirmation(),"Gemini detailed first-use consent");
confirmButton("Connect provider").click();
await until(() => countNow()===beforeMarkdown+1 && input().value==="", "Markdown answer saved");
assert.equal(requests.at(-1).provider,"gemini");
assert.ok(!JSON.stringify(requests.at(-1)).includes("PRIVATE_MEMORY_SENTINEL"));
const markdownPanel=[...w.document.querySelectorAll(".markdown-reply")].at(-1);
assert.equal(markdownPanel.querySelector("h2").textContent,"Roadmap");
assert.equal(markdownPanel.querySelector("table th").textContent,"Goal");
assert.equal(markdownPanel.querySelector("strong").textContent,"Model");
assert.ok(markdownPanel.querySelector("pre code"));
assert.equal(markdownPanel.querySelector("script,img,a[href^='javascript:']"),null);
assert.ok(markdownPanel.querySelector("a[href='https://example.com/']"));
responseMode="length";
type("Give me a longer answer");
await until(() => !button("Send").disabled, "length request ready");
click("Send");
await until(() => button("Retry reply"), "length visible recovery control");
assert.equal(countNow(),beforeMarkdown+1);
assert.match(w.document.querySelector(".streaming-reply").textContent,/Incomplete example.*Incomplete reply/s);
assert.equal(input().value,"Give me a longer answer");
responseMode="continue-stall";
click("Continue response");
await until(()=>w.document.querySelector(".streaming-reply").textContent.includes("Incomplete example additional"),"continuation stream");
click("Stop reply");
await until(()=>button("Continue response") && w.document.querySelector(".assistant .hint")?.textContent.includes("Continuation cancelled"),"cancel retains partial");
assert.equal(countNow(),beforeMarkdown+1);
assert.match(w.document.querySelector(".streaming-reply").textContent,/Incomplete example additional/);
// Explicitly selecting a different provider still requires confirmation of
// that continuation's cross-provider transfer.
click("AI model settings");
const alternate=await until(()=>w.document.querySelector('[aria-label="Cloud provider"]'),"provider choice for continuation");
alternate.value="groq";
alternate.dispatchEvent(new w.Event("change",{bubbles:true}));
await until(()=>confirmation(),"manual provider consent");
confirmButton("Connect provider").click();
await until(()=>button("Continue response"),"return to incomplete answer");
const beforeTransfer=requests.length;
click("Continue response");
await until(()=>confirmation(),"cross-provider consent");
confirmButton("Cancel").click();
await closeConfirmation();
await until(()=>button("Continue response")&&!button("Continue response").disabled,"cross-provider cancel retains text");
assert.equal(requests.length,beforeTransfer);
responseMode="continue";
click("Continue response");
await until(()=>confirmation(),"cross-provider consent again");
confirmButton("Continue response").click();
await until(() => countNow()===beforeMarkdown+2 && input().value==="", "continuation completes");
assert.equal(JSON.parse(w.localStorage.getItem("alpha.demo.chat.v1")).at(-1).a,"Incomplete example additional completed");
assert.equal(requests.at(-1).provider,"groq");
assert.equal(requests.at(-1).messages[1].content,"Incomplete example additional");
assert.equal(button("Retry reply"),undefined);
click("AI model settings");
const autoAgain=await until(()=>w.document.querySelector('[aria-label="Cloud provider"]'),"restore smart automatic");
autoAgain.value="auto";autoAgain.dispatchEvent(new w.Event("change",{bubbles:true}));
click("Back to chat");
responseMode="length";
type("Give me another longer answer");
await until(()=>!button("Send").disabled,"retry setup");
click("Send");
await until(()=>confirmation(),"renew Gemini consent");
confirmButton("Connect provider").click();
await until(()=>button("Retry reply"),"retry available");
responseMode="default";
click("Retry reply");
await until(()=>countNow()===beforeMarkdown+3 && input().value==="", "fresh retry completes");
assert.equal(button("Retry reply"),undefined);
click("AI model settings");
const fallbackToggle=await until(()=>w.document.querySelector('input[type="checkbox"]'),"fallback toggle");
fallbackToggle.click();
await until(()=>confirmation(),"fallback approval");
confirmButton("Allow provider fallback").click();
await closeConfirmation();
await until(()=>fallbackToggle.checked,"Gemini session consent");
click("Back to chat");
responseMode="rate-limit";
type("Explain a fallback example");
await until(()=>!button("Send").disabled,"fallback draft ready");
const beforeFallback=requests.length;
click("Send");
await until(()=>countNow()===beforeMarkdown+4 && input().value==="", "fallback answered");
assert.deepEqual(requests.slice(beforeFallback).map(r=>r.provider),["groq","gemini","cloudflare","openrouter"]);
assert.ok(requests.every(r=>!JSON.stringify(r).includes("PRIVATE_MEMORY_SENTINEL")));
click("AI model settings");
await selectSettingsTab("Memory");
const memoryAccordion=w.document.querySelector(".memory-settings");
if(!memoryAccordion.open)memoryAccordion.querySelector("summary").click();
await until(()=>w.document.querySelector(".memory-list"),"saved memory remains after cloud fallbacks");
click("Delete");await until(()=>confirmation(),"memory deletion confirmation");
confirmButton("Delete memory").click();await until(()=>!w.document.querySelector(".memory-list"),"memory deleted");
assert.equal(JSON.parse(w.localStorage.getItem("alpha.demo.memory.v1")).length,0);
click("Back to chat");
assert.match(w.document.querySelector(".assistant .hint").textContent,/Reply from OpenRouter/);
responseMode="large-batch";
type("Give me a test answer");
await until(()=>!button("Send").disabled,"large batch ready");
click("Send");
await until(()=>countNow()===beforeMarkdown+5&&input().value==="","large valid SSE batch completed");
assert.equal(requests.at(-1).provider,"groq");
assert.equal(JSON.parse(w.localStorage.getItem("alpha.demo.chat.v1")).at(-1).a,"Large batch completed");
responseMode="default";

// JSDOM has no layout engine: provide realistic scroll geometry to verify
// actual React handlers and new-message effects, separately from visual QA.
const pane=w.document.querySelector(".conversation .answers");
let measuredHeight=1500;
Object.defineProperty(pane,"scrollHeight",{configurable:true,get:()=>measuredHeight});
Object.defineProperty(pane,"clientHeight",{configurable:true,get:()=>300});
pane.scrollTop=1200;
pane.dispatchEvent(new w.Event("scroll",{bubbles:false}));
assert.equal(button("Jump to latest message"),undefined);
pane.scrollTop=300;
pane.dispatchEvent(new w.Event("scroll",{bubbles:false}));
await until(()=>button("Jump to latest message"),"jump appears when reading earlier chat");
assert.equal(pane.scrollTop,300);
const beforeReadingReply=countNow();
measuredHeight=1600;
type("Give me a quick example");
await until(()=>!button("Send").disabled,"send while reading older chat");
click("Send");
await until(()=>countNow()===beforeReadingReply+1&&input().value==="","new completed reply while reading");
assert.equal(pane.scrollTop,300,"completed reply must not yank reader");
assert.ok(button("Jump to latest message"));
type("Explain mango trees");
await until(() => !button("Send").disabled, "send again");
stall = true;
measuredHeight=1800;
click("Send");
await until(
  () => w.document.body.textContent.includes("partial output"),
  "partial stream",
);
assert.equal(pane.scrollTop,300,"new streaming content must not yank the reader");
const jump=button("Jump to latest message");
jump.focus();
jump.click();
await until(()=>!button("Jump to latest message"),"jump hides at latest");
assert.equal(pane.scrollTop,1500);
assert.equal(w.document.activeElement,pane,"focus returns to the conversation");
click("Stop reply");
await until(
  () => w.document.body.textContent.includes("Reply cancelled"),
  "cancelled",
);
assert.ok(!w.document.body.textContent.includes("partial output"));
assert.equal(input().value, "Explain mango trees");
stall = false;
type("");
await until(() => input().value === "", "clear draft");
const chatKey = "alpha.demo.chat.v1";
const historyCount = () =>
  JSON.parse(w.localStorage.getItem(chatKey) || "[]").length;
const initialHistory = historyCount();
click("Start voice call");
await until(
  () => recognitions.length === 1,
  "first automatic listen after preflight",
);
assert.equal(bargeStarts, 1);
assert.equal(bargeStops, 1);
assert.ok(button("Disable hands-free interruption"));
const surface = w.document.querySelector(".call-surface");
assert.ok(surface?.querySelector(".call-core canvas"));
assert.ok(surface.contains(button("End call")));
assert.ok(surface.contains(button("Mute microphone")));
assert.equal(button("End call").textContent.trim(), "");
assert.equal(button("Mute microphone").title, "Mute microphone");
click("Activities");
await until(() => w.document.querySelector(".activity-panel"), "activities during call");
assert.ok(surface.contains(button("End call")));
assert.ok(w.document.querySelector(".activity-panel").textContent.includes("Voice call"));
click("Back to chat");
await until(() => !w.document.querySelector(".activity-panel"), "activity closed during call");
assert.ok(surface.parentElement.querySelector(".ask"));
assert.ok(!surface.contains(input()));
assert.ok(w.document.querySelector(".conversation .answers"));
recognitions[0].hear("show tasks");
assert.equal(input().value, ""); // No live speech transcript in main composer.
await until(() => spoken.length === 1, "first auto reply", 5000);
assert.equal(historyCount(), initialHistory);
assert.equal(spoken[0].voice.voiceURI, "female");
assert.ok(bargeStarts > bargeStops, "detector is armed before reply playback");
await until(
  () =>
    w.document
      .querySelector(".barge-status")
      ?.textContent.includes("Hands-free listening"),
  "first response visibly armed",
);
spoken[0].onend();
await until(() => recognitions.length === 2, "second automatic listen");
click("Mute microphone");
await until(() => button("Resume microphone"), "mute");
await wait(500);
assert.equal(recognitions.length, 2);
click("Resume microphone");
await until(() => recognitions.length === 3, "resume");
recognitions[2].hear("hello how are you");
await until(() => spoken.length === 2, "second speech", 5000);
assert.equal(historyCount(), initialHistory);
assert.ok(!requests.at(-1).messages.some((m) => m.content === "show tasks"),"previous private spoken turn must not leak");
await until(
  () =>
    bargeStarts > bargeStops &&
    w.document
      .querySelector(".barge-status")
      .textContent.includes("Hands-free listening"),
  "local VAD automatically ready while speaking",
);
await wait(100);
rms = 0.009;
await until(
  () => recognitions.length === 4,
  "speech energy interrupts playback",
  2500,
);
rms = 0;
assert.equal(bargeStops, bargeStarts);
spoken[1].onend();
await wait(420);
assert.equal(recognitions.length, 4);

// Explicit spoken share persists just the written answer, not the original transcript.
recognitions[3].hear("send that in chat");
await until(() => spoken.length === 3, "share acknowledgement", 5000);
assert.equal(historyCount(), initialHistory + 1);
let shared = JSON.parse(w.localStorage.getItem(chatKey)).at(-1);
assert.equal(shared.q, "Shared from voice call");
assert.equal(shared.a, "Mocked response");
spoken[2].onend();
await until(() => recognitions.length === 5, "listen after sharing");

// Typing in the live call pauses listening but does not hang up, and the
// typed exchange is shown and saved like a normal chat.
type("Explain typed questions");
await until(
  () => button("Send") && !button("Send").disabled,
  "typed send available during call",
);
assert.ok(button("End call"));
assert.ok(
  w.document.body.textContent.includes("Microphone paused while typing"),
);
click("Send");
await until(() => spoken.length === 4, "typed call answer", 5000);
assert.equal(historyCount(), initialHistory + 2);
assert.equal(
  JSON.parse(w.localStorage.getItem(chatKey)).at(-1).q,
  "Explain typed questions",
);
spoken[3].onend();
await until(() => recognitions.length === 6, "call resumes after typed send");
recognitions[5].hear("Explain Fibonacci and write it in chat");
await until(() => spoken.length === 5, "specific share request", 5000);
assert.equal(historyCount(), initialHistory + 3);
assert.equal(
  JSON.parse(w.localStorage.getItem(chatKey)).at(-1).q,
  "Shared from voice call",
);
assert.equal(requests.at(-1).messages.at(-1).content, "Explain Fibonacci");
spoken[4].onend();
await until(() => recognitions.length === 7, "call follows share");
const beforeEnd = requests.length;
recognitions[6].hear("Cut the call. I don't want to talk to you again.");
await until(() => button("Start voice call"), "voice hang-up", 5000);
await wait(450);
assert.equal(recognitions.length, 7);
assert.equal(requests.length, beforeEnd);

click("Enable wake phrase");
await until(() => recognitions.length === 8, "local wake");
assert.equal(recognitions[7].processLocally, true);
recognitions[7].hear("not a wake phrase");
await wait(100);
assert.equal(recognitions.length, 8);
recognitions[7].hear("Hi, TheAlpha");
await until(() => recognitions.length === 9, "wake starts real call");
assert.equal(recognitions[8].processLocally, true);
click("End call");
await wait(500);
assert.equal(recognitions.length, 9);
assert.ok(
  !requests.some((r) =>
    r.messages.some((m) => m.content.includes("not a wake phrase")),
  ),
);
// Wake setup failure is persistent, and installation never opens a microphone.
let installed = false, installCount = 0;
Recognition.available = async () => installed ? "available" : "downloadable";
Recognition.install = async () => { installCount++; installed = true; return true; };
click("Enable wake phrase");
await until(() => button("Install local language pack"), "explicit pack installation control");
assert.match(w.document.querySelector(".wake-status").textContent, /language pack is needed/);
assert.equal(recognitions.length, 9);
assert.equal(installCount, 0);
click("Install local language pack");
await until(() => confirmation(), "language pack download confirmation");
confirmButton("Install pack").click();
await until(() => w.document.querySelector(".wake-status")?.textContent.includes("installed. Click"), "pack ready without microphone");
assert.equal(installCount, 1);
assert.equal(recognitions.length, 9);
click("Enable wake phrase");
await until(() => recognitions.length === 10, "wake after separate opt-in");
recognitions[9].onerror({error:"not-allowed"});
await until(() => w.document.querySelector(".wake-status")?.textContent.includes("permission denied"), "persistent wake error");
assert.ok(button("Enable wake phrase"));
assert.equal(recognitions.length, 10);
// Known Chromium speech-track support exercises the actual processed input,
 // not merely the interruption preflight. Simulated steady fan does not stop
 // playback; a sustained rising signal stops it and opens recognition again.
Object.defineProperty(w.navigator,"userAgent",{configurable:true,value:"Mozilla/5.0 Windows Chrome/140.0.0.0"});
rms=0.015;
const beforeFiltered=recognitions.length, beforeFilteredSpoken=spoken.length;
click("Start voice call");
await until(()=>recognitions.length===beforeFiltered+1,"filtered call starts");
assert.ok(recognitions.at(-1).inputTrack);
assert.equal(recognitions.at(-1).inputTrack.readyState,"live");
await until(()=>w.document.querySelector(".recognition-input")?.textContent.includes("Noise suppression confirmed"),"confirmed filtered track status");
await until(()=>w.document.querySelector('[aria-label="Speech recognition microphone level"]'),"filtered speech input meter");
const firstCapture=recognitions.at(-1).inputTrack;
recognitions.at(-1).hear("show tasks");
await until(()=>spoken.length===beforeFilteredSpoken+1,"filtered call reply",5000);
assert.equal(firstCapture.readyState,"ended");
await until(()=>w.document.querySelector(".barge-status")?.textContent.includes("Hands-free listening"),"calibrated fan detector");
await wait(400);
assert.equal(recognitions.length,beforeFiltered+1,"steady fan must not interrupt");
rms=0.028;
await until(()=>recognitions.length===beforeFiltered+2,"voice rise interrupts without click",2500);
assert.ok(recognitions.at(-1).inputTrack);
rms=0.015;
recognitions.at(-1).hear("Explain this briefly");
await until(()=>spoken.length===beforeFilteredSpoken+2,"follow-up after barge-in",5000);
assert.ok(!requests.at(-1).messages.some(m=>m.content==="show tasks"),"private call history is not sent to a public cloud provider");
click("End call");
await until(()=>button("Start voice call"),"filtered call ended");
await wait(300);
assert.equal(bargeStarts,bargeStops,"all microphone tracks released");
assert.equal(recognitions.length,beforeFiltered+2);
rms=0;
click("Start voice call");
await until(()=>recognitions.length===beforeFiltered+3,"filtered call for no-speech diagnostic");
recognitions.at(-1).onerror({error:"no-speech"});
await until(()=>w.document.body.textContent.includes("No speech recognized"),"specific no-speech diagnostic");
assert.ok(button("Start voice call"));
assert.equal(bargeStarts,bargeStops);
// Clear history is destructive only after explicit approval. Escape and Cancel
// preserve the completed turns and restore keyboard focus to the trigger.
const initial = w.localStorage.getItem(chatKey);
click("AI model settings");
await selectSettingsTab("Chat history");
await until(() => button("Clear conversation"), "clear control in settings");
assert.ok(initial && JSON.parse(initial).length === initialHistory + 3);
click("Clear conversation");
await until(() => confirmation(), "clear confirmation");
confirmation().dispatchEvent(
  new w.KeyboardEvent("keydown", {
    key: "Escape",
    bubbles: true,
    cancelable: true,
  }),
);
await closeConfirmation();
assert.equal(w.localStorage.getItem(chatKey), initial);
await until(
  () => w.document.activeElement === button("Clear conversation"),
  "clear trigger focus restored",
);
click("Clear conversation");
await until(() => confirmation(), "clear confirmation reopened");
confirmButton("Cancel").click();
await closeConfirmation();
assert.equal(w.localStorage.getItem(chatKey), initial);
click("Clear conversation");
await until(() => confirmation(), "clear confirmation approved");
confirmButton("Clear history").click();
await until(() => w.localStorage.getItem(chatKey) === null, "history cleared");

// Editor deletion requires explicit approval and a cancel does not remove a record.
click("Workspaces");
await until(() => button("Daily Dashboard"), "workspace menu");
click("Daily Dashboard");
await until(() => button("Edit Plan the project release"), "daily records");
click("Edit Plan the project release");
await until(() => button("Delete"), "record editor");
click("Delete");
await until(() => confirmation(), "delete confirmation");
confirmButton("Cancel").click();
await closeConfirmation();
assert.ok(button("Delete"));
click("Delete");
await until(() => confirmation(), "delete confirmation reopened");
confirmButton("Delete record").click();
await until(() => !button("Edit Plan the project release"), "record deleted");

// Career removal opens the same in-app dialog; cancel preserves its saved profile.
click("Career Hub");
await until(() => button("Edit preferences"), "career profile");
click("Edit preferences");
await until(() => button("Remove search"), "career form");
const careerBefore = w.localStorage.getItem("career.demo");
click("Remove search");
await until(() => confirmation(), "career remove confirmation");
confirmButton("Cancel").click();
await closeConfirmation();
assert.equal(w.localStorage.getItem("career.demo"), careerBefore);
click("Remove search");
await until(() => confirmation(), "career remove confirmed");
confirmButton("Remove search").click();
await until(
  () => w.localStorage.getItem("career.demo") === null,
  "career profile removed",
);
// Reproduce the owner's exact two-step public profile lookup after returning to chat.
click("Chat");
await until(()=>input(),"chat composer returned");
const profileRequests=researchRequests.length, modelRequests=requests.length;
type("can you check my github?");click("Send");
await until(()=>w.document.querySelector(".answers")?.textContent.includes("Send me your public GitHub profile"),"natural profile clarification");
assert.equal(requests.length,modelRequests);
assert.equal(researchRequests.length,profileRequests);
type("https://github.com/octocat");click("Send");
await until(()=>confirmation(),"profile approval");
confirmButton("Allow lookup").click();
await until(()=>w.document.querySelector(".answers")?.textContent.includes("Profile Fixture"),"profile result");
assert.equal(researchRequests.length,profileRequests+2);
assert.equal(requests.length,modelRequests);
assert.ok(w.document.querySelector("a[href='https://github.com/octocat']"));
// After a verified profile, resolve the named repository instead of interpreting it as a product.
type("check the Hello World and tell me what you think");click("Send");
await until(()=>confirmation(),"audit permission");
confirmButton("Allow lookup").click();
await until(()=>w.document.querySelector(".answers")?.textContent.includes("Public repository review: octocat/Hello-World"),"contextual named audit");
assert.equal(requests.length,modelRequests);
assert.ok(w.document.querySelector("a[href='https://github.com/octocat/Hello-World/tree/"+ "a".repeat(40)+"']"));
const beforeAudit=researchRequests.length;
type("check that whole repo");click("Send");
await until(()=>researchRequests.length>=beforeAudit+4,"last repository follow-up");
await until(()=>input().value==="","follow-up rendered");
assert.equal(requests.length,modelRequests);

type("show branches");click("Send");
await until(()=>confirmation(),"branch lookup permission");
confirmButton("Allow lookup").click();
await until(()=>w.document.querySelector(".answers")?.textContent.includes("Public branches: octocat/Hello-World"),"branch list rendered");
assert.ok(w.document.querySelector("a[href='https://github.com/octocat/Hello-World/tree/"+"d".repeat(40)+"']"));
await until(()=>input().value==="","branch list complete");
type("review branch feature/cart");click("Send");
await until(()=>w.document.querySelector(".answers")?.textContent.includes("d".repeat(40)+" · feature/cart"),"branch review pinned to selected commit");
await until(()=>input().value==="","branch review complete");
assert.equal(requests.length,modelRequests);
const branchBefore=researchRequests.length;
type("check that whole repo");click("Send");
await until(()=>researchRequests.length>=branchBefore+3,"selected branch follow-up");
await until(()=>input().value==="","branch follow-up complete");
assert.ok(researchRequests.slice(branchBefore).some(url=>url.endsWith("/branches/feature%2Fcart")));
assert.equal(requests.length,modelRequests);
assert.ok(w.document.querySelector(".conversation form.ask"));
assert.equal(w.document.querySelector(".conversation .orb"),null);
assert.equal(w.document.querySelector(".conversation .quick"),null);
console.log(
  "PASS demo entry, provider/modal cancel + confirm, keyboard focus, streamed completion/cancellation, Markdown safety, large SSE batch, smart routing, incomplete retry, cancelled continuation, cross-provider consent, exact overlap merge, consented ordered provider fallback, jump-to-latest and reader scroll preservation, automatic followups, mute/resume, speech-energy interruption, filtered-track/steady-fan barge-in and cleanup, no-speech diagnosis, private spoken context exclusion, ordinary session-only memory chat, Settings-only management, no cloud leak, visible research success/failure, README excerpts and sourced DOI metadata, independent tool consent/denial, explicit answer sharing, typed live call, spoken hang-up, preferred voice, local-only wake, chat clear, record deletion and career removal confirmations; mocked providers and microphone/audio.",
);
w.close();
